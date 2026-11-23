import { expect, test } from 'claude-code/testing'

import { limitsFromOptions } from '../hooks/core/limits'
import { listKeys, erase, lookup, purgeDoc, read, summarize, sweep, write } from '../hooks/core/ops'
import type { WritePlan } from '../hooks/core/ops'
import { emptyDoc, entryCost } from '../hooks/core/schema'
import type { NamespaceDoc } from '../hooks/core/types'

const NOW = 1_700_000_000_000
const limits = limitsFromOptions({ maxTtlSeconds: 3600 })

function plan(key: string, value: unknown, extra: Partial<WritePlan> = {}): WritePlan {
  const json = JSON.stringify(value)
  return {
    key,
    value,
    valueBytes: json.length,
    cost: entryCost(key, json),
    ...extra,
  }
}

/** Applica una scrittura riuscita e restituisce il documento nuovo. */
function put(doc: NamespaceDoc, p: WritePlan, now = NOW): NamespaceDoc {
  const out = write(doc, p, now, limits)
  if (!out.result.isSet) throw new Error(`scrittura rifiutata: ${out.result.reason}`)
  return out.doc
}

const fresh = (overrides: Partial<NamespaceDoc['config']> = {}): NamespaceDoc => {
  const doc = emptyDoc('cache', NOW, limits)
  return { ...doc, config: { ...doc.config, ...overrides } }
}

test('ops: la prima scrittura ha versione 1 e ogni riscrittura una versione nuova', () => {
  const first = write(fresh(), plan('k', 'a'), NOW, limits)
  expect(first.result).toMatchObject({ isSet: true, version: 1, evicted: 0 })
  expect(first.persist).toBe(true)
  const second = write(first.doc, plan('k', 'b'), NOW, limits)
  expect(second.result).toMatchObject({ isSet: true, version: 2 })
  expect(read(second.doc, 'k', NOW)).toMatchObject({ isFound: true, value: 'b', version: 2 })
  expect(second.doc.entries).toHaveLength(1)
})

test('ops: la versione non si riusa dopo una cancellazione (niente ABA)', () => {
  let doc = put(fresh(), plan('k', 'a')) // versione 1
  doc = erase(doc, { key: 'k' }, NOW).doc
  doc = put(doc, plan('k', 'b')) // deve essere 2, non di nuovo 1
  expect(read(doc, 'k', NOW)).toMatchObject({ version: 2 })
  const stale = write(doc, plan('k', 'c', { ifVersion: 1 }), NOW, limits)
  expect(stale.result).toMatchObject({ isSet: false, reason: 'conflict', version: 2 })
})

test('ops: ifVersion 0 crea solo se assente, la versione giusta sovrascrive', () => {
  const created = write(fresh(), plan('k', 1, { ifVersion: 0 }), NOW, limits)
  expect(created.result).toMatchObject({ isSet: true, version: 1 })
  const again = write(created.doc, plan('k', 2, { ifVersion: 0 }), NOW, limits)
  expect(again.result).toMatchObject({ isSet: false, reason: 'conflict', version: 1 })
  expect(again.persist).toBe(false)
  const swapped = write(created.doc, plan('k', 3, { ifVersion: 1 }), NOW, limits)
  expect(swapped.result).toMatchObject({ isSet: true, version: 2 })
})

test('ops: una voce scade esattamente allo scadere del TTL e allora ha versione 0', () => {
  const doc = put(fresh(), plan('k', 'v', { ttlSeconds: 10 }))
  expect(read(doc, 'k', NOW + 9_999)).toMatchObject({ isFound: true })
  expect(read(doc, 'k', NOW + 10_000)).toEqual({ isFound: false, version: 0 })
  // Su una voce scaduta ifVersion 0 vale come "assente": la scrittura riesce con una versione mai vista.
  const reborn = write(doc, plan('k', 'w', { ifVersion: 0 }), NOW + 10_000, limits)
  expect(reborn.result).toMatchObject({ isSet: true, version: 2 })
})

test('ops: TTL di default dal namespace, esplicito se indicato, ridotto al tetto del provider', () => {
  const doc = fresh({ defaultTtlSeconds: 120 })
  const byDefault = write(doc, plan('a', 1), NOW, limits)
  expect(byDefault.result).toMatchObject({ expiresAt: NOW + 120_000 })
  const explicit = write(doc, plan('b', 1, { ttlSeconds: 5 }), NOW, limits)
  expect(explicit.result).toMatchObject({ expiresAt: NOW + 5_000 })
  const capped = write(doc, plan('c', 1, { ttlSeconds: 999_999 }), NOW, limits)
  expect(capped.result).toMatchObject({ expiresAt: NOW + 3_600_000 })
})

test('ops: sweep toglie le scadute e le conta; senza scadute restituisce lo stesso oggetto', () => {
  let doc = put(fresh(), plan('corta', 1, { ttlSeconds: 1 }))
  doc = put(doc, plan('lunga', 2, { ttlSeconds: 100 }))
  expect(sweep(doc, NOW)).toEqual({ doc, removed: 0 })
  const swept = sweep(doc, NOW + 5_000)
  expect(swept.removed).toBe(1)
  expect(swept.doc.entries.map(e => e.k)).toEqual(['lunga'])
  expect(swept.doc.counters.expirations).toBe(1)
})

test('ops: un valore oltre maxValueBytes o oltre maxBytes è too-large, anche con onFull evict', () => {
  const doc = fresh({ maxValueBytes: 10, maxBytes: 200, onFull: 'evict' })
  const big = write(doc, plan('k', 'x'.repeat(50)), NOW, limits)
  expect(big.result).toMatchObject({ isSet: false, reason: 'too-large' })
  const tight = fresh({ maxValueBytes: 1000, maxBytes: 100, onFull: 'evict' })
  const costly = write(tight, plan('k', 'y'.repeat(60)), NOW, limits)
  expect(costly.result).toMatchObject({ isSet: false, reason: 'too-large' })
})

test('ops: onFull reject rifiuta per numero di voci e per byte, e sostituire una chiave non conta due volte', () => {
  let doc = fresh({ maxEntries: 2, onFull: 'reject' })
  doc = put(doc, plan('a', 1))
  doc = put(doc, plan('b', 2))
  const third = write(doc, plan('c', 3), NOW, limits)
  expect(third.result).toMatchObject({ isSet: false, reason: 'quota' })
  expect(third.persist).toBe(false)
  // sostituire una chiave esistente non aumenta il numero di voci
  expect(write(doc, plan('a', 9), NOW, limits).result).toMatchObject({ isSet: true })

  const cost = plan('a', 'xxxxxxxx').cost
  const bytes = fresh({ maxBytes: cost * 2 + 10, onFull: 'reject' })
  const two = put(put(bytes, plan('a', 'xxxxxxxx')), plan('b', 'xxxxxxxx'))
  expect(write(two, plan('c', 'xxxxxxxx'), NOW, limits).result).toMatchObject({ reason: 'quota' })
})

test('ops: onFull evict espelle le voci piu vecchie per ordine di scrittura e riporta quante', () => {
  let doc = fresh({ maxEntries: 3, onFull: 'evict' })
  doc = put(doc, plan('a', 1), NOW)
  doc = put(doc, plan('b', 2), NOW + 1)
  doc = put(doc, plan('c', 3), NOW + 2)
  doc = put(doc, plan('a', 11), NOW + 3) // riscrivere a la rende la piu recente: ordine b, c, a
  const out = write(doc, plan('d', 4), NOW + 4, limits)
  expect(out.result).toMatchObject({ isSet: true, evicted: 1 })
  expect(out.doc.entries.map(e => e.k)).toEqual(['c', 'a', 'd'])
  expect(out.doc.counters.evictions).toBe(1)
})

test('ops: evict per byte ne espelle quante servono, non una sola', () => {
  const unit = plan('k0', 'z'.repeat(40)).cost
  let doc = fresh({ maxBytes: unit * 4, onFull: 'evict' })
  for (const key of ['k1', 'k2', 'k3', 'k4']) doc = put(doc, plan(key, 'z'.repeat(40)))
  const big = plan('grosso', 'z'.repeat(40 * 2 + 20))
  const out = write(doc, big, NOW, limits)
  expect(out.result).toMatchObject({ isSet: true, evicted: 2 })
  expect(out.doc.entries.map(e => e.k)).toEqual(['k3', 'k4', 'grosso'])
})

test('ops: le scadute si tolgono prima di valutare la quota, quindi non causano espulsioni', () => {
  let doc = fresh({ maxEntries: 2, onFull: 'evict' })
  doc = put(doc, plan('vecchia', 1, { ttlSeconds: 1 }), NOW)
  doc = put(doc, plan('viva', 2, { ttlSeconds: 100 }), NOW)
  const out = write(doc, plan('nuova', 3), NOW + 5_000, limits)
  expect(out.result).toMatchObject({ isSet: true, evicted: 0 })
  expect(out.doc.entries.map(e => e.k)).toEqual(['viva', 'nuova'])
  expect(out.doc.counters.expirations).toBe(1)
})

test('ops: erase per chiave, per prefisso e con ifVersion', () => {
  let doc = fresh()
  for (const key of ['web:a', 'web:b', 'read:a']) doc = put(doc, plan(key, 1))
  const wrong = erase(doc, { key: 'web:a', ifVersion: 99 }, NOW)
  expect(wrong.result).toEqual({ removed: 0, reason: 'conflict', version: 1 })
  expect(wrong.persist).toBe(false)
  const one = erase(doc, { key: 'web:a', ifVersion: 1 }, NOW)
  expect(one.result).toEqual({ removed: 1 })
  const many = erase(doc, { prefix: 'web:' }, NOW)
  expect(many.result).toEqual({ removed: 2 })
  expect(many.doc.entries.map(e => e.k)).toEqual(['read:a'])
  expect(many.doc.counters.deletes).toBe(2)
  expect(erase(doc, { key: 'assente' }, NOW)).toMatchObject({ result: { removed: 0 }, persist: false })
  expect(erase(doc, { prefix: 'zzz' }, NOW).persist).toBe(false)
  expect(erase(doc, { prefix: '' }, NOW).result).toEqual({ removed: 3 })
})

test('ops: listKeys ordina, filtra per prefisso, tronca e ignora le scadute', () => {
  let doc = fresh()
  for (const key of ['b', 'a', 'a2', 'c']) doc = put(doc, plan(key, 1))
  doc = put(doc, plan('morta', 1, { ttlSeconds: 1 }))
  expect(listKeys(doc, '', 10, NOW + 5_000)).toEqual({ keys: ['a', 'a2', 'b', 'c'], isTruncated: false })
  expect(listKeys(doc, 'a', 10, NOW + 5_000).keys).toEqual(['a', 'a2'])
  expect(listKeys(doc, '', 2, NOW + 5_000)).toEqual({ keys: ['a', 'a2'], isTruncated: true })
})

test('ops: purgeDoc expired toglie solo le scadute, all le conta tutte e chiede di eliminare il documento', () => {
  let doc = put(fresh(), plan('corta', 1, { ttlSeconds: 1 }))
  doc = put(doc, plan('lunga', 2, { ttlSeconds: 100 }))
  const none = purgeDoc(doc, 'expired', NOW)
  expect(none).toMatchObject({ removedEntries: 0, freedBytes: 0, drop: false })
  const expired = purgeDoc(doc, 'expired', NOW + 5_000)
  expect(expired.removedEntries).toBe(1)
  expect(expired.freedBytes).toBe(plan('corta', 1).cost)
  expect(expired.doc.entries.map(e => e.k)).toEqual(['lunga'])
  const all = purgeDoc(doc, 'all', NOW)
  expect(all).toMatchObject({ removedEntries: 2, drop: true })
})

test('ops: summarize conta vive e scadute, byte delle vive e prossima scadenza', () => {
  let doc = put(fresh(), plan('corta', 1, { ttlSeconds: 1 }))
  doc = put(doc, plan('lunga', 2, { ttlSeconds: 100 }))
  const row = summarize(doc, NOW + 5_000, 'ok', { gets: 4, hits: 3, misses: 1, conflicts: 0, rejected: 0 })
  expect(row).toMatchObject({ name: 'cache', entries: 1, expired: 1, health: 'ok', nextExpiryAt: NOW + 100_000 })
  expect(row.bytes).toBe(plan('lunga', 2).cost)
  expect(row.session.hits).toBe(3)
  expect(summarize(fresh(), NOW, 'ok', row.session).nextExpiryAt).toBeNull()
  expect(lookup(doc, 'lunga', NOW + 5_000)?.v).toBe(2)
})
