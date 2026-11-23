import { expect, test } from 'claude-code/testing'

import { limitsFromOptions } from '../hooks/core/limits'
import { emptyDoc, loadDoc, revOf } from '../hooks/core/schema'

const NOW = 1_700_000_000_000
const limits = limitsFromOptions({})

test('schema: assente significa documento nuovo con la configurazione di default', () => {
  const loaded = loadDoc(undefined, 'cache', NOW, limits)
  expect(loaded.status).toBe('new')
  if (loaded.status !== 'new') return
  expect(loaded.rawRev).toBe(0)
  expect(loaded.doc.schema).toBe(2)
  expect(loaded.doc.config).toEqual({
    maxEntries: 500,
    maxBytes: 262144,
    maxValueBytes: 65536,
    defaultTtlSeconds: 600,
    onFull: 'reject',
  })
})

test('schema: un documento v2 valido si rilegge identico, senza segnalare riparazioni', () => {
  const doc = {
    ...emptyDoc('cache', NOW, limits),
    rev: 7,
    seq: 3,
    entries: [{ k: 'a', v: { n: 1 }, ver: 3, at: NOW, exp: NOW + 5000, cost: 80 }],
  }
  const loaded = loadDoc(JSON.parse(JSON.stringify(doc)), 'cache', NOW, limits)
  expect(loaded.status).toBe('ok')
  if (loaded.status !== 'ok') return
  expect(loaded.rawRev).toBe(7)
  expect(loaded.doc).toEqual(doc)
})

test('migrazione v1 a v2: secondi in ms, versioni in ordine, scadute scartate', () => {
  const v1 = {
    schema: 1,
    items: {
      a: { value: 'uno', expires: NOW / 1000 + 100 },
      b: { value: { x: [1, 2] }, expires: NOW / 1000 + 50 },
      vecchia: { value: 'x', expires: NOW / 1000 - 1 },
    },
  }
  const loaded = loadDoc(v1, 'legacy', NOW, limits)
  expect(loaded.status).toBe('migrated')
  if (loaded.status !== 'migrated') return
  expect(loaded.from).toBe(1)
  expect(loaded.dropped).toBe(1)
  expect(loaded.rawRev).toBe(0)
  expect(loaded.doc.schema).toBe(2)
  expect(loaded.doc.seq).toBe(2)
  expect(loaded.doc.entries.map(e => [e.k, e.ver, e.exp])).toEqual([
    ['a', 1, NOW + 100_000],
    ['b', 2, NOW + 50_000],
  ])
  expect(loaded.doc.entries[1]?.v).toEqual({ x: [1, 2] })
  expect(loaded.doc.entries.every(e => e.cost > 64)).toBe(true)
})

test('migrazione v1: una scadenza oltre il TTL massimo viene riportata al tetto', () => {
  const v1 = { schema: 1, items: { eterna: { value: 1, expires: NOW / 1000 + 10_000_000 } } }
  const loaded = loadDoc(v1, 'legacy', NOW, limits)
  if (loaded.status !== 'migrated') throw new Error('atteso migrated')
  expect(loaded.doc.entries[0]?.exp).toBe(NOW + limits.maxTtlSeconds * 1000)
})

test('migrazione v1: voci con forma sbagliata o chiave non valida sono scartate e contate', () => {
  const v1 = {
    schema: 1,
    items: {
      ok: { value: 1, expires: NOW / 1000 + 10 },
      senzaValore: { expires: NOW / 1000 + 10 },
      scadenzaTesto: { value: 1, expires: 'domani' },
      nonOggetto: 5,
      'chiave\ncontrollo': { value: 1, expires: NOW / 1000 + 10 },
    },
  }
  const loaded = loadDoc(v1, 'legacy', NOW, limits)
  if (loaded.status !== 'migrated') throw new Error('atteso migrated')
  expect(loaded.dropped).toBe(4)
  expect(loaded.doc.entries.map(e => e.k)).toEqual(['ok'])
})

test('schema più nuovo del supportato: unsupported, nessun documento da riscrivere', () => {
  const loaded = loadDoc({ schema: 3, qualcosaDiNuovo: true }, 'cache', NOW, limits)
  expect(loaded).toEqual({ status: 'unsupported', schema: 3 })
})

test('contenuto illeggibile: recovered con documento vuoto e rev preservata per il confronto', () => {
  for (const garbage of ['testo', 42, [1, 2], { senzaSchema: true }]) {
    const loaded = loadDoc(garbage, 'cache', NOW, limits)
    expect(loaded.status).toBe('recovered')
    if (loaded.status !== 'recovered') return
    expect(loaded.doc.entries).toEqual([])
  }
  const withRev = loadDoc({ schema: 0, rev: 9 }, 'cache', NOW, limits)
  if (withRev.status !== 'recovered') throw new Error('atteso recovered')
  expect(withRev.rawRev).toBe(9)
  expect(revOf({ rev: 'x' })).toBe(0)
})

test('v2 con voci rovinate: tiene le valide, scarta il resto, la chiave doppia vale l ultima, seq non scende', () => {
  const raw = {
    schema: 2,
    rev: 4,
    seq: 1,
    entries: [
      { k: 'a', v: 1, ver: 2, at: NOW, exp: NOW + 1000, cost: 70 },
      { k: 'a', v: 2, ver: 5, at: NOW, exp: NOW + 1000, cost: 70 },
      { k: '', v: 1, ver: 1, at: NOW, exp: NOW + 1000, cost: 70 },
      { k: 'b', ver: 1, at: NOW, exp: NOW + 1000, cost: 70 },
      { k: 'c', v: null, ver: 0.5, at: NOW, exp: NOW + 1000, cost: 70 },
      'rotta',
    ],
  }
  const loaded = loadDoc(raw, 'cache', NOW, limits)
  if (loaded.status !== 'recovered') throw new Error('atteso recovered')
  expect(loaded.reason).toContain('4')
  expect(loaded.doc.entries.map(e => [e.k, e.v, e.ver])).toEqual([['a', 2, 5]])
  expect(loaded.doc.seq).toBe(5)
})

test('la configurazione salvata si adegua ai tetti abbassati dall utente', () => {
  const strict = limitsFromOptions({ maxEntries: 10, maxBytes: 2048, maxTtlSeconds: 60 })
  const raw = {
    schema: 2,
    rev: 1,
    seq: 0,
    entries: [],
    config: { maxEntries: 500, maxBytes: 262144, maxValueBytes: 65536, defaultTtlSeconds: 600, onFull: 'evict' },
  }
  const loaded = loadDoc(raw, 'cache', NOW, strict)
  if (loaded.status !== 'ok') throw new Error('atteso ok')
  expect(loaded.doc.config).toEqual({
    maxEntries: 10,
    maxBytes: 2048,
    maxValueBytes: 2048,
    defaultTtlSeconds: 60,
    onFull: 'evict',
  })
})

test('una chiave __proto__ è una chiave come le altre e non inquina nulla', () => {
  const v1 = JSON.parse(
    `{"schema":1,"items":{"__proto__":{"value":"strano","expires":${NOW / 1000 + 10}}}}`,
  )
  const loaded = loadDoc(v1, 'legacy', NOW, limits)
  if (loaded.status !== 'migrated') throw new Error('atteso migrated')
  expect(loaded.doc.entries.map(e => e.k)).toEqual(['__proto__'])
  expect(({} as Record<string, unknown>).strano).toBeUndefined()
  expect(Object.getPrototypeOf(loaded.doc.entries[0])).toBe(Object.prototype)
})
