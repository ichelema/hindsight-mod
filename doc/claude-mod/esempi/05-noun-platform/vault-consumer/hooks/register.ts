// Adattatore sottile tra Claude Code e il core puro. Qui, e solo qui, compare `$`: il validatore statico
// segue `$` dentro le funzioni top-level di questo file, quindi ogni uso di `$.vault.<metodo>` sta in una
// funzione che riceve `$` come parametro, e la logica (cosa mettere in cache, quando invalidare) sta in ./core.
//
// Il noun `$.vault` NON esiste se vault-provider non è caricato, e il validatore vieta di verificarlo con
// `typeof $.vault` o `$.vault?.x`. La degradazione è quindi una prova con try/catch (`probeProvider`),
// fatta una volta sola, e il risultato (`runtime.provider`) decide se le chiamate successive toccano il vault.
import type { EngineInterface, On, PluginOptions } from 'claude-code'

import { cachedToolCall, clearAll } from './core/cache'
import type { CacheDeps } from './core/cache'
import { createBreaker } from './core/breaker'
import type { Breaker } from './core/breaker'
import { classifyProbe, describeProvider, isReady } from './core/compat'
import type { ProviderState } from './core/compat'
import { ENTRY_FRAME_BYTES, NAMESPACE } from './core/constants'
import { optionsFromRaw } from './core/options'
import type { CacheOptions } from './core/options'
import { COMMAND_HELP, createCounter, parseCommand, renderStatus, reviveStats } from './core/stats'
import type { StatsCounter } from './core/stats'

/** Tutto ciò che questa mod tiene in memoria, creato una volta per caricamento del modulo. */
type Runtime = {
  options: CacheOptions
  counter: StatsCounter
  breaker: Breaker
  epoch: { value: number }
  provider: ProviderState
  /** Promessa dell'avvio in corso o concluso: più chiamate in parallelo lo condividono. */
  startup: Promise<void> | undefined
}

function createRuntime(options: CacheOptions): Runtime {
  return {
    options,
    counter: createCounter(),
    breaker: createBreaker(),
    epoch: { value: 0 },
    provider: { kind: 'unknown' },
    startup: undefined,
  }
}

// --- Chiamate a $.vault: sempre in funzioni top-level che ricevono `$`, con il nome per intero. -----------

/** Il provider c'è e parla il contratto giusto? Non lancia mai: l'esito è nello stato. */
async function probeProvider($: EngineInterface, runtime: Runtime): Promise<void> {
  try {
    const info = await $.vault.info()
    runtime.provider = classifyProbe({ info })
  } catch (error) {
    // `$.vault` assente = TypeError del motore; un rifiuto di una policy = Error normale. classifyProbe li distingue.
    runtime.provider = classifyProbe({ error })
  }
}

/** Dichiara il namespace della cache: una cache espelle i più vecchi invece di rifiutare le scritture. */
async function configureNamespace($: EngineInterface, runtime: Runtime): Promise<void> {
  try {
    const result = await $.vault.configure({
      namespace: NAMESPACE,
      maxEntries: 200,
      maxBytes: 262_144,
      maxValueBytes: runtime.options.maxResultBytes + ENTRY_FRAME_BYTES,
      defaultTtlSeconds: runtime.options.ttlSeconds,
      onFull: 'evict',
    })
    if (!result.isConfigured) {
      runtime.breaker.trip(`il provider non crea il namespace (${result.reason}): ${result.message}`)
    } else if (result.clamped.length > 0) {
      $.ui.log(`vault-consumer: il provider ha ridotto ${result.clamped.join(', ')}`, { to: 'debug' })
    }
  } catch (error) {
    runtime.breaker.trip(`configurazione del namespace rifiutata: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** Le porte del core su `$`: ogni chiusura passa `$.vault.<metodo>` per intero, nessun alias del noun. */
function cacheDeps($: EngineInterface, runtime: Runtime): CacheDeps {
  return {
    vault: {
      get: req => $.vault.get(req),
      set: req => $.vault.set(req),
      delete: req => $.vault.delete(req),
    },
    now: () => $.clock.now(),
    cwd: () => $.session.cwd(),
    options: runtime.options,
    counter: runtime.counter,
    breaker: runtime.breaker,
    epoch: runtime.epoch,
    debug: text => $.ui.log(`vault-consumer: ${text}`, { to: 'debug' }),
  }
}

// --- Stato e avvio --------------------------------------------------------------------------------------

/** Pubblica i contatori in `$.state` (leggibili da qualunque mod); un guasto qui non deve toccare lo strumento. */
async function publishStats($: EngineInterface, runtime: Runtime): Promise<void> {
  if (!runtime.counter.takeDirty()) return
  try {
    await $.state.set({ plugin: 'vault-consumer', key: 'stats' }, runtime.counter.snapshot())
  } catch (error) {
    $.ui.log(`vault-consumer: stato non pubblicato (${error instanceof Error ? error.message : String(error)})`, { to: 'debug' })
  }
}

/** Dopo un hot reload i contatori ripartirebbero da zero: si riprendono dall'ultimo valore pubblicato. */
async function seedStats($: EngineInterface, runtime: Runtime): Promise<void> {
  try {
    const held = await $.state.get({ plugin: 'vault-consumer', key: 'stats' })
    runtime.counter = createCounter(reviveStats(held.value))
  } catch {
    // Senza stato precedente si parte da zero.
  }
}

/** Avvio: contatori, provider, namespace. Idempotente e condiviso; non lancia mai. */
async function runStartup($: EngineInterface, runtime: Runtime): Promise<void> {
  await seedStats($, runtime)
  await probeProvider($, runtime)
  if (isReady(runtime.provider)) await configureNamespace($, runtime)
  else $.ui.log(`vault-consumer: ${describeProvider(runtime.provider)}`)
  await publishStats($, runtime)
}

function ensureStarted($: EngineInterface, runtime: Runtime): Promise<void> {
  runtime.startup ??= runStartup($, runtime).catch(() => undefined)
  return runtime.startup
}

/** Vero se questa chiamata può usare il vault. Con `mode: off` non si tocca nemmeno `$.vault.info`. */
async function isCacheAvailable($: EngineInterface, runtime: Runtime): Promise<boolean> {
  if (runtime.options.mode === 'off') return false
  await ensureStarted($, runtime)
  return isReady(runtime.provider) && !runtime.breaker.isOpen()
}

function statusView(runtime: Runtime) {
  return {
    options: runtime.options,
    provider: runtime.provider,
    breaker: runtime.breaker.view(),
    stats: runtime.counter.snapshot(),
  }
}

// --- Comando --------------------------------------------------------------------------------------------

async function runToolCacheCommand($: EngineInterface, runtime: Runtime, args: string): Promise<{ text: string }> {
  const command = parseCommand(args)
  if (command.kind === 'error') return { text: `/toolcache: ${command.message}\n${COMMAND_HELP}` }

  // Con `mode: off` la mod non tocca il vault nemmeno per rispondere a un comando.
  if (runtime.options.mode === 'off') return { text: renderStatus(statusView(runtime)) }
  await ensureStarted($, runtime)
  if (command.kind === 'status') return { text: renderStatus(statusView(runtime)) }

  // Il provider può essere comparso o sparito dall'avvio: un reset rifà la prova.
  if (command.kind === 'reset') await probeProvider($, runtime)
  if (!isReady(runtime.provider)) {
    return { text: `/toolcache: nulla da fare, ${describeProvider(runtime.provider)}` }
  }

  // Si svuota PRIMA di riaprire l'interruttore: una cache spenta perché inaffidabile non riparte con voci vecchie.
  if (!(await clearAll(cacheDeps($, runtime)))) {
    return { text: `/toolcache: lo svuotamento è fallito, la cache resta com'è.\n${renderStatus(statusView(runtime))}` }
  }
  if (command.kind === 'reset') {
    runtime.breaker.reset()
    runtime.counter.reset()
    await configureNamespace($, runtime)
  }
  await publishStats($, runtime)
  const done = command.kind === 'reset' ? 'cache e contatori azzerati.' : 'cache svuotata.'
  return { text: `${done}\n${renderStatus(statusView(runtime))}` }
}

export function register(on: On, options: PluginOptions) {
  const runtime = createRuntime(optionsFromRaw(options))

  // La cache. Una chiamata arriva qui prima del core (permessi, dialogo, strumento): una hit risponde al posto
  // dell'intera catena sottostante, una miss la lascia correre e poi salva.
  // Un guasto della cache non deve mai fermare uno strumento: un hook che fallisce è saltato, e il `.catch` lo dice
  // in modo esplicito. Se `next` era già stato chiamato, `next(e)` nel `.catch` restituisce l'esito già ottenuto
  // senza rieseguire lo strumento (è "replay-safe").
  on('tool.call', async ($, e, next) => {
    if (!(await isCacheAvailable($, runtime))) return next(e)
    const outcome = await cachedToolCall(cacheDeps($, runtime), { tool: e.tool, input: e }, () => next(e))
    await publishStats($, runtime)
    return outcome
  }).catch(($, e, next) => next(e))

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'toolcache',
      description: 'Stato della cache dei risultati: /toolcache status|clear|reset',
      argumentHint: 'status|clear|reset',
    })
    // Con `mode: off` la mod non tocca `$.vault` nemmeno all'avvio.
    if (runtime.options.mode !== 'off') await ensureStarted($, runtime)
    return next(e)
  })

  on('command.run', { command: 'toolcache' }, ($, e) => runToolCacheCommand($, runtime, e.args))
}
