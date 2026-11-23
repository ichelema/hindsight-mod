// Il consumer attraverso la catena di eventi, con un provider finto come plugin e policy "vicine".
// Qui si vede ciò che i test del core non possono mostrare: l ordine delle mod, `$.vault` tipizzato dal
// contratto, la degradazione senza provider e il comportamento sotto le policy di altre mod.
import { expect, test } from 'claude-code/testing'

import { fakeProvider } from './fixtures/fake-provider'
import {
  auditor, brokenGet, configureDenied, infoDenied, managedGrepLimit, providerV2, ttlCap, writesDenied,
} from './fixtures/policies'
import { edit, glob, grep, peek, readStats, slash, startSession, stateReader, T0, useCore, useWorld } from './fixtures/world'

const stats = readStats

test('con provider: la seconda Grep uguale è servita dalla cache e lo strumento non gira', { plugins: [fakeProvider] }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  const first = await grep($, 'TODO')
  const second = await grep($, 'TODO')
  expect(core.count('Grep')).toBe(1)
  expect(first).toMatchObject({ result: { tool: 'Grep', n: 1 }, text: expect.stringContaining('Grep') })
  expect(second).toMatchObject({ result: { tool: 'Grep', n: 1 }, context: [expect.stringContaining('servito dalla cache')] })
  expect(Object.keys((await peek($)).rows)).toEqual([expect.stringMatching(/^toolcache\|fs\/[0-9a-f]{16}$/)])
})

test('con provider: i contatori sono in $.state, leggibili da qualunque mod', { plugins: [fakeProvider, stateReader] }, async ($, on) => {
  useWorld(on)
  useCore(on)
  await grep($, 'a')
  await grep($, 'a')
  await grep($, 'b')
  const { value } = await stats($)
  expect(value).toMatchObject({ hits: 1, misses: 2, stores: 2, errors: 0 })
})

test('session.start: registra /toolcache e configura il namespace come cache (espelle i più vecchi)', { plugins: [fakeProvider] }, async ($, on) => {
  const world = useWorld(on)
  useCore(on)
  await startSession($)
  expect(world.registered).toEqual(['toolcache'])
  expect((await peek($)).configured).toMatchObject({
    toolcache: { namespace: 'toolcache', onFull: 'evict', defaultTtlSeconds: 120, maxValueBytes: 32768 + 2560 },
  })
})

test('una scrittura (Edit) invalida i risultati del disco: la Grep successiva gira di nuovo', { plugins: [fakeProvider, stateReader] }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  await grep($, 'x')
  await grep($, 'x')
  expect(core.count('Grep')).toBe(1)
  await edit($)
  await grep($, 'x')
  expect(core.count('Grep')).toBe(2)
  expect((await stats($)).value).toMatchObject({ hits: 1, invalidations: 1 })
})

test('il TTL scade col tempo del vault: dopo 120 s la stessa Grep rigira', { plugins: [fakeProvider] }, async ($, on) => {
  const world = useWorld(on)
  const core = useCore(on)
  await glob($, '*.ts')
  await world.clock.advance(119_000)
  await glob($, '*.ts')
  expect(core.count('Glob')).toBe(1)
  await world.clock.advance(2_000)
  await glob($, '*.ts')
  expect(core.count('Glob')).toBe(2)
})

test('senza provider: nessuna eccezione, gli strumenti girano sempre e /toolcache spiega perché', { plugins: [] }, async ($, on) => {
  const world = useWorld(on)
  const core = useCore(on)
  await startSession($)
  await grep($, 'x')
  await grep($, 'x')
  expect(core.count('Grep')).toBe(2)
  const text = await slash($, 'toolcache')
  expect(text).toContain('vault-provider NON caricato')
  expect(text).toContain('0 hit su 0 ricerche')
  // L utente lo vede una volta sola, come riga dim nella trascrizione (non va al modello).
  expect(world.logs.filter(line => line.to === 'transcript')).toEqual([
    { to: 'transcript', text: expect.stringContaining('vault-provider NON caricato') },
  ])
})

test('senza provider e senza session.start: la prima chiamata scopre l assenza da sola', { plugins: [] }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  await edit($)
  await grep($, 'x')
  expect(core.runs.map(run => run.tool)).toEqual(['Edit', 'Grep'])
  expect(await slash($, 'toolcache')).toContain('NON caricato')
})

test('provider con altra major (API 2.x): cache disattivata, nessuna chiamata oltre info', { plugins: [fakeProvider, providerV2, auditor] }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  await grep($, 'x')
  await grep($, 'x')
  expect(core.count('Grep')).toBe(2)
  expect(await slash($, 'toolcache')).toContain('API 2.0.0, incompatibile')
  expect(await slash($, 'audit')).toBe('vault-consumer vault.info')
})

test('provider che rifiuta info (policy): cache disattivata con il motivo, strumenti normali', { plugins: [fakeProvider, infoDenied] }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  await grep($, 'x')
  await grep($, 'x')
  expect(core.count('Grep')).toBe(2)
  expect(await slash($, 'toolcache')).toContain('non risponde')
  expect(await slash($, 'toolcache')).toContain('info sospeso dalla policy')
})

test('policy che riscrive vault.set (TTL massimo 30 s): la cache la rispetta senza saperlo', { plugins: [fakeProvider, ttlCap] }, async ($, on) => {
  const world = useWorld(on)
  const core = useCore(on)
  await grep($, 'x')
  await world.clock.advance(29_000)
  await grep($, 'x')
  expect(core.count('Grep')).toBe(1)
  await world.clock.advance(2_000)
  await grep($, 'x')
  expect(core.count('Grep')).toBe(2)
})

test('policy che rifiuta le scritture: dopo tre rifiuti la cache si spegne, gli strumenti non se ne accorgono', { plugins: [auditor, fakeProvider, writesDenied] }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  for (const pattern of ['a', 'b', 'c', 'd', 'e']) await grep($, pattern)
  expect(core.count('Grep')).toBe(5)
  const text = await slash($, 'toolcache')
  expect(text).toContain('cache SPENTA')
  expect(text).toContain('3 errori consecutivi in scrittura')
  // L auditor sta PRIMA (più esterno) della policy, quindi vede anche i rifiuti. Dopo lo spegnimento il vault
  // non viene più toccato: 3 get e 3 set rifiutati, poi nessuna chiamata (le Grep d ed e girano senza cache).
  const calls = (await slash($, 'audit')).split('\n')
  expect(calls.filter(line => line.endsWith('vault.get'))).toHaveLength(3)
  expect(calls.filter(line => line.endsWith('vault.set (negato)'))).toHaveLength(3)
  expect(calls).toHaveLength(2 + 3 + 3) // info e configure all avvio, poi 3 coppie get/set
})

test('policy che rifiuta la creazione del namespace: la cache resta spenta fin dall avvio', { plugins: [fakeProvider, configureDenied] }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  await startSession($)
  await grep($, 'x')
  await grep($, 'x')
  expect(core.count('Grep')).toBe(2)
  expect(await slash($, 'toolcache')).toContain('configurazione del namespace rifiutata: ')
})

test('un provider che risponde spazzatura non rompe lo strumento: il .catch dell hook lo esegue comunque', { plugins: [fakeProvider, brokenGet] }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  const answer = await grep($, 'x')
  expect(answer).toMatchObject({ result: { tool: 'Grep', n: 1 } })
  expect(core.count('Grep')).toBe(1) // eseguita una volta sola, non due
})

test('observe: lo strumento gira sempre, il consumer misura quante hit avrebbe fatto', { plugins: [fakeProvider, stateReader], options: { mode: 'observe' } }, async ($, on) => {
  useWorld(on)
  const core = useCore(on, (run, n) => ({ result: { tool: run.tool, files: n >= 3 ? ['a', 'b'] : ['a'] }, isReadOnly: true }))
  await grep($, 'x')
  await grep($, 'x')
  await grep($, 'x')
  expect(core.count('Grep')).toBe(3)
  expect((await stats($)).value).toMatchObject({ hits: 0, misses: 1, wouldHit: 2, stale: 1 })
  expect(await slash($, 'toolcache')).toContain('2 hit simulate su 3, di cui 1 con risultato diverso')
})

test('mode off: il consumer non chiama mai $.vault', { plugins: [fakeProvider, auditor], options: { mode: 'off' } }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  await startSession($)
  await grep($, 'x')
  await grep($, 'x')
  await slash($, 'toolcache')
  expect(core.count('Grep')).toBe(2)
  expect(await slash($, 'audit')).toBe('')
})

test('cacheTools configurabile: un prefisso MCP entra in cache solo se il core lo dichiara di sola lettura', { plugins: [fakeProvider], options: { cacheTools: 'mcp__docs__*' } }, async ($, on) => {
  useWorld(on)
  const core = useCore(on, run => ({ result: { tool: run.tool }, ...(run.input.safe === true ? { isReadOnly: true as const } : {}) }))
  await $.tool.call({ tool: 'mcp__docs__search', safe: true })
  await $.tool.call({ tool: 'mcp__docs__search', safe: true })
  await $.tool.call({ tool: 'mcp__docs__write', safe: false })
  await $.tool.call({ tool: 'mcp__docs__write', safe: false })
  expect(core.count('mcp__docs__search')).toBe(1)
  expect(core.count('mcp__docs__write')).toBe(2)
})

test('una policy gestita (tier prepend) governa anche le hit: la cache non aggira chi sta sopra di lei', { plugins: [fakeProvider, managedGrepLimit] }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  expect(await grep($, 'x')).toMatchObject({ result: { n: 1 } })
  // La voce è in cache, ma la seconda Grep è rifiutata PRIMA di arrivare al consumer.
  expect(await grep($, 'x')).toMatchObject({ deny: expect.stringContaining('una sola Grep consentita') })
  expect(core.count('Grep')).toBe(1)
})

test('osservazione del noun: un auditor vede le chiamate del consumer, con il nome del chiamante', { plugins: [fakeProvider, auditor] }, async ($, on) => {
  useWorld(on)
  useCore(on)
  await startSession($)
  await grep($, 'x')
  await grep($, 'x')
  const lines = (await slash($, 'audit')).split('\n')
  expect(lines).toEqual([
    'vault-consumer vault.info',
    'vault-consumer vault.configure',
    'vault-consumer vault.get',
    'vault-consumer vault.set',
    'vault-consumer vault.get',
  ])
})

test('/toolcache clear svuota la cache; la Grep successiva rigira', { plugins: [fakeProvider] }, async ($, on) => {
  useWorld(on)
  const core = useCore(on)
  await grep($, 'x')
  expect(await slash($, 'toolcache', 'clear')).toContain('cache svuotata.')
  expect((await peek($)).rows).toEqual({})
  await grep($, 'x')
  expect(core.count('Grep')).toBe(2)
})

test('/toolcache reset: riapre l interruttore, azzera i contatori e rifà la prova del provider', { plugins: [fakeProvider, writesDenied] }, async ($, on) => {
  useWorld(on)
  useCore(on)
  for (const pattern of ['a', 'b', 'c']) await grep($, pattern)
  expect(await slash($, 'toolcache')).toContain('cache SPENTA')
  const text = await slash($, 'toolcache', 'reset')
  expect(text).toContain('cache e contatori azzerati.')
  expect(text).not.toContain('SPENTA')
  expect(text).toContain('0 hit su 0 ricerche')
})

test('/toolcache: sottocomando sconosciuto, uso mostrato', { plugins: [fakeProvider] }, async ($, on) => {
  useWorld(on)
  const text = await slash($, 'toolcache', 'frobnicate')
  expect(text).toContain('sottocomando sconosciuto "frobnicate"')
  expect(text).toContain('/toolcache clear')
})

test('orologio: la nota della hit usa l età calcolata sul clock del motore', { plugins: [fakeProvider] }, async ($, on) => {
  const world = useWorld(on)
  useCore(on)
  await glob($, '*.md')
  await world.clock.advance(65_000)
  const hit = await glob($, '*.md')
  expect(hit).toMatchObject({ context: [expect.stringContaining('(1 min fa)')] })
  expect(world.clock.now()).toBe(T0 + 65_000)
})
