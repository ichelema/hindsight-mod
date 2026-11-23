// L orchestratore della cache con un vault in memoria: hit e miss, TTL, invalidazione, modalità observe,
// e i casi che rendono una cache pericolosa se sbagliati (corse, collisioni, guasti, risultati non fidati).
import { expect, test } from 'claude-code/testing'

import { createBreaker } from '../hooks/core/breaker'
import { cachedToolCall, clearAll } from '../hooks/core/cache'
import type { CacheDeps } from '../hooks/core/cache'
import { fingerprint } from '../hooks/core/fingerprint'
import { optionsFromRaw } from '../hooks/core/options'
import { createCounter } from '../hooks/core/stats'
import { createMemoryVault, T0 } from './fixtures/memory-vault'

type Answer = Awaited<ReturnType<typeof cachedToolCall>>

/** Una lettura come la dichiara il core: `isReadOnly` c è, ed è lui a metterlo. */
const readOnly = (result: unknown): Answer => ({ result, text: JSON.stringify(result), isReadOnly: true })
/** Una scrittura: il core non mette `isReadOnly`. */
const write = (result: unknown): Answer => ({ result, text: JSON.stringify(result) })

function setup(raw: Record<string, string | number | boolean> = {}, cwd = '/w') {
  const vault = createMemoryVault()
  const logs: string[] = []
  const deps: CacheDeps = {
    vault: vault.port,
    now: async () => vault.time.now,
    cwd: async () => cwd,
    options: optionsFromRaw(raw),
    counter: createCounter(),
    breaker: createBreaker(),
    epoch: { value: 0 },
    debug: text => logs.push(text),
  }
  let executions = 0
  /** Chiama la cache come farebbe l hook; `answer` è ciò che lo strumento "vero" restituisce se viene eseguito. */
  const call = (
    tool: string,
    input: Record<string, unknown>,
    answer?: (n: number) => Answer,
  ): Promise<Answer> =>
    cachedToolCall(deps, { tool, input }, async () => {
      executions += 1
      return answer === undefined ? (tool === 'Edit' ? write({ n: executions }) : readOnly({ n: executions })) : answer(executions)
    })
  return { vault, deps, logs, call, executions: () => executions, stats: () => deps.counter.snapshot() }
}

test('cache: la prima chiamata esegue e salva, la seconda è servita senza eseguire lo strumento', async () => {
  const t = setup()
  const first = await t.call('Grep', { pattern: 'TODO' })
  const second = await t.call('Grep', { pattern: 'TODO' })
  expect(t.executions()).toBe(1)
  expect(first).toMatchObject({ result: { n: 1 }, isReadOnly: true })
  // La hit risponde con il risultato salvato e una nota per il modello; niente `text` né `isReadOnly`: sono del core.
  expect(second).toEqual({ result: { n: 1 }, context: [expect.stringContaining('servito dalla cache (0 s fa)')] })
  expect(t.stats()).toMatchObject({ hits: 1, misses: 1, stores: 1, errors: 0 })
  expect(t.vault.keys()).toHaveLength(1)
})

test('cache: input diversi hanno voci diverse, e l ordine dei campi non cambia la voce', async () => {
  const t = setup()
  await t.call('Grep', { pattern: 'a', path: 'src' })
  await t.call('Grep', { path: 'src', pattern: 'a' })
  await t.call('Grep', { pattern: 'b', path: 'src' })
  expect(t.executions()).toBe(2)
  expect(t.vault.keys()).toHaveLength(2)
})

test('cache: la stessa chiamata in una directory diversa è un altra chiamata (il vault è condiviso tra progetti)', async () => {
  const a = setup({}, '/progetto-a')
  await a.call('Grep', { pattern: 'x' })
  const key = fingerprint('Grep', { pattern: 'x' }, '/progetto-a')?.key ?? ''
  expect(a.vault.row(key)).toBeDefined()
  expect(fingerprint('Grep', { pattern: 'x' }, '/progetto-b')?.key).not.toBe(key)
})

test('cache: il TTL è del vault; scaduta la voce lo strumento torna a girare', async () => {
  const t = setup({ ttlSeconds: 30 })
  await t.call('Glob', { pattern: '*.ts' })
  t.vault.time.now = T0 + 29_000
  await t.call('Glob', { pattern: '*.ts' })
  expect(t.executions()).toBe(1)
  expect(t.vault.row(t.vault.keys()[0] ?? '')?.expiresAt).toBe(T0 + 30_000)
  t.vault.time.now = T0 + 31_000
  await t.call('Glob', { pattern: '*.ts' })
  expect(t.executions()).toBe(2)
  expect(t.stats()).toMatchObject({ hits: 1, misses: 2, stores: 2 })
})

test('cache: la nota con l età si può spegnere (annotate: false) e allora la hit è solo il risultato', async () => {
  const t = setup({ annotate: false })
  await t.call('Grep', { pattern: 'x' })
  expect(await t.call('Grep', { pattern: 'x' })).toEqual({ result: { n: 1 } })
})

test('modalità off: non tocca il vault, nemmeno per leggere', async () => {
  const t = setup({ mode: 'off' })
  await t.call('Grep', { pattern: 'x' })
  await t.call('Grep', { pattern: 'x' })
  await t.call('Edit', { file_path: 'a.ts' })
  expect(t.executions()).toBe(3)
  expect(t.vault.calls).toEqual([])
})

test('strumenti fuori elenco: eseguiti sempre, mai letti né scritti', async () => {
  const t = setup()
  await t.call('Read', { file_path: 'a.ts' })
  await t.call('Read', { file_path: 'a.ts' })
  expect(t.executions()).toBe(2)
  expect(t.vault.calls.filter(call => !call.startsWith('delete'))).toEqual([])
})

test('invalidazione: una scrittura svuota i risultati del disco ma non quelli della rete', async () => {
  const t = setup()
  await t.call('Grep', { pattern: 'x' })
  await t.call('WebFetch', { url: 'https://a.test', prompt: 'p' })
  expect(t.vault.keys().map(key => key.split('/')[0]).sort()).toEqual(['fs', 'net'])

  await t.call('Edit', { file_path: 'a.ts' })
  expect(t.vault.keys().map(key => key.split('/')[0])).toEqual(['net'])
  await t.call('Grep', { pattern: 'x' })
  expect(t.executions()).toBe(4) // Grep, WebFetch, Edit, Grep di nuovo
  expect(t.stats().invalidations).toBe(1)
})

test('invalidazione: Bash di sola lettura (dichiarato dal core) non invalida, Bash che scrive sì', async () => {
  const t = setup()
  await t.call('Grep', { pattern: 'x' })
  await t.call('Bash', { command: 'ls' }, () => readOnly('ok'))
  expect(t.vault.keys()).toHaveLength(1)
  await t.call('Bash', { command: 'rm -rf build' }, () => write('ok'))
  expect(t.vault.keys()).toHaveLength(0)
})

test('strumento in elenco che non è una lettura (Bash configurata nella cache): invalida come un Edit invece di restare muto', async () => {
  const t = setup({ cacheTools: 'Bash' })
  await t.call('Bash', { command: 'ls' }, () => readOnly('a.txt'))
  await t.call('Bash', { command: 'ls' }, () => readOnly('a.txt'))
  expect(t.executions()).toBe(1) // la seconda ls è una hit
  await t.call('Bash', { command: 'touch t1' }, () => write('')) // stesso strumento, ma il core non lo dichiara di sola lettura
  expect(t.vault.keys()).toEqual([])
  await t.call('Bash', { command: 'ls' }, () => readOnly('a.txt t1'))
  expect(t.executions()).toBe(3)
  expect(t.stats()).toMatchObject({ hits: 1, invalidations: 1 })
})

test('sicurezza: un esito senza isReadOnly del core non si salva, anche se lo strumento è nell elenco', async () => {
  const t = setup()
  await t.call('Grep', { pattern: 'x' }, () => write({ n: 1 }))
  await t.call('Grep', { pattern: 'x' }, () => write({ n: 1 }))
  expect(t.executions()).toBe(2)
  expect(t.vault.keys()).toEqual([])
  expect(t.stats()).toMatchObject({ skipped: 2, stores: 0 })
})

test('sicurezza: errori e rifiuti dello strumento non si salvano e non contano come miss', async () => {
  const t = setup()
  const failed = await t.call('Grep', { pattern: 'x' }, () => ({ isError: true, result: 'boom', text: 'boom' }))
  const denied = await t.call('Glob', { pattern: 'y' }, () => ({ deny: 'no' }))
  expect(failed).toMatchObject({ isError: true })
  expect(denied).toEqual({ deny: 'no' })
  expect(t.vault.keys()).toEqual([])
  expect(t.stats()).toMatchObject({ skipped: 2, misses: 0, stores: 0 })
})

test('limiti: un risultato più grande di maxResultBytes e un input non serializzabile si eseguono senza cache', async () => {
  const t = setup({ maxResultBytes: 256 })
  await t.call('Grep', { pattern: 'a' }, () => readOnly({ text: 'x'.repeat(400) }))
  await t.call('Grep', { pattern: 1n })
  await t.call('Grep', { pattern: 1n })
  expect(t.executions()).toBe(3)
  expect(t.vault.keys()).toEqual([])
  expect(t.stats().skipped).toBe(3)
})

test('observe: non risponde mai, conta le hit simulate e quelle con risultato diverso (cache stantia)', async () => {
  const t = setup({ mode: 'observe' })
  await t.call('Grep', { pattern: 'x' }, () => readOnly({ files: ['a'] }))
  await t.call('Grep', { pattern: 'x' }, () => readOnly({ files: ['a'] })) // uguale: hit che sarebbe stata giusta
  await t.call('Grep', { pattern: 'x' }, () => readOnly({ files: ['a', 'b'] })) // diverso: avrebbe servito il vecchio
  expect(t.executions()).toBe(3)
  expect(t.stats()).toMatchObject({ misses: 1, wouldHit: 2, stale: 1, hits: 0 })
  // Una voce uguale non si riscrive (non rinfresca il TTL, come farebbe una cache vera); una diversa sì, con CAS sulla versione vista.
  expect(t.vault.calls.filter(call => call.startsWith('set'))).toEqual([
    expect.stringContaining('ifVersion=0'),
    expect.stringMatching(/ifVersion=[1-9]/),
  ])
})

test('guasto: se la lettura fallisce lo strumento gira e non si tenta di scrivere', async () => {
  const t = setup()
  t.vault.faults.get = new Error('disco guasto')
  expect(await t.call('Grep', { pattern: 'x' })).toMatchObject({ result: { n: 1 } })
  expect(t.vault.calls).toEqual([expect.stringContaining('get ')])
  expect(t.stats()).toMatchObject({ errors: 1, stores: 0 })
  expect(t.logs[0]).toContain('lettura fallita: disco guasto')
})

test('guasto: dopo tre errori consecutivi l interruttore spegne la cache e il vault non è più toccato', async () => {
  const t = setup()
  t.vault.faults.set = new Error('negato dalla policy')
  for (const pattern of ['a', 'b', 'c']) await t.call('Grep', { pattern })
  expect(t.deps.breaker.isOpen()).toBe(true)
  const before = t.vault.calls.length
  await t.call('Grep', { pattern: 'd' })
  await t.call('Edit', { file_path: 'a.ts' })
  expect(t.vault.calls).toHaveLength(before)
  expect(t.executions()).toBe(5)
})

test('rifiuti del provider: quota e conflitti non sono guasti; namespace-limit o schema non supportato spengono la cache', async () => {
  const t = setup()
  t.vault.faults.setResult = { isSet: false, reason: 'quota', version: 0, message: 'pieno' }
  await t.call('Grep', { pattern: 'a' })
  expect(t.deps.breaker.isOpen()).toBe(false)
  expect(t.stats()).toMatchObject({ skipped: 1, errors: 0 })

  t.vault.faults.setResult = { isSet: false, reason: 'unsupported-schema', version: 0, message: 'schema nuovo' }
  await t.call('Grep', { pattern: 'b' })
  expect(t.deps.breaker.view().reason).toContain('unsupported-schema')
})

test('CAS: se un altra chiamata identica scrive durante l esecuzione, la sua voce resta e la nostra non la sovrascrive', async () => {
  const t = setup()
  const key = fingerprint('Grep', { pattern: 'x' }, '/w')?.key ?? ''
  const result = await cachedToolCall(t.deps, { tool: 'Grep', input: { pattern: 'x' } }, async () => {
    // Mentre lo strumento gira, "un altro processo" salva la sua risposta per la stessa chiamata.
    t.vault.plant(key, { v: 1, tool: 'Grep', input: fingerprint('Grep', { pattern: 'x' }, '/w')?.canonical, result: { n: 'altro' }, storedAt: T0 })
    return readOnly({ n: 'nostro' })
  })
  expect(result).toMatchObject({ result: { n: 'nostro' } }) // lo strumento ha risposto, il chiamante riceve il suo risultato
  expect((t.vault.row(key)?.value as { result: unknown }).result).toEqual({ n: 'altro' })
  expect(t.stats()).toMatchObject({ skipped: 1, stores: 0 })
  expect(t.logs.join('\n')).toContain('conflict')
})

test('corsa: una ricerca lenta che finisce DOPO una scrittura non salva il suo risultato (ha letto un mondo che non c è più)', async () => {
  const t = setup()
  let release: () => void = () => undefined
  let markStarted: () => void = () => undefined
  const gate = new Promise<void>(resolve => { release = resolve })
  const started = new Promise<void>(resolve => { markStarted = resolve })
  const slowGrep = cachedToolCall(t.deps, { tool: 'Grep', input: { pattern: 'x' } }, async () => {
    markStarted()
    await gate
    return readOnly({ n: 'vecchio' })
  })
  await started
  await t.call('Edit', { file_path: 'a.ts' }) // la scrittura finisce mentre la Grep è ancora in corso
  release()
  await slowGrep
  expect(t.vault.keys()).toEqual([])
  expect(t.stats()).toMatchObject({ skipped: 1, stores: 0 })
})

test('corsa: una invalidazione avvenuta durante la lettura impedisce di servire la voce appena letta', async () => {
  const t = setup()
  await t.call('Grep', { pattern: 'x' })
  t.vault.faults.duringGet = () => { t.deps.epoch.value += 1 }
  const again = await t.call('Grep', { pattern: 'x' })
  expect(again).toMatchObject({ result: { n: 2 } }) // rieseguita, non servita
  expect(t.stats().hits).toBe(0)
})

test('collisione: stessa chiave ma input diverso vale come assente, e la voce estranea viene sostituita con CAS', async () => {
  const t = setup()
  const key = fingerprint('Grep', { pattern: 'x' }, '/w')?.key ?? ''
  t.vault.plant(key, { v: 1, tool: 'Grep', input: '{"altro":true}', result: 'sbagliato', storedAt: T0 })
  const answer = await t.call('Grep', { pattern: 'x' })
  expect(answer).toMatchObject({ result: { n: 1 } })
  expect((t.vault.row(key)?.value as { result: unknown }).result).toEqual({ n: 1 })
  expect(t.vault.calls.at(-1)).toMatch(/set .* ifVersion=[1-9]/)
})

test('dati esterni: un valore che non ha la forma di una voce (altra mod, altra versione) vale come assente', async () => {
  const t = setup()
  const key = fingerprint('Glob', { pattern: '*' }, '/w')?.key ?? ''
  t.vault.plant(key, 'testo qualunque')
  expect(await t.call('Glob', { pattern: '*' })).toMatchObject({ result: { n: 1 } })
  expect(t.stats()).toMatchObject({ hits: 0, misses: 1, stores: 1 })
})

test('invalidazione fallita: la cache non è più affidabile e smette di servire anche le voci rimaste', async () => {
  const t = setup()
  await t.call('Grep', { pattern: 'x' })
  t.vault.faults.delete = new Error('store occupato')
  await t.call('Edit', { file_path: 'a.ts' })
  expect(t.deps.breaker.view().reason).toContain('invalidazione fallita')
  const after = await t.call('Grep', { pattern: 'x' })
  expect(after).toMatchObject({ result: { n: 3 } }) // eseguita davvero, non servita dalla voce rimasta
})

test('orologio o directory non disponibili: niente cache per quella chiamata, lo strumento gira', async () => {
  const t = setup()
  t.deps.cwd = async () => { throw new Error('nessuna sessione') }
  expect(await t.call('Grep', { pattern: 'x' })).toMatchObject({ result: { n: 1 } })
  expect(t.vault.calls).toEqual([])
  expect(t.stats().skipped).toBe(1)

  const u = setup()
  u.deps.now = async () => { throw new Error('orologio rotto') }
  await u.call('Grep', { pattern: 'x' })
  expect(u.vault.keys()).toEqual([]) // senza orologio non si può datare la voce
})

test('clearAll svuota solo il namespace della cache e riferisce il guasto', async () => {
  const t = setup()
  await t.call('Grep', { pattern: 'x' })
  t.vault.plant('chiave', 'altro namespace', 'altro')
  expect(await clearAll(t.deps)).toBe(true)
  expect(t.vault.keys()).toEqual([])
  expect(t.vault.row('chiave', 'altro')).toBeDefined()
  t.vault.faults.delete = new Error('ko')
  expect(await clearAll(t.deps)).toBe(false)
})
