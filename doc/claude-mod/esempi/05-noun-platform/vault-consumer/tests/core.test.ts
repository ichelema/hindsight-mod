// Il core puro, senza motore: nomi degli strumenti, impronta delle chiamate, forma della voce, opzioni,
// diagnosi del provider, interruttore, contatori e comando. Sono le regole che reggono la cache.
import { expect, test } from 'claude-code/testing'

import { createBreaker } from '../hooks/core/breaker'
import { classifyProbe, describeProvider, isMissingNounError, majorOf } from '../hooks/core/compat'
import { annotation, ageSeconds, buildEntry, describeAge, fitsBudget, parseEntry } from '../hooks/core/entry'
import { canonicalJson, fingerprint, hash64, sameValue, utf8Length } from '../hooks/core/fingerprint'
import { optionsFromRaw } from '../hooks/core/options'
import { createCounter, emptyStats, parseCommand, renderStatus, reviveStats } from '../hooks/core/stats'
import { invalidationScopes, matchesTool, parseToolList, scopeOf } from '../hooks/core/tools'

test('tools: l elenco si normalizza (spazi, voci vuote, doppioni)', () => {
  expect(parseToolList(' Grep, Glob ,,Grep , mcp__docs__* ')).toEqual(['Grep', 'Glob', 'mcp__docs__*'])
  expect(parseToolList('')).toEqual([])
})

test('tools: nome esatto o prefisso con asterisco finale; l asterisco da solo non vale "tutto"', () => {
  expect(matchesTool(['Grep'], 'Grep')).toBe(true)
  expect(matchesTool(['Grep'], 'GrepX')).toBe(false)
  expect(matchesTool(['mcp__docs__*'], 'mcp__docs__search')).toBe(true)
  expect(matchesTool(['mcp__docs__*'], 'mcp__other__search')).toBe(false)
  expect(matchesTool(['*'], 'Grep')).toBe(false)
})

test('tools: lo scope dice dove vive il risultato', () => {
  expect(scopeOf('Grep')).toBe('fs')
  expect(scopeOf('Bash')).toBe('fs')
  expect(scopeOf('WebFetch')).toBe('net')
  expect(scopeOf('mcp__docs__search')).toBe('mcp')
})

test('invalidazione: vale la dichiarazione del core, non il nome dello strumento', () => {
  expect(invalidationScopes('Bash', { isReadOnly: true })).toEqual([])
  expect(invalidationScopes('Bash', {})).toEqual(['fs'])
  expect(invalidationScopes('Edit', {})).toEqual(['fs'])
  expect(invalidationScopes('TodoWrite', {})).toEqual([])
})

test('invalidazione: un server MCP può toccare i file, la rete scade solo per TTL', () => {
  expect(invalidationScopes('mcp__docs__update', {})).toEqual(['fs', 'mcp'])
  expect(invalidationScopes('WebFetch', {})).toEqual([])
})

test('impronta: l ordine dei campi non conta, undefined sparisce, un array con undefined diventa null', () => {
  expect(canonicalJson({ b: 1, a: { d: undefined, c: [1, undefined, 'x'] } })).toBe('{"a":{"c":[1,null,"x"]},"b":1}')
  expect(sameValue({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true)
  expect(sameValue({ a: 1 }, { a: 2 })).toBe(false)
})

test('impronta: BigInt, cicli e strutture troppo profonde non sono memorizzabili (undefined, nessuna eccezione)', () => {
  const loop: Record<string, unknown> = {}
  loop.self = loop
  expect(canonicalJson({ n: 1n })).toBeUndefined()
  expect(canonicalJson(loop)).toBeUndefined()
  expect(sameValue(loop, loop)).toBe(false)
})

test('impronta: la busta del motore (id della chiamata, agentId) non entra nella chiave', () => {
  const a = fingerprint('Grep', { pattern: 'TODO', tool_use_id: 'toolu_1' }, '/w')
  const b = fingerprint('Grep', { tool_use_id: 'toolu_2', agentId: 'sub-1', pattern: 'TODO' }, '/w')
  expect(a).toBeDefined()
  expect(a?.key).toBe(b?.key)
  expect(a?.key).toMatch(/^fs\/[0-9a-f]{16}$/)
})

test('impronta: strumento, directory e input cambiano la chiave; la rete ha il suo prefisso', () => {
  const base = fingerprint('Grep', { pattern: 'x' }, '/w')?.key
  expect(fingerprint('Glob', { pattern: 'x' }, '/w')?.key).not.toBe(base)
  expect(fingerprint('Grep', { pattern: 'x' }, '/altro')?.key).not.toBe(base)
  expect(fingerprint('Grep', { pattern: 'y' }, '/w')?.key).not.toBe(base)
  expect(fingerprint('WebFetch', { url: 'https://a.test', prompt: 'p' }, '/w')?.key).toMatch(/^net\//)
  expect(fingerprint('mcp__docs__search', { q: 1 }, '/w')?.key).toMatch(/^mcp\//)
})

test('impronta: un input enorme o non serializzabile non è memorizzabile', () => {
  expect(fingerprint('Grep', { pattern: 'x'.repeat(5000) }, '/w')).toBeUndefined()
  expect(fingerprint('Grep', { pattern: 1n }, '/w')).toBeUndefined()
})

test('hash64 e utf8Length: 16 cifre esadecimali stabili, lunghezza in byte con le coppie surrogate', () => {
  expect(hash64('abc')).toMatch(/^[0-9a-f]{16}$/)
  expect(hash64('abc')).toBe(hash64('abc'))
  expect(hash64('abc')).not.toBe(hash64('abd'))
  expect([utf8Length('a'), utf8Length('è'), utf8Length('€'), utf8Length('😀')]).toEqual([1, 2, 3, 4])
})

test('voce: si riconosce solo la propria forma; una collisione di hash vale come assente', () => {
  const entry = buildEntry('Grep', '{"a":1}', { n: 1 }, 1000)
  expect(parseEntry(JSON.parse(JSON.stringify(entry)), '{"a":1}')).toEqual(entry)
  expect(parseEntry(entry, '{"a":2}')).toBeUndefined()
  expect(parseEntry({ ...entry, v: 2 }, '{"a":1}')).toBeUndefined()
  expect(parseEntry({ ...entry, storedAt: 'ieri' }, '{"a":1}')).toBeUndefined()
  expect(parseEntry('spazzatura', '{"a":1}')).toBeUndefined()
  expect(parseEntry(null, '{"a":1}')).toBeUndefined()
})

test('voce: il limite di dimensione conta i byte, e undefined non è un risultato', () => {
  expect(fitsBudget({ text: 'ciao' }, 100)).toBe(true)
  expect(fitsBudget({ text: 'x'.repeat(200) }, 100)).toBe(false)
  expect(fitsBudget(undefined, 100)).toBe(false)
  expect(fitsBudget({ text: 'è'.repeat(30) }, 40)).toBe(false) // 30 caratteri = 60 byte
})

test('voce: età e nota per il modello', () => {
  const entry = buildEntry('Glob', '{}', [], 10_000)
  expect(ageSeconds(entry, 75_000)).toBe(65)
  expect(ageSeconds(entry, 5_000)).toBe(0) // un orologio che torna indietro non dà età negative
  expect([describeAge(45), describeAge(180), describeAge(7300)]).toEqual(['45 s', '3 min', '2 h'])
  expect(annotation(entry, 65)).toContain('Glob servito dalla cache (1 min fa)')
})

test('opzioni: i default, i valori sconosciuti e i valori fuori scala', () => {
  expect(optionsFromRaw({})).toEqual({
    mode: 'cache', ttlSeconds: 120, tools: ['Grep', 'Glob', 'WebFetch'], maxResultBytes: 32768, isAnnotated: true,
  })
  const odd = optionsFromRaw({ mode: 'turbo', ttlSeconds: 99999, maxResultBytes: 1, cacheTools: 'A, B*', annotate: false })
  expect(odd).toEqual({ mode: 'cache', ttlSeconds: 3600, tools: ['A', 'B*'], maxResultBytes: 256, isAnnotated: false })
  expect(optionsFromRaw({ mode: 'observe', ttlSeconds: 'molto' }).ttlSeconds).toBe(120)
})

test('provider: major supportata = pronto; altra major o versione illeggibile = incompatibile', () => {
  expect(classifyProbe({ info: { apiVersion: '1.4.2' } })).toEqual({ kind: 'ready', apiVersion: '1.4.2' })
  expect(classifyProbe({ info: { apiVersion: '2.0.0' } })).toEqual({ kind: 'incompatible', apiVersion: '2.0.0' })
  expect(classifyProbe({ info: { apiVersion: 7 } })).toEqual({ kind: 'incompatible', apiVersion: '?' })
  expect([majorOf('1.0.0'), majorOf('x'), majorOf(undefined)]).toEqual([1, undefined, undefined])
})

test('provider: un noun assente (TypeError) è diverso da un provider che rifiuta (Error)', () => {
  const missing = new TypeError("undefined is not an object (evaluating '$.vault.info')")
  expect(isMissingNounError(missing)).toBe(true)
  expect(isMissingNounError(new TypeError("Cannot read properties of undefined (reading 'info')"))).toBe(true)
  expect(isMissingNounError(new Error('vault-provider: negato dalla policy'))).toBe(false)
  expect(classifyProbe({ error: missing }).kind).toBe('absent')
  expect(classifyProbe({ error: new Error('negato') })).toEqual({ kind: 'unavailable', message: 'negato' })
  expect(describeProvider({ kind: 'absent' })).toContain('senza cache')
})

test('interruttore: si apre dopo N errori CONSECUTIVI della stessa operazione, un successo azzera solo la sua serie', () => {
  const breaker = createBreaker(3)
  expect([breaker.recordFailure('scrittura', 'a'), breaker.recordFailure('scrittura', 'b')]).toEqual([false, false])
  breaker.recordSuccess('lettura') // le letture riuscite non cancellano gli errori delle scritture
  expect(breaker.recordFailure('scrittura', 'c')).toBe(true)
  expect(breaker.view().reason).toContain('3 errori consecutivi in scrittura')
  breaker.reset()
  expect(breaker.isOpen()).toBe(false)
  breaker.recordFailure('lettura', 'x')
  breaker.recordSuccess('lettura')
  expect([breaker.recordFailure('lettura', 'y'), breaker.recordFailure('lettura', 'z')]).toEqual([false, false])
  expect(breaker.isOpen()).toBe(false)
  breaker.trip('guasto grave')
  breaker.trip('ignorato: il primo motivo resta')
  expect(breaker.view()).toEqual({ isOpen: true, reason: 'guasto grave' })
})

test('contatori: dirty solo se cambiati, rilettura difensiva da $.state', () => {
  const counter = createCounter()
  expect(counter.takeDirty()).toBe(false)
  counter.bump('hits')
  counter.bump('hits')
  expect(counter.takeDirty()).toBe(true)
  expect(counter.takeDirty()).toBe(false)
  expect(counter.snapshot().hits).toBe(2)
  expect(reviveStats({ hits: 4, misses: -1, stale: 'x', stores: 2.9 })).toEqual({ ...emptyStats(), hits: 4, stores: 2 })
  expect(reviveStats(null)).toEqual(emptyStats())
})

test('comando: testo di stato con percentuale, osservazione e interruttore aperto', () => {
  const options = optionsFromRaw({ mode: 'observe' })
  const text = renderStatus({
    options,
    provider: { kind: 'ready', apiVersion: '1.0.0' },
    breaker: { isOpen: true, reason: 'invalidazione fallita' },
    stats: { ...emptyStats(), hits: 3, misses: 1, wouldHit: 5, stale: 2 },
  })
  expect(text).toContain('modalità observe, vault-provider pronto (API 1.0.0)')
  expect(text).toContain('3 hit su 4 ricerche (75%)')
  expect(text).toContain('5 hit simulate su 6, di cui 2 con risultato diverso')
  expect(text).toContain('cache SPENTA')
})

test('comando: sottocomandi riconosciuti, resto rifiutato con un motivo', () => {
  expect(parseCommand('')).toEqual({ kind: 'status' })
  expect(parseCommand(' clear ')).toEqual({ kind: 'clear' })
  expect(parseCommand('reset')).toEqual({ kind: 'reset' })
  expect(parseCommand('frobnicate')).toEqual({ kind: 'error', message: 'sottocomando sconosciuto "frobnicate"' })
  expect(parseCommand('clear now')).toEqual({ kind: 'error', message: 'troppi argomenti' })
})
