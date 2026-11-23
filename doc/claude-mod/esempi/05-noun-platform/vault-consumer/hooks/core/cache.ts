// Il cuore della mod: cosa fare di una chiamata di strumento. Nessun `$` qui: il vault, l'orologio e
// la directory di lavoro arrivano come porte (funzioni), così tutto si prova senza motore e senza provider.
//
// Regole che reggono il file:
//  1. La cache non deve mai cambiare l'esito di uno strumento, solo evitarne l'esecuzione. Ogni errore del
//     vault è un caso "come se la cache non ci fosse": si esegue lo strumento e si va avanti.
//  2. Si memorizza solo ciò che il CORE dichiara di sola lettura (`isReadOnly`), mai ciò che un hook afferma.
//  3. Nel dubbio si invalida: una cache svuotata si ripopola, una stantia fa leggere al modello cose false.
import type { EngineInterface, ToolCallResult } from 'claude-code'

import type { Breaker } from './breaker'
import { NAMESPACE } from './constants'
import { ageSeconds, annotation, buildEntry, fitsBudget, parseEntry } from './entry'
import type { CacheEntry } from './entry'
import { describeError } from './compat'
import { fingerprint, sameValue } from './fingerprint'
import type { Fingerprint } from './fingerprint'
import type { CacheOptions } from './options'
import type { StatsCounter } from './stats'
import { invalidationScopes, matchesTool } from './tools'
import type { CacheScope } from './tools'

type Vault = EngineInterface['vault']

/** Le tre operazioni del noun che la cache usa: tipi derivati dal contratto del provider. */
export type VaultPort = {
  get: Vault['get']
  set: Vault['set']
  delete: Vault['delete']
}

export type CacheDeps = {
  vault: VaultPort
  now: () => Promise<number>
  cwd: () => Promise<string>
  options: CacheOptions
  counter: StatsCounter
  breaker: Breaker
  /**
   * Contatore delle invalidazioni, condiviso da tutte le chiamate in corso. Una ricerca lenta che finisce
   * dopo una scrittura ha letto uno stato che non esiste più: se il contatore è cambiato, non si salva.
   */
  epoch: { value: number }
  debug: (text: string) => void
}

/** La chiamata vista dalla cache: lo strumento e il suo input (senza la busta del motore). */
export type ToolCallRequest = { tool: string; input: Readonly<Record<string, unknown>> }

/** Esegue il vault guardando gli errori: un guasto non deve diventare un guasto dello strumento. */
async function guarded<T>(deps: CacheDeps, what: string, operation: () => Promise<T>): Promise<T | undefined> {
  try {
    const value = await operation()
    deps.breaker.recordSuccess(what)
    return value
  } catch (error) {
    const message = describeError(error)
    deps.counter.bump('errors')
    deps.debug(`${what} fallita: ${message}`)
    deps.breaker.recordFailure(what, message)
    return undefined
  }
}

/** L'orologio e la cwd non sono del vault: se mancano si salta la cache, non si indovina. */
async function readClock(deps: CacheDeps): Promise<number | undefined> {
  try {
    return await deps.now()
  } catch {
    return undefined
  }
}

async function readCwd(deps: CacheDeps): Promise<string | undefined> {
  try {
    return await deps.cwd()
  } catch {
    return undefined
  }
}

/** Cancella i risultati di uno o più gruppi dopo che qualcosa potrebbe averli resi falsi. */
export async function invalidate(deps: CacheDeps, scopes: readonly CacheScope[]): Promise<void> {
  // PRIMA di qualunque attesa: le ricerche in volo vedono subito che il mondo è cambiato.
  deps.epoch.value += 1
  deps.counter.bump('invalidations')
  if (deps.breaker.isOpen()) return
  for (const scope of scopes) {
    const done = await guarded(deps, `invalidazione ${scope}`, () =>
      deps.vault.delete({ namespace: NAMESPACE, prefix: `${scope}/` }),
    )
    if (done === undefined) {
      // Non sappiamo più cosa c'è in cache: smettere di servirla è l'unica scelta corretta.
      deps.breaker.trip('invalidazione fallita, la cache potrebbe contenere risultati superati')
      return
    }
  }
}

/** Svuota tutto il namespace (comando `/toolcache clear`). `true` se riuscito. */
export async function clearAll(deps: CacheDeps): Promise<boolean> {
  deps.epoch.value += 1
  const done = await guarded(deps, 'svuotamento', () => deps.vault.delete({ namespace: NAMESPACE, prefix: '' }))
  return done !== undefined
}

type Outcome = ToolCallResult

/** Ha senso salvare questo esito? Solo se lo strumento è andato bene e il core lo dichiara di sola lettura. */
function isStorable(outcome: Outcome, options: CacheOptions): boolean {
  if (outcome.deny !== undefined || outcome.isError === true) return false
  if (outcome.isReadOnly !== true) return false
  return fitsBudget(outcome.result, options.maxResultBytes)
}

async function store(
  deps: CacheDeps,
  print: Fingerprint,
  request: ToolCallRequest,
  outcome: Outcome,
  expectedVersion: number,
): Promise<void> {
  const storedAt = await readClock(deps)
  if (storedAt === undefined) return
  const entry = buildEntry(request.tool, print.canonical, outcome.result, storedAt)
  // `ifVersion` = la versione che abbiamo visto: 0 = "solo se ancora assente". Se un'altra chiamata
  // identica ha scritto nel frattempo, il vault risponde `conflict` e non la sovrascriviamo.
  const written = await guarded(deps, 'scrittura', () =>
    deps.vault.set({
      namespace: NAMESPACE,
      key: print.key,
      value: entry,
      ttlSeconds: deps.options.ttlSeconds,
      ifVersion: expectedVersion,
    }),
  )
  if (written === undefined) return
  if (written.isSet) {
    deps.counter.bump('stores')
    return
  }
  deps.counter.bump('skipped')
  deps.debug(`non salvato (${written.reason}): ${written.message}`)
  // Questi due non passano da soli: smettere di insistere.
  if (written.reason === 'namespace-limit' || written.reason === 'unsupported-schema') {
    deps.breaker.trip(`il provider rifiuta le scritture (${written.reason})`)
  }
}

/** Una scrittura o una shell non in cache: eseguirla, poi invalidare ciò che può aver cambiato. */
async function runAndInvalidate(deps: CacheDeps, request: ToolCallRequest, run: () => Promise<Outcome>): Promise<Outcome> {
  const outcome = await run()
  const scopes = invalidationScopes(request.tool, outcome)
  if (scopes.length > 0) await invalidate(deps, scopes)
  return outcome
}

function hitAnswer(entry: CacheEntry, now: number | undefined, options: CacheOptions): Outcome {
  const note = options.isAnnotated && now !== undefined ? [annotation(entry, ageSeconds(entry, now))] : undefined
  // `result` nudo, senza `text` né `isReadOnly`: sono del core. Il core mappa il risultato per il modello
  // con il mapper dello strumento e lo rivalida con il suo schema.
  return note === undefined ? { result: entry.result } : { result: entry.result, context: note }
}

/**
 * Il passo della catena `tool.call`: decide se servire dalla cache, eseguire e salvare, o solo eseguire.
 * `run` esegue il resto della catena (`next(e)`); è chiamato al massimo una volta.
 */
export async function cachedToolCall(
  deps: CacheDeps,
  request: ToolCallRequest,
  run: () => Promise<Outcome>,
): Promise<Outcome> {
  const { options, counter, breaker } = deps
  if (options.mode === 'off') return run()
  if (!matchesTool(options.tools, request.tool)) return runAndInvalidate(deps, request, run)
  if (breaker.isOpen()) return run()

  const cwd = await readCwd(deps)
  const print = cwd === undefined ? undefined : fingerprint(request.tool, request.input, cwd)
  if (print === undefined) {
    counter.bump('skipped')
    return run()
  }

  const epochBefore = deps.epoch.value
  const found = await guarded(deps, 'lettura', () => deps.vault.get({ namespace: NAMESPACE, key: print.key }))
  if (found === undefined) return run()

  const entry = found.isFound ? parseEntry(found.value, print.canonical) : undefined
  // Una voce con un'altra forma (o collisione di hash) conta come assente ma la sua versione resta occupata.
  const seenVersion = found.isFound ? found.version : 0
  const isStillValid = deps.epoch.value === epochBefore

  if (entry !== undefined && isStillValid && options.mode === 'cache') {
    counter.bump('hits')
    return hitAnswer(entry, await readClock(deps), options)
  }

  const outcome = await run()

  // Uno strumento in elenco può non essere una lettura (una Bash che scrive, un tool MCP che modifica): il core lo
  // dichiara con l'assenza di `isReadOnly`. Dopo una scrittura la cache può essere falsa, come per un Edit.
  const scopes = invalidationScopes(request.tool, outcome)
  if (scopes.length > 0) {
    await invalidate(deps, scopes)
    counter.bump('skipped')
    return outcome
  }

  // Uno strumento fallito o rifiutato non dice nulla sulla cache: né miss, né confronto.
  if (outcome.deny !== undefined || outcome.isError === true) {
    counter.bump('skipped')
    return outcome
  }

  if (entry !== undefined && isStillValid) {
    // Modalità observe: non si risponde, ma si misura cosa sarebbe successo.
    counter.bump('wouldHit')
    if (sameValue(entry.result, outcome.result)) return outcome
    counter.bump('stale')
  } else {
    counter.bump('misses')
  }

  if (!isStorable(outcome, options) || deps.epoch.value !== epochBefore) {
    counter.bump('skipped')
    return outcome
  }
  await store(deps, print, request, outcome, seenVersion)
  return outcome
}
