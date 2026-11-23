import { expect, test } from 'claude-code/testing'

import { VaultBusyError } from '../hooks/core/errors'
import { harness, T0 } from './fixtures/engine'

const set = (value: unknown, key = 'k', namespace = 'cache') => ({ namespace, key, value })

test('engine: set e get passano da $.store come un documento v2 con rev 1', async () => {
  const { engine, store } = harness()
  const written = await engine.noun.set({ ...set({ n: 1 }), ttlSeconds: 30 })
  expect(written).toMatchObject({ isSet: true, version: 1, expiresAt: T0 + 30_000 })
  expect(await engine.noun.get({ namespace: 'cache', key: 'k' })).toMatchObject({
    isFound: true,
    value: { n: 1 },
    version: 1,
  })
  const doc = store.data.get('ns:cache') as { schema: number; rev: number; entries: unknown[] }
  expect(doc.schema).toBe(2)
  expect(doc.rev).toBe(1)
  expect(doc.entries).toHaveLength(1)
  expect([...store.data.keys()]).toEqual(['ns:cache'])
})

test('engine: leggere un namespace che non esiste non crea nulla nello store', async () => {
  const { engine, store } = harness()
  expect(await engine.noun.get({ namespace: 'fantasma', key: 'k' })).toEqual({ isFound: false, version: 0 })
  expect(await engine.noun.keys({ namespace: 'fantasma' })).toEqual({ keys: [], isTruncated: false })
  expect(store.counts.sets).toBe(0)
  expect(store.data.size).toBe(0)
})

test('engine: un set rifiutato su un namespace nuovo non lo crea', async () => {
  const { engine, store } = harness({ maxBytes: 1024, maxValueBytes: 64 })
  const refused = await engine.noun.set(set('x'.repeat(200), 'k', 'nuovo'))
  expect(refused).toMatchObject({ isSet: false, reason: 'too-large' })
  expect(store.data.size).toBe(0)
})

test('engine: venti set concorrenti sulla stessa chiave si serializzano, versioni tutte diverse', async () => {
  const { engine, store } = harness()
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => engine.noun.set(set(i, `k${i % 5}`))))
  const versions = results.map(r => (r.isSet ? r.version : -1))
  expect(versions).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
  const doc = store.data.get('ns:cache') as { rev: number; seq: number; entries: unknown[] }
  expect(doc.rev).toBe(20)
  expect(doc.seq).toBe(20)
  expect(doc.entries).toHaveLength(5)
})

test('engine: due compare-and-swap concorrenti con la stessa versione, ne vince uno solo', async () => {
  const { engine } = harness()
  const base = await engine.noun.set(set('base'))
  if (!base.isSet) throw new Error('atteso isSet')
  const [a, b] = await Promise.all([
    engine.noun.set({ ...set('A'), ifVersion: base.version }),
    engine.noun.set({ ...set('B'), ifVersion: base.version }),
  ])
  expect([a.isSet, b.isSet].sort()).toEqual([false, true])
  const loser = a.isSet ? b : a
  expect(loser).toMatchObject({ isSet: false, reason: 'conflict', version: base.version + 1 })
  const stats = await engine.noun.stats({})
  expect(stats.namespaces[0]?.session.conflicts).toBe(1)
})

test('engine: se un altro processo scrive tra lettura e scrittura si rifà la trasformazione sul documento nuovo', async () => {
  const { engine, store } = harness()
  await engine.noun.set(set('uno', 'a'))
  let injected = false
  store.afterGet = (key, call) => {
    if (injected || key !== 'ns:cache') return
    injected = true
    // l'altro processo aggiunge la voce "b" e porta rev a 2 mentre noi stiamo per scrivere "c"
    const doc = JSON.parse(JSON.stringify(store.data.get('ns:cache'))) as {
      rev: number
      seq: number
      entries: { k: string; v: unknown; ver: number; at: number; exp: number; cost: number }[]
    }
    doc.rev += 1
    doc.seq += 1
    doc.entries.push({ k: 'b', v: 'altro', ver: doc.seq, at: T0, exp: T0 + 60_000, cost: 70 })
    store.data.set('ns:cache', doc)
    void call
  }
  const out = await engine.noun.set(set('tre', 'c'))
  expect(out).toMatchObject({ isSet: true, version: 3 })
  const keys = await engine.noun.keys({ namespace: 'cache' })
  expect(keys.keys).toEqual(['a', 'b', 'c'])
  expect((store.data.get('ns:cache') as { rev: number }).rev).toBe(3)
})

test('engine: scrittori che non smettono di cambiare il documento fanno rifiutare con VaultBusyError', async () => {
  const { engine, store } = harness()
  await engine.noun.set(set('uno', 'a'))
  store.afterGet = key => {
    if (key !== 'ns:cache') return
    const doc = store.data.get('ns:cache') as { rev: number }
    store.data.set('ns:cache', { ...doc, rev: doc.rev + 1 })
  }
  const attempt = engine.noun.set(set('due', 'b'))
  await expect(attempt).rejects.toThrow('riprova')
  await attempt.catch(error => expect(error).toBeInstanceOf(VaultBusyError))
})

test('engine: oltre maxNamespaces la creazione è rifiutata, i namespace esistenti restano scrivibili', async () => {
  const { engine } = harness({ maxNamespaces: 2 })
  expect(await engine.noun.set(set(1, 'k', 'uno'))).toMatchObject({ isSet: true })
  expect(await engine.noun.set(set(1, 'k', 'due'))).toMatchObject({ isSet: true })
  expect(await engine.noun.set(set(1, 'k', 'tre'))).toMatchObject({ isSet: false, reason: 'namespace-limit' })
  expect(await engine.noun.configure({ namespace: 'tre' })).toMatchObject({
    isConfigured: false,
    reason: 'namespace-limit',
  })
  expect(await engine.noun.set(set(2, 'k2', 'uno'))).toMatchObject({ isSet: true })
})

test('engine: configure crea, riduce ai tetti del provider e non riscrive se non cambia nulla', async () => {
  const { engine, store } = harness({ maxEntries: 100 })
  const first = await engine.noun.configure({
    namespace: 'toolcache',
    maxEntries: 5000,
    defaultTtlSeconds: 45,
    onFull: 'evict',
  })
  expect(first).toMatchObject({ isConfigured: true, created: true, clamped: ['maxEntries'] })
  if (!first.isConfigured) return
  expect(first.config).toMatchObject({ maxEntries: 100, defaultTtlSeconds: 45, onFull: 'evict' })
  const writes = store.counts.sets
  const second = await engine.noun.configure({ namespace: 'toolcache', defaultTtlSeconds: 45 })
  expect(second).toMatchObject({ isConfigured: true, created: false })
  expect(store.counts.sets).toBe(writes)
})

test('engine: argomenti sbagliati rifiutano la promessa e non toccano lo store', async () => {
  const { engine, store } = harness()
  const cyclic: Record<string, unknown> = {}
  cyclic.self = cyclic
  const bad: Promise<unknown>[] = [
    engine.noun.get({ namespace: 'Maiuscolo', key: 'k' }),
    engine.noun.get({ namespace: 'ok', key: '' }),
    engine.noun.set({ namespace: 'ok', key: 'k', value: 1, ttlSeconds: 0 }),
    engine.noun.set({ namespace: 'ok', key: 'k', value: 1, ttlSeconds: 1.5 }),
    engine.noun.set({ namespace: 'ok', key: 'k', value: undefined }),
    engine.noun.set({ namespace: 'ok', key: 'k', value: cyclic }),
    engine.noun.set({ namespace: 'ok', key: 'k', value: 10n }),
    engine.noun.set({ namespace: 'ok', key: 'k', value: 1, ifVersion: -1 }),
    engine.noun.delete({ namespace: 'ok' } as never),
    engine.noun.delete({ namespace: 'ok', key: 'a', prefix: 'b' } as never),
    engine.noun.delete({ namespace: 'ok', prefix: 'b', ifVersion: 1 } as never),
    engine.noun.configure({ namespace: 'ok', onFull: 'boh' as never }),
    engine.noun.purge({ scope: 'tutto' as never }),
  ]
  for (const attempt of bad) await expect(attempt).rejects.toThrow('vault:')
  expect(store.counts.sets).toBe(0)
  expect(store.counts.gets).toBe(0)
})

test('engine: keys pagina con limit e prefisso', async () => {
  const { engine } = harness()
  for (const key of ['read:1', 'read:2', 'web:1', 'read:3']) await engine.noun.set(set(1, key))
  expect(await engine.noun.keys({ namespace: 'cache', prefix: 'read:', limit: 2 })).toEqual({
    keys: ['read:1', 'read:2'],
    isTruncated: true,
  })
  await expect(engine.noun.keys({ namespace: 'cache', limit: 5000 })).rejects.toThrow('limit')
})

test('engine: delete per chiave, per prefisso, e conflitto di versione sui contatori di sessione', async () => {
  const { engine } = harness()
  for (const key of ['a:1', 'a:2', 'b:1']) await engine.noun.set(set(1, key))
  expect(await engine.noun.delete({ namespace: 'cache', key: 'a:1', ifVersion: 99 })).toMatchObject({
    removed: 0,
    reason: 'conflict',
  })
  expect(await engine.noun.delete({ namespace: 'cache', prefix: 'a:' })).toEqual({ removed: 2 })
  expect((await engine.noun.keys({ namespace: 'cache' })).keys).toEqual(['b:1'])
  expect((await engine.noun.stats({})).namespaces[0]?.session.conflicts).toBe(1)
})

test('engine: purge expired riscrive solo i namespace con scadute; purge all li elimina e conta', async () => {
  const { engine, store, clock } = harness()
  await engine.noun.set({ ...set(1, 'corta', 'uno'), ttlSeconds: 1 })
  await engine.noun.set({ ...set(1, 'lunga', 'uno'), ttlSeconds: 100 })
  await engine.noun.set({ ...set(1, 'lunga', 'due'), ttlSeconds: 100 })
  clock.advance(5_000)
  const writes = store.counts.sets
  const expired = await engine.noun.purge({ scope: 'expired' })
  expect(expired).toMatchObject({ removedEntries: 1, removedNamespaces: 0 })
  expect(expired.freedBytes).toBeGreaterThan(64)
  expect(store.counts.sets).toBe(writes + 1) // solo "uno" è stato riscritto
  const all = await engine.noun.purge({ scope: 'all', namespace: 'uno' })
  expect(all).toMatchObject({ removedEntries: 1, removedNamespaces: 1 })
  expect([...store.data.keys()]).toEqual(['ns:due'])
})

test('engine: le versioni non si riusano finche il namespace esiste; dopo purge all ripartono da 1 (limite documentato)', async () => {
  const { engine } = harness()
  const first = await engine.noun.set(set('a'))
  expect(first).toMatchObject({ isSet: true, version: 1 })
  // cancellare la chiave non azzera il contatore del namespace: niente ABA
  await engine.noun.delete({ namespace: 'cache', key: 'k' })
  expect(await engine.noun.set(set('b'))).toMatchObject({ isSet: true, version: 2 })
  // purge all rimuove il documento, contatore compreso: una versione tenuta da prima puo ricomparire
  await engine.noun.purge({ scope: 'all', namespace: 'cache' })
  expect(await engine.noun.set(set('c'))).toMatchObject({ isSet: true, version: 1 })
})

test('engine: un namespace v1 si legge senza essere riscritto, e la prima scrittura lo porta a v2', async () => {
  const v1 = { schema: 1, items: { vecchia: { value: 'sì', expires: T0 / 1000 + 600 } } }
  const { engine, store, debug } = harness({}, { 'ns:legacy': v1 })

  const stats = await engine.noun.stats({})
  expect(stats.namespaces[0]).toMatchObject({ name: 'legacy', health: 'legacy', entries: 1 })
  expect(await engine.noun.get({ namespace: 'legacy', key: 'vecchia' })).toMatchObject({ isFound: true, value: 'sì' })
  expect(store.counts.sets).toBe(0)
  expect((store.data.get('ns:legacy') as { schema: number }).schema).toBe(1)

  const out = await engine.noun.set(set('nuova', 'altra', 'legacy'))
  expect(out).toMatchObject({ isSet: true, version: 2 })
  const doc = store.data.get('ns:legacy') as { schema: number; rev: number; entries: { k: string }[] }
  expect(doc.schema).toBe(2)
  expect(doc.rev).toBe(1)
  expect(doc.entries.map(e => e.k)).toEqual(['vecchia', 'altra'])
  expect(debug.some(line => line.includes('migrato dallo schema 1'))).toBe(true)
})

test('engine: uno schema più nuovo non viene mai sovrascritto; purge all è la via di fuga', async () => {
  const future = { schema: 9, misterioso: [1, 2, 3] }
  const { engine, store } = harness({}, { 'ns:futuro': future })
  expect(await engine.noun.set(set(1, 'k', 'futuro'))).toMatchObject({
    isSet: false,
    reason: 'unsupported-schema',
  })
  expect(await engine.noun.get({ namespace: 'futuro', key: 'k' })).toEqual({ isFound: false, version: 0 })
  expect((await engine.noun.stats({})).namespaces[0]).toMatchObject({ name: 'futuro', health: 'unsupported' })
  expect(store.data.get('ns:futuro')).toEqual(future)
  expect(await engine.noun.purge({ scope: 'expired' })).toMatchObject({ removedEntries: 0 })
  expect(store.data.get('ns:futuro')).toEqual(future)
  expect(await engine.noun.purge({ scope: 'all', namespace: 'futuro' })).toMatchObject({ removedNamespaces: 1 })
  expect(store.data.size).toBe(0)
})

test('engine: un documento illeggibile viene sostituito alla prima scrittura e segnalato nel debug', async () => {
  const { engine, store, debug } = harness({}, { 'ns:rotto': 'non sono json valido per il vault' })
  expect((await engine.noun.stats({})).namespaces[0]).toMatchObject({ health: 'recovered' })
  expect(await engine.noun.set(set('nuovo', 'k', 'rotto'))).toMatchObject({ isSet: true, version: 1 })
  expect((store.data.get('ns:rotto') as { schema: number }).schema).toBe(2)
  expect(debug.some(line => line.includes('riparato'))).toBe(true)
})

test('engine: info e stats espongono contratto, tetti e contatori di sessione', async () => {
  const { engine } = harness({ maxNamespaces: 3 })
  await engine.noun.set(set(1))
  await engine.noun.get({ namespace: 'cache', key: 'k' })
  await engine.noun.get({ namespace: 'cache', key: 'manca' })
  const info = await engine.noun.info()
  expect(info).toMatchObject({ apiVersion: '1.0.0', schema: 2, now: T0, namespaces: 1 })
  expect(info.limits.maxNamespaces).toBe(3)
  const stats = await engine.noun.stats({ namespace: 'cache' })
  expect(stats.totals).toMatchObject({ namespaces: 1, entries: 1, expired: 0 })
  expect(stats.namespaces[0]?.session).toEqual({ gets: 2, hits: 1, misses: 1, conflicts: 0, rejected: 0 })
  expect(stats.namespaces[0]?.counters.sets).toBe(1)
})

test('engine: i valori sono memorizzati come JSON (data in stringa, undefined nei campi scartato)', async () => {
  const { engine } = harness()
  await engine.noun.set(set({ quando: new Date(T0), niente: undefined, lista: [1, 'due'] }))
  const read = await engine.noun.get({ namespace: 'cache', key: 'k' })
  expect(read).toMatchObject({
    isFound: true,
    value: { quando: new Date(T0).toISOString(), lista: [1, 'due'] },
  })
  expect(read.isFound && 'niente' in (read.value as object)).toBe(false)
})
