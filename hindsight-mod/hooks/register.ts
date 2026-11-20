import type { EngineInterface, PluginOptions, PromptSubmitInput, Register } from 'claude-code'
import { bankEvent, resolveBanks } from '../src/core/banks'
import { type Config, configEvent, type ProjectFile, projectFileReader, resolveConfig } from '../src/core/config'
import { createDebugLog, type DebugLog, type DebugLogConfig } from '../src/core/debug-log'
import { failcheck } from '../src/core/failcheck'
import { injectsOn, knowledgePage } from '../src/core/knowledge-page'
import { clearSession, openSession, type SessionState, type StoreFailure } from '../src/core/session-state'
import type { ClockPort, FsPort, HttpPort, SessionPort, StorePort } from '../src/ports/ports'

// Unico modulo che conosce $ (spec/fondamenta/spec.md §1). In M2, con le funzioni off, i gestori scrivono solo il log
// di debug e lo stato di sessione, e chiamano sempre next(e) senza cambiare l'evento, anche quando log o store falliscono.
// Il caricatore accetta $ solo come argomento di funzioni dichiarate qui al livello alto.

let options: PluginOptions = {}
let readProjectFile = projectFileReader()
// logCfg.enabled cambia con il file del progetto: createDebugLog lo legge a ogni evento.
// config: l'ultima config effettiva, per risolvere i bank senza rileggere il file; banks: l'ultima risoluzione scritta
// nel log, per scriverne una nuova solo quando cambia. I bank si risolvono comunque a ogni evento: niente cache.
// state: lo stato in $.store; null senza interfaccia (niente store), undefined se le superfici non si sono ancora lette.
type Current = { id: string; log: DebugLog; logCfg: DebugLogConfig; config: Config; banks: string; state: SessionState | null | undefined }
let current: Current | undefined

// Adapter delle porte su $.
function ports($: EngineInterface): { fs: FsPort; clock: ClockPort; http: HttpPort; session: SessionPort; store: StorePort } {
  return {
    store: {
      get: key => $.store.get(key),
      set: (key, value) => $.store.set(key, value),
      delete: key => $.store.delete(key),
      keys: () => $.store.keys(),
    },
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

// Un solo $.session.repo() per evento: il file del progetto e i bank vedono lo stesso esito, anche lo stesso rifiuto.
function oneRepo(session: SessionPort): SessionPort {
  const repo = Promise.resolve().then(() => session.repo())
  repo.catch(() => undefined)
  return { ...session, repo: () => repo }
}

// Evento bank dopo ogni evento config, a ogni rifiuto di repo() (il core vale solo per quell'evento, §7) e quando
// il risultato cambia a radice invariata (git init, git remote add, ritorno di repo() dopo un rifiuto).
async function logBanks(cur: Current, session: SessionPort, always: boolean) {
  const banks = await resolveBanks(cur.config, session)
  const key = JSON.stringify(banks)
  if (!always && banks.repo !== 'error' && key === cur.banks) return
  cur.banks = key
  await cur.log.event('bank', bankEvent(banks))
}

async function logStore(cur: Current, errors: StoreFailure[] = []) {
  for (const error of errors) await cur.log.event('store_error', error)
}

// Stato di sessione (spec/fondamenta/spec.md §9): solo con un'interfaccia; in claude -p le superfici sono vuote (ADR 0006).
// Chi chiama esclude i turni dei subagenti. null: nessuna interfaccia; undefined: superfici non lette, si riprova all'evento dopo.
async function openState($: EngineInterface, id: string, now: number) {
  try {
    if ((await $.session.surfaces()).length === 0) return null
  } catch {
    return undefined
  }
  let root: string | null = null
  try {
    root = await $.session.root()
  } catch {
    // la scheda si scrive lo stesso, senza radice
  }
  return openSession(ports($).store, id, { startedAt: now, seenAt: now, root })
}

// main: l'evento viene dal loop principale, non da un subagente.
async function start($: EngineInterface, id: string, session: SessionPort, main: boolean) {
  await current?.log.flush()
  const { fs, clock } = ports($)
  // Con force il lettore restituisce sempre un file.
  const file = (await readProjectFile(fs, session, true)) as ProjectFile
  const r = resolveConfig(options, file.values)
  // debug_log_dir è bloccata per il progetto: la cartella viene da /config e non cambia fino al prossimo reload.
  const logCfg = { enabled: r.config.debug_log_enabled, dir: r.config.debug_log_dir.trim() || `${$.plugin.root}/logs` }
  const now = await $.clock.now()
  const opened = main ? await openState($, id, now) : undefined
  // Una sessione già nello store (reload della mod) resta com'è: il log continua il file del suo inizio, senza session_start.
  const log = createDebugLog(fs, clock, logCfg, id, opened?.known ? opened.startedAt : now)
  const cur: Current = { id, log, logCfg, config: r.config, banks: '', state: opened === null ? null : opened?.state }
  current = cur
  if (!opened?.known) await log.event('session_start', { session_id: id })
  await logStore(cur, opened?.errors)
  await log.event('config', configEvent(r, file))
  await logBanks(cur, session, true)
}

// Dopo /clear non arriva session.start: un id nuovo al primo prompt.submit o turn.complete fa lo stesso lavoro.
// Con lo stesso id la mod rilegge il file del progetto solo se il file o la radice sono cambiati (anche dopo /cd).
// Vale anche per session.start: classic.SessionStart arriva prima (provato dal vivo con 2.1.328, ICH-242) e ha
// già aperto la sessione; una seconda apertura darebbe due log sullo stesso file.
// eventSession: la porta dell'evento, quando anche il gestore la usa (un solo repo() per evento).
// main a false (turno di un subagente) non crea lo stato: lo crea il primo evento del loop principale.
async function ensure($: EngineInterface, eventSession?: SessionPort, main = true) {
  const id = await $.session.id()
  const { fs, session: port } = ports($)
  const session = eventSession ?? oneRepo(port)
  if (id !== current?.id) return start($, id, session, main)
  const cur = current
  if (main && cur.state === undefined) {
    const opened = await openState($, id, await $.clock.now())
    cur.state = opened === null ? null : opened?.state
    await logStore(cur, opened?.errors)
  }
  const file = await readProjectFile(fs, session, false)
  if (file) {
    const r = resolveConfig(options, file.values)
    // Il file che accende o spegne il log lascia comunque nel log l'evento config che lo dice.
    cur.logCfg.enabled ||= r.config.debug_log_enabled
    await cur.log.event('config', configEvent(r, file))
    cur.logCfg.enabled = r.config.debug_log_enabled
    cur.config = r.config
  }
  await logBanks(cur, session, file !== undefined)
}

// Dopo session.end la sessione non è più la corrente: un secondo session.end (/clear e poi /exit) non scrive nel suo file.
// Le chiavi della sessione si cancellano prima di session_end, così i loro errori stanno nel log prima dell'ultima riga.
// Senza sessione corrente (reload e subito /exit) la mod cancella lo stesso le chiavi dell'id dell'evento.
async function end($: EngineInterface, sessionId: string) {
  const cur = current
  current = undefined
  const errors = !cur ? await clearSession(ports($).store, sessionId) : cur.id === sessionId && cur.state ? await cur.state.close() : []
  if (!cur) return
  await logStore(cur, errors)
  await cur.log.event('session_end', { session_id: cur.id })
  await cur.log.flush()
}

// Knowledge page (spec/knowledge-page-failcheck/spec.md §3): in coda va solo la config, così l'attesa del server,
// fino a 20 s, non ferma gli eventi dopo. Restituisce il blocco da aggiungere, o null; non lancia mai.
async function knowledge($: EngineInterface, source: string, remainingMs: () => number): Promise<string | null> {
  try {
    const { http, clock, session: port } = ports($)
    const session = oneRepo(port)
    // La sessione aperta da questo evento, letta in coda: se ensure rifiuta resta undefined, mai quella di prima.
    const cur = await serial(async () => (await ensure($, session), current))
    if (!cur) return null
    const kp = await knowledgePage({ http, clock, session }, cur.config, source, remainingMs)
    if (!kp) return null
    // Una sessione chiusa durante l'attesa non riceve righe dopo session_end: controllo e scrittura stanno in coda,
    // dove gira anche end(), perché log.event legge l'orologio prima di mettere la riga nel buffer.
    await serial(async () => {
      if (current === cur) await cur.log.event('knowledge_page', kp.event)
    })
    return kp.text
  } catch {
    return null
  }
}

// Failcheck (spec/knowledge-page-failcheck/spec.md §6, ADR 0016): solo i prompt scritti dalla persona, solo dove c'è la
// fascia (terminale o desktop; in claude -p le superfici sono vuote, i subagenti non hanno prompt.submit della persona).
// Il gestore non lo aspetta. Al massimo un controllo in volo per sessione. Non lancia mai.
const checking = new Set<string>()
async function failcheckOn($: EngineInterface, e: PromptSubmitInput, cur: Current, session: SessionPort) {
  // La config di questo prompt, letta prima delle attese: un evento dopo può sostituire cur.config (altro progetto,
  // file cambiato) mentre il controllo usa ancora i bank di questo prompt.
  const config = cur.config
  if (config.failcheck_mode === 'off' || e.origin?.kind !== 'composer' || e.isMeta || checking.has(cur.id)) return
  checking.add(cur.id)
  try {
    const surfaces = await $.session.surfaces()
    if (!surfaces.some(s => s === 'terminal' || s === 'desktop')) return
    const { http, clock } = ports($)
    const r = await failcheck({ http, clock, session }, config)
    if (!r) return
    // Come la knowledge page: niente righe dopo session_end, controllo e scrittura in coda.
    await serial(async () => {
      if (current === cur) await cur.log.event('failcheck', r.event)
    })
  } catch {
    // il failcheck non rompe mai un prompt
  } finally {
    checking.delete(cur.id)
  }
}

// I gestori lavorano uno alla volta, e un errore non ferma i successivi: due eventi insieme non avviano due volte
// la sessione e una config letta prima non si applica dopo una letta più tardi.
// ponytail: una chiamata $ che non risponde mai blocca anche gli eventi successivi.
let queue: Promise<unknown> = Promise.resolve()
const serial = <T>(work: () => Promise<T>): Promise<T | undefined> => {
  const done = queue.then(work).catch(() => undefined)
  queue = done
  return done
}

// Un cambio in /config ricarica la mod: register riparte con le options nuove e rilegge il file del progetto.
export const register: Register = (on, opts) => {
  options = opts
  readProjectFile = projectFileReader()
  current = undefined
  queue = Promise.resolve()

  on('session.start', async ($, e, next) => {
    await serial(() => ensure($))
    return next(e)
  })
  on('prompt.submit', async ($, e, next) => {
    const session = oneRepo(ports($).session)
    // La sessione aperta da questo evento, letta in coda: se ensure rifiuta resta undefined, mai quella di prima.
    const cur = await serial(async () => (await ensure($, session), current))
    if (cur) void failcheckOn($, e, cur, session)
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    await serial(() => ensure($, undefined, e.agentId === undefined))
    return next(e)
  })
  // next(e) parte subito: gli hook sotto (ensure-up, che sul PC apre il tunnel) girano mentre la mod aspetta il server.
  // Con off in /config niente lavoro: il file del progetto può solo abbassare il flag.
  on('classic.SessionStart', async ($, e, next) => {
    if (resolveConfig(options, undefined).config.knowledge_page_mode === 'off' || !injectsOn(e.source)) return next(e)
    const below = next(e)
    below.catch(() => undefined)
    const text = await knowledge($, e.source, () => next.budget.remainingMs)
    const result = await below
    return text === null ? result : { ...result, additionalContext: [...(result.additionalContext ?? []), text] }
  })
  on('session.end', async ($, e, next) => {
    await serial(() => end($, e.sessionId))
    return next(e)
  })
}
