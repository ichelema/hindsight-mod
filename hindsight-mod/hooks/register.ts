import type { EngineInterface, PluginOptions, Register } from 'claude-code'
import { bankEvent, resolveBanks } from '../src/core/banks'
import { configEvent, type ProjectFile, projectFileReader, resolveConfig } from '../src/core/config'
import { createDebugLog, type DebugLog, type DebugLogConfig } from '../src/core/debug-log'
import type { ClockPort, FsPort, HttpPort, SessionPort } from '../src/ports/ports'

// Unico modulo che conosce $ (spec/fondamenta/spec.md §1). In M2, con le funzioni off, i gestori scrivono
// solo il log di debug e chiamano sempre next(e) senza cambiare l'evento, anche quando il log fallisce.
// Il caricatore accetta $ solo come argomento di funzioni dichiarate qui al livello alto.

let options: PluginOptions = {}
let readProjectFile = projectFileReader()
// logCfg.enabled cambia con il file del progetto: createDebugLog lo legge a ogni evento.
let current: { id: string; log: DebugLog; logCfg: DebugLogConfig } | undefined

// Adapter delle porte su $.
function ports($: EngineInterface): { fs: FsPort; clock: ClockPort; http: HttpPort; session: SessionPort } {
  return {
    fs: {
      read: path => $.fs.read(path),
      write: (path, text) => $.fs.write(path, text),
      stat: path => $.fs.stat(path),
      exists: path => $.fs.exists(path),
    },
    clock: {
      now: () => $.clock.now(),
      sleep: ms => $.clock.sleep(ms),
      after: (ms, fn) => $.clock.after(ms, fn),
      every: (ms, fn) => $.clock.every(ms, fn),
    },
    http: {
      fetch: (url, init) => $.http.fetch(url, init),
    },
    session: {
      root: () => $.session.root(),
      repo: () => $.session.repo(),
    },
  }
}

// ponytail: dopo un reload la data del file è quella del reload, non dell'inizio; lo stato in $.store arriva con ICH-240.
async function start($: EngineInterface, id: string) {
  await current?.log.flush()
  const { fs, clock, session } = ports($)
  // Con force il lettore restituisce sempre un file.
  const file = (await readProjectFile(fs, session, true)) as ProjectFile
  const r = resolveConfig(options, file.values)
  // debug_log_dir è bloccata per il progetto: la cartella viene da /config e non cambia fino al prossimo reload.
  const logCfg = { enabled: r.config.debug_log_enabled, dir: r.config.debug_log_dir.trim() || `${$.plugin.root}/logs` }
  const log = createDebugLog(fs, clock, logCfg, id, await $.clock.now())
  current = { id, log, logCfg }
  await log.event('session_start', { session_id: id })
  await log.event('config', configEvent(r, file))
  await log.event('bank', bankEvent(await resolveBanks(r.config, session)))
}

// Dopo /clear non arriva session.start: un id nuovo al primo prompt.submit o turn.complete fa lo stesso lavoro.
// Con lo stesso id la mod rilegge il file del progetto e ririsolve i bank solo se il file o la radice sono cambiati (anche dopo /cd).
async function ensure($: EngineInterface, always: boolean) {
  const id = await $.session.id()
  if (always || id !== current?.id) return start($, id)
  const { fs, session } = ports($)
  const file = await readProjectFile(fs, session, false)
  if (!file) return
  const r = resolveConfig(options, file.values)
  // Il file che accende o spegne il log lascia comunque nel log l'evento config che lo dice.
  current.logCfg.enabled ||= r.config.debug_log_enabled
  await current.log.event('config', configEvent(r, file))
  current.logCfg.enabled = r.config.debug_log_enabled
  await current.log.event('bank', bankEvent(await resolveBanks(r.config, session)))
}

// Dopo session.end la sessione non è più la corrente: un secondo session.end (/clear e poi /exit) non scrive nel suo file.
async function end() {
  const cur = current
  current = undefined
  if (!cur) return
  await cur.log.event('session_end', { session_id: cur.id })
  await cur.log.flush()
}

// I gestori lavorano uno alla volta, e un errore non ferma i successivi: due eventi insieme non avviano due volte
// la sessione e una config letta prima non si applica dopo una letta più tardi.
// ponytail: una chiamata $ che non risponde mai blocca anche gli eventi successivi.
let queue: Promise<unknown> = Promise.resolve()
const serial = (work: () => Promise<unknown>) => (queue = queue.then(work).catch(() => undefined))

// Un cambio in /config ricarica la mod: register riparte con le options nuove e rilegge il file del progetto.
export const register: Register = (on, opts) => {
  options = opts
  readProjectFile = projectFileReader()
  current = undefined
  queue = Promise.resolve()

  on('session.start', async ($, e, next) => {
    await serial(() => ensure($, true))
    return next(e)
  })
  on('prompt.submit', async ($, e, next) => {
    await serial(() => ensure($, false))
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    await serial(() => ensure($, false))
    return next(e)
  })
  on('session.end', async (_$, e, next) => {
    await serial(end)
    return next(e)
  })
}
