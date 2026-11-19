import type { EngineInterface, Register } from 'claude-code'
import { createDebugLog, type DebugLog } from '../src/core/debug-log'
import type { ClockPort, FsPort, HttpPort } from '../src/ports/ports'

// Unico modulo che conosce $ (spec/fondamenta/spec.md §1). In M2, con le funzioni off, i gestori scrivono
// solo il log di debug e chiamano sempre next(e) senza cambiare l'evento, anche quando il log fallisce.
// Il caricatore accetta $ solo come argomento di funzioni dichiarate qui al livello alto.

// ponytail: legge solo i due campi del log da /config; precedenza e file del progetto arrivano con ICH-237.
let logConfig = { enabled: true, dir: '' }
let current: { id: string; log: DebugLog } | undefined

// Adapter delle porte su $.
function ports($: EngineInterface): { fs: FsPort; clock: ClockPort; http: HttpPort } {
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
  }
}

// ponytail: dopo un reload la data del file è quella del reload, non dell'inizio; lo stato in $.store arriva con ICH-240.
async function start($: EngineInterface, id: string) {
  await current?.log.flush()
  const { fs, clock } = ports($)
  const dir = logConfig.dir || `${$.plugin.root}/logs`
  const log = createDebugLog(fs, clock, { enabled: logConfig.enabled, dir }, id, await $.clock.now())
  current = { id, log }
  await log.event('session_start', { session_id: id })
}

// Dopo /clear non arriva session.start: un id nuovo al primo prompt.submit o turn.complete fa lo stesso lavoro.
async function ensure($: EngineInterface, always: boolean) {
  const id = await $.session.id()
  if (always || id !== current?.id) await start($, id)
}

// Dopo session.end la sessione non è più la corrente: un secondo session.end (/clear e poi /exit) non scrive nel suo file.
async function end() {
  const cur = current
  current = undefined
  if (!cur) return
  await cur.log.event('session_end', { session_id: cur.id })
  await cur.log.flush()
}

const quiet = (work: Promise<unknown>) => work.catch(() => undefined)

export const register: Register = (on, options) => {
  logConfig = {
    enabled: options.debug_log_enabled !== false,
    dir: typeof options.debug_log_dir === 'string' ? options.debug_log_dir.trim() : '',
  }
  current = undefined

  on('session.start', async ($, e, next) => {
    await quiet(ensure($, true))
    return next(e)
  })
  on('prompt.submit', async ($, e, next) => {
    await quiet(ensure($, false))
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    await quiet(ensure($, false))
    return next(e)
  })
  on('session.end', async (_$, e, next) => {
    await quiet(end())
    return next(e)
  })
}
