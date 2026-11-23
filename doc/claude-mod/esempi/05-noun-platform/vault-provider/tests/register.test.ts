import { expect, mock, test } from 'claude-code/testing'
import type { Plugin } from 'claude-code/testing'

import { drive, driver, slash } from './fixtures/driver'
import { namespaceAllowList, noPurgeAll, ttlCap, writeBudget } from './fixtures/policies'
import { T0, useWorld } from './fixtures/world'

const put = (value: unknown, extra: object = {}) => ({ namespace: 'cache', key: 'k', value, ...extra })

test('register: engine.create aggiunge $.vault e info risponde attraverso la catena', { plugins: [driver] }, async ($, on) => {
  useWorld(on)
  expect(await drive($, 'info')).toMatchObject({
    ok: { apiVersion: '1.0.0', schema: 2, now: T0, namespaces: 0 },
  })
})

test('register: set e get passano da $.store e lasciano un documento v2', { plugins: [driver] }, async ($, on) => {
  const world = useWorld(on)
  expect(await drive($, 'set', put({ n: 1 }, { ttlSeconds: 60 }))).toMatchObject({
    ok: { isSet: true, version: 1, expiresAt: T0 + 60_000 },
  })
  expect(await drive($, 'get', { namespace: 'cache', key: 'k' })).toMatchObject({
    ok: { isFound: true, value: { n: 1 }, version: 1 },
  })
  expect([...world.data.keys()]).toEqual(['ns:cache'])
  expect(world.data.get('ns:cache')).toMatchObject({ schema: 2, rev: 1 })
})

test('register: le opzioni di userConfig fissano tetti e comportamento dei namespace nuovi', { plugins: [driver], options: { maxNamespaces: 3, onFull: 'evict', maxBytes: 524288 } }, async ($, on) => {
  useWorld(on)
  expect(await drive($, 'info')).toMatchObject({ ok: { limits: { maxNamespaces: 3, defaultOnFull: 'evict' } } })
  expect(await drive($, 'configure', { namespace: 'nuovo' })).toMatchObject({
    ok: { isConfigured: true, created: true, config: { onFull: 'evict' } },
  })
})

test('register: troppi namespace per la quota dello store riducono maxNamespaces (4 MiB)', { plugins: [driver], options: { maxNamespaces: 32, maxBytes: 524288 } }, async ($, on) => {
  useWorld(on)
  // 3.5 MB di budget / 512 KiB per namespace = 6 namespace al massimo, non 32
  expect(await drive($, 'info')).toMatchObject({ ok: { limits: { maxNamespaces: 6 } } })
})

test('register: una mod può riscrivere l argomento di vault.set (tetto al TTL)', { plugins: [driver, ttlCap] }, async ($, on) => {
  useWorld(on)
  const out = await drive($, 'set', put('v', { ttlSeconds: 600 }))
  expect(out).toMatchObject({ ok: { isSet: true, expiresAt: T0 + 30_000 } })
  // anche senza TTL esplicito la policy lo imposta
  expect(await drive($, 'set', put('v', { key: 'altra' }))).toMatchObject({ ok: { expiresAt: T0 + 30_000 } })
})

test('register: una mod può rifiutare la chiamata: la promessa si rifiuta col motivo e lo store non cambia', { plugins: [driver, namespaceAllowList] }, async ($, on) => {
  const world = useWorld(on)
  const denied = await drive($, 'set', { namespace: 'segreto', key: 'k', value: 1 })
  expect(denied).toEqual({ error: expect.stringContaining('namespace "segreto" non ammesso') })
  expect(world.data.size).toBe(0)
  expect(await drive($, 'set', { namespace: 'toolcache', key: 'k', value: 1 })).toMatchObject({ ok: { isSet: true } })
  expect(world.data.has('ns:toolcache')).toBe(true)
})

test('register: una mod può rispondere al posto del provider con { value }, senza toccare lo store', { plugins: [driver, { name: 'stub', tier: 'user', register(on) { on('vault.get', () => ({ value: { isFound: true, value: 'finto', version: 7, expiresAt: 1 } })) } } satisfies Plugin] }, async ($, on) => {
  const world = useWorld(on)
  expect(await drive($, 'get', { namespace: 'cache', key: 'k' })).toMatchObject({
    ok: { isFound: true, value: 'finto', version: 7 },
  })
  expect(world.reads.count).toBe(0)
})

test('register: next.origin identifica il chiamante, una policy può dare un budget a ciascuno', { plugins: [driver, writeBudget] }, async ($, on) => {
  useWorld(on)
  expect(await drive($, 'set', put(1, { key: 'a' }))).toMatchObject({ ok: { isSet: true } })
  expect(await drive($, 'set', put(2, { key: 'b' }))).toMatchObject({ ok: { isSet: true } })
  expect(await drive($, 'set', put(3, { key: 'c' }))).toEqual({
    error: expect.stringContaining('driver: budget di 2 scritture esaurito'),
  })
  // le letture non sono toccate dalla policy
  expect(await drive($, 'get', { namespace: 'cache', key: 'a' })).toMatchObject({ ok: { isFound: true } })
})

test('register: un osservatore post-order vede l esito tipizzato, compresi i conflitti', { plugins: [driver, {
  name: 'audit',
  tier: 'user',
  register(on) {
    const seen: string[] = []
    on('vault.set', async (_$, e, next) => {
      const outcome = await next(e)
      seen.push(outcome.value?.isSet ? `ok v${outcome.value.version}` : `no ${outcome.value?.reason ?? outcome.deny}`)
      return outcome
    })
    on('command.run', { command: 'audit' }, () => ({ text: seen.join(',') }))
  },
} satisfies Plugin] }, async ($, on) => {
  useWorld(on)
  await drive($, 'set', put(1))
  await drive($, 'set', put(2, { ifVersion: 1 }))
  await drive($, 'set', put(3, { ifVersion: 1 }))
  expect(await slash($, 'audit')).toBe('ok v1,ok v2,no conflict')
})

test('register: /vault stats mostra namespace, quote e chi ha chiamato il noun', { plugins: [driver] }, async ($, on) => {
  useWorld(on)
  await drive($, 'set', put('v', { ttlSeconds: 45 }))
  await drive($, 'get', { namespace: 'cache', key: 'k' })
  await drive($, 'get', { namespace: 'cache', key: 'assente' })
  const text = await slash($, 'vault', 'stats')
  expect(text).toContain('vault-provider · contratto 1.0.0 · schema 2')
  expect(text).toContain('1/8 namespace · 1 voci')
  expect(text).toContain('cache  [ok]  1/500 voci')
  expect(text).toContain('prossima scadenza tra 45 s')
  expect(text).toContain('sessione: get 2 (hit 1, miss 1)')
  // il comando stesso chiama $.vault.stats: compare tra i chiamanti, accanto al driver
  expect(text).toMatch(/driver: get 2 · set 1/)
  expect(text).toMatch(/vault-provider: stats 1/)
})

test('register: /vault purge toglie le scadute; purge all senza --yes non cancella nulla', { plugins: [driver] }, async ($, on) => {
  const world = useWorld(on)
  await drive($, 'set', put('v', { ttlSeconds: 1 }))
  await drive($, 'set', put('w', { key: 'lunga', ttlSeconds: 500 }))
  await world.clock.advance(5_000)
  expect(await slash($, 'vault', 'purge')).toContain('1 voci')
  expect(await drive($, 'keys', { namespace: 'cache' })).toEqual({ ok: { keys: ['lunga'], isTruncated: false } })

  const refused = await slash($, 'vault', 'purge all')
  expect(refused).toContain('--yes')
  expect(world.data.has('ns:cache')).toBe(true)

  const done = await slash($, 'vault', 'purge all cache --yes')
  expect(done).toContain('1 namespace rimossi')
  expect(world.data.size).toBe(0)
})

test('register: una policy su vault.purge governa anche il comando /vault purge', { plugins: [driver, noPurgeAll] }, async ($, on) => {
  const world = useWorld(on)
  await drive($, 'set', put('v'))
  const text = await slash($, 'vault', 'purge all --yes')
  expect(text).toContain('/vault: ')
  expect(text).toContain('purge all è vietato dalla policy')
  expect(world.data.has('ns:cache')).toBe(true)
  // lo scope "expired" passa
  expect(await slash($, 'vault', 'purge expired')).toContain('0 voci')
})

test('register: session.start registra /vault con il suggerimento degli argomenti', { plugins: [] }, async ($, on) => {
  useWorld(on)
  const registered: { name: string; hint?: string }[] = []
  on('session.start', () => ({ cwd: '/work' }))
  on('command.register', (_$, e) => {
    registered.push({ name: e.name, hint: e.argumentHint })
    return { value: { command: e.name } }
  })
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  expect(registered).toEqual([{ name: 'vault', hint: 'stats|purge [namespace]' }])
})

test('register: argomenti del comando sbagliati danno un messaggio e l uso, senza chiamare il noun', { plugins: [] }, async ($, on) => {
  const world = useWorld(on)
  expect(await slash($, 'vault', 'frobnicate')).toContain('sottocomando sconosciuto "frobnicate"')
  expect(await slash($, 'vault', 'purge --force')).toContain('opzione sconosciuta --force')
  expect(await slash($, 'vault', '')).toContain('/vault stats')
  expect(world.reads.count).toBe(0)
})

test('register: un argomento non valido rifiuta la chiamata senza leggere né scrivere', { plugins: [driver] }, async ($, on) => {
  const world = useWorld(on)
  const out = await drive($, 'get', { namespace: 'Non Valido', key: 'k' })
  expect(out).toEqual({ error: expect.stringContaining('namespace non valido') })
  expect(world.reads.count).toBe(0)
  expect(world.data.size).toBe(0)
})

test('register: se $.store fallisce l errore arriva al chiamante, che può degradare', { plugins: [driver] }, async ($, on) => {
  mock.clock(on, { now: T0 })
  on('store.get', () => ({ deny: 'disco guasto' }))
  const out = await drive($, 'get', { namespace: 'cache', key: 'k' })
  expect(out).toEqual({ error: expect.stringContaining('disco guasto') })
})
