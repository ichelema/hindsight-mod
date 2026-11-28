import type { EngineInterface, PluginOptions, PromptSubmitInput, Register } from 'claude-code'
import { bankEvent, resolveBanks } from '../src/core/banks'
import { type Config, configEvent, type ProjectFile, projectFileReader, resolveConfig } from '../src/core/config'
import { createDebugLog, type DebugLog, type DebugLogConfig } from '../src/core/debug-log'
import { bandRows, failcheck, OPEN, openBand, openKey } from '../src/core/failcheck'
import { injectsOn, knowledgePage } from '../src/core/knowledge-page'
import { recall } from '../src/core/recall'
import { beatNow, bornState, clearSession, heartbeat, isDate, lostReporter, openWithoutCard, type SessionState, type StoreFailure, startedAtOf, type Swept, sweeper, type Until } from '../src/core/session-state'
import type { ClockPort, FsPort, HttpPort, SessionPort, StorePort, Timer } from '../src/ports/ports'

// Unico modulo che conosce $ (spec/fondamenta/spec.md §1). In M2, con le funzioni off, i gestori scrivono solo il log
// di debug e lo stato di sessione, e chiamano sempre next(e) senza cambiare l'evento, anche quando log o store falliscono.
// Il caricatore accetta $ solo come argomento di funzioni dichiarate qui al livello alto.

let options: PluginOptions = {}
let readProjectFile = projectFileReader()
// logCfg.enabled cambia con il file del progetto: createDebugLog lo legge a ogni evento.
// config: l'ultima config effettiva, per risolvere i bank senza rileggere il file; banks: l'ultima risoluzione scritta
// nel log, per scriverne una nuova solo quando cambia. I bank si risolvono comunque a ogni evento: niente cache.
// state: lo stato in $.store, assente finché un evento del loop principale non trova un'interfaccia e una scheda leggibile.
// stored: lo store può avere chiavi della sessione (stato aperto, scheda trovata o non letta): session.end le cancella.
// startedAt: l'inizio della sessione su cui sta il file del log. beat: il battito, che c'è solo insieme a state.
type Current = { id: string; log: DebugLog; logCfg: DebugLogConfig; config: Config; banks: string; state?: SessionState; stored: boolean; startedAt: number; beat?: Timer }
let current: Current | undefined
// L'ultimo id chiuso da session.end: un turno che finisce dopo (Ctrl+C con un turno in corso) non lo riapre.
let ended: string | undefined
// Sessioni lasciate prima del loro session.end (/clear o reload, ICH-579): il loro stato non scrive più, e
// session.end aspetta le scritture già in volo (un battito) prima di cancellare le chiavi. La voce resta solo finché
// quelle scritture sono in volo, o fino al session.end dell'id.
const sealed = new Map<string, Promise<void>>()
// L'attesa di session.end, dentro il suo budget di 1,5 s: una scrittura che non risponde non ferma la coda degli eventi
// della sessione nuova. Una scheda scritta dopo la toglie la ricerca delle sessioni morte.
const SEALED_WAIT_MS = 1000
function retire(cur: Current | undefined) {
  if (!cur?.state) return
  const done = cur.state.seal()
  sealed.set(cur.id, done)
  void done.then(() => sealed.get(cur.id) === done && sealed.delete(cur.id))
}
// Ricerca delle sessioni morte, al massimo una al minuto per processo (§9).
let sweepDead = sweeper()
// Avvisi aperti del failcheck nella fascia (s:<id>:fc:open): un reload li rilegge dallo store.
let band = openBand()

// Aggancio della UI per l'avviso delle domande perse (spec/ui/spec.md §11): lo collega ICH-264, fino ad allora il
// conteggio si ferma qui.
function recordLostQuestions(_sessionId: string, _n: number) {}
const reportLost = lostReporter(recordLostQuestions)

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
      surfaces: () => $.session.surfaces(),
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

// Esito di una pulizia nel log: gli errori, e store_sweep solo se la pulizia ha trovato almeno una sessione morta o
// orfana (una ricerca al minuto senza niente non scrive righe).
async function logSwept(cur: Current, swept: Swept) {
  await logStore(cur, swept.errors)
  if (swept.sessions > 0 || swept.keys > 0) await cur.log.event('store_sweep', { sessions: swept.sessions, keys: swept.keys })
}

// Pulizia della scheda di un processo morto con lo stesso id (claude --resume dopo un crash), fatta alla nascita.
async function bornSwept(cur: Current, swept: Swept | undefined) {
  if (!swept) return
  reportLost(swept)
  await logSwept(cur, swept)
}

// Battito della sessione con lo stato. known: scheda trovata nello store (reload): il primo battito parte subito,
// perché con $.clock.every fermo dal reload seenAt è vecchio. Un errore va nel log in coda, solo se la sessione è
// ancora aperta: beating gira già in coda, quindi report non si aspetta.
async function beating($: EngineInterface, cur: Current, known: boolean) {
  const state = cur.state
  if (!state) return
  const { clock } = ports($)
  const report = (f: StoreFailure) => void serial(async () => current === cur && (await logStore(cur, [f])))
  cur.beat = heartbeat(clock, state, report)
  if (known) await beatNow(clock, state, report)
}

// Ricerca delle sessioni morte a session.start e a prompt.submit, solo con lo stato della sessione (sessione interattiva).
// Il gestore non la aspetta: uno store fermo non deve fermare gli eventi in coda. Al massimo una ricerca in volo.
// Le righe del log in coda e solo se la sessione è ancora aperta, come il failcheck. Non lancia mai.
let sweeping = false
async function sweep($: EngineInterface, cur: Current | undefined) {
  if (!cur?.state || sweeping) return
  sweeping = true
  try {
    const { store } = ports($)
    const swept = await sweepDead(store, cur.id, await $.clock.now())
    if (!swept) return
    reportLost(swept)
    await serial(async () => {
      if (current === cur) await logSwept(cur, swept)
    })
  } catch {
    // un orologio che rifiuta salta la ricerca
  } finally {
    sweeping = false
  }
}

// debug_log_dir è bloccata per il progetto: la cartella viene da /config e non cambia fino al prossimo reload.
function logConfig(config: Config, pluginRoot: string): DebugLogConfig {
  return { enabled: config.debug_log_enabled, dir: config.debug_log_dir.trim() || `${pluginRoot}/logs` }
}

// L'inizio della sessione corrente del processo secondo Claude Code (ICH-573, provato dal vivo con 2.1.330): il lancio,
// il /clear che l'ha aperta, con --resume il primo inizio; un reload non lo cambia. A session.end dopo /clear vale
// ancora per l'id che si chiude. undefined se la chiamata rifiuta o il valore non è una data (anche senza oggetto): vale
// l'ora dell'evento. Non rifiuta mai.
function engineStart($: EngineInterface): Promise<number | undefined> {
  return $.session.usage().then(u => (isDate(u.startedAt) ? u.startedAt : undefined)).catch(() => undefined)
}

// main: l'evento viene dal loop principale, non da un subagente.
async function start($: EngineInterface, id: string, session: SessionPort, main: boolean) {
  // La chiamata parte subito e la risposta serve solo alla nascita: dopo /clear può metterci mezzo secondo.
  const engine = engineStart($)
  await current?.log.flush()
  const { fs, clock } = ports($)
  // Con force il lettore restituisce sempre un file.
  const file = (await readProjectFile(fs, session, true)) as ProjectFile
  const r = resolveConfig(options, file.values)
  const logCfg = logConfig(r.config, $.plugin.root)
  const { store, session: port } = ports($)
  const now = await $.clock.now()
  const born = await bornState(store, port, id, now, main, (await engine) ?? now)
  // Una sessione già nello store (reload della mod) resta com'è: il log continua il file del suo inizio, senza session_start.
  const log = createDebugLog(fs, clock, logCfg, id, born.startedAt)
  const cur: Current = { id, log, logCfg, config: r.config, banks: '', state: born.state, stored: born.stored, startedAt: born.startedAt }
  retire(current)
  current?.beat?.cancel()
  // Un id nuovo (/clear) toglie dalla fascia gli avvisi della sessione lasciata: la fascia legge quelli dell'id nuovo.
  if (current) invalidateBand($)
  current = cur
  // Senza scheda nello store la sessione ancora aperta la riconosce il log: dopo il suo session_start lo store ha
  // rifiutato la scheda (store pieno, poi un reload; ICH-587). Una sessione chiusa senza session_end non ha quel rifiuto.
  const open = born.absent && openWithoutCard((await log.lastEvents()) ?? [], id)
  if (!born.known && !open) await log.event('session_start', { session_id: id })
  await logStore(cur, born.errors)
  await bornSwept(cur, born.swept)
  await beating($, cur, born.known)
  await log.event('config', configEvent(r, file))
  await logBanks(cur, session, true)
}

// Dopo /clear non arriva session.start: un id nuovo al primo prompt.submit o turn.complete fa lo stesso lavoro.
// Con lo stesso id la mod rilegge il file del progetto solo se il file o la radice sono cambiati (anche dopo /cd).
// Vale anche per session.start: classic.SessionStart arriva prima (provato dal vivo con 2.1.328, ICH-242) e ha
// già aperto la sessione; una seconda apertura darebbe due log sullo stesso file.
// eventSession: la porta dell'evento, quando anche il gestore la usa (un solo repo() per evento).
// turn: l'evento è un turn.complete. Il turno di un subagente (agentId) non crea lo stato: lo crea il primo evento del
// loop principale con un'interfaccia, anche se l'interfaccia arriva dopo l'inizio (il desktop che si collega).
async function ensure($: EngineInterface, eventSession?: SessionPort, turn?: { agentId?: string }) {
  const id = await $.session.id()
  const { fs, clock, store, session: port } = ports($)
  const session = eventSession ?? oneRepo(port)
  const main = turn?.agentId === undefined
  if (id !== current?.id) {
    if (turn && id === ended) return
    return start($, id, session, main)
  }
  const cur = current
  if (main && !cur.state) {
    const born = await bornState(store, port, id, await $.clock.now(), true, cur.startedAt)
    cur.state = born.state
    cur.stored ||= born.stored
    // Una scheda nota letta solo ora (prima lettura rifiutata, o reload senza superfici): le righe da qui vanno nel file
    // dell'inizio della sessione. Quelle di prima restano nel file aperto all'evento che non l'ha letta.
    if (born.known && born.startedAt !== cur.startedAt) {
      await cur.log.flush()
      cur.log = createDebugLog(fs, clock, cur.logCfg, id, born.startedAt)
      cur.startedAt = born.startedAt
    }
    await logStore(cur, born.errors)
    await bornSwept(cur, born.swept)
    await beating($, cur, born.known)
  } else if (main && cur.state) {
    // Anche un evento del loop principale vale come battito, se quello nello store ha più di BEAT_MS (ICH-578): un
    // periodo di $.clock.every rifiutato chiude l'intervallo senza dirlo. Senza await: uno store lento non ferma la coda.
    // Un rifiuto non va nel log: con lo store pieno sarebbe una riga store_error a ogni evento, e il timer la scrive già.
    void beatNow(clock, cur.state, () => undefined, true)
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

// Errori della pulizia a session.end senza la sessione corrente dell'id (reload e subito /exit, sessione lasciata da
// /clear, ICH-570): vanno nel file della sessione dell'id. La data viene dalla scheda, che una pulizia con errori lascia
// nello store (clearKeys la cancella per ultima); senza scheda da Claude Code, se l'id è ancora quello del processo,
// poi dall'ora dell'evento. Il file del progetto si legge con un lettore a parte: quello delle sessioni ricorda l'ultima
// lettura, e la sessione corrente perderebbe un cambio. Il lavoro finisce al massimo END_LOG_MS dopo la scadenza at: il
// resto del limite di 1,5 s resta a next(e). Senza at (orologio che rifiuta) niente limite, come per le delete; un
// orologio che rifiuta qui non aspetta.
const END_LOG_MS = 300
async function logLeft($: EngineInterface, id: string, errors: StoreFailure[], at: number | undefined) {
  // Il file del progetto può solo spegnere il log: spento in /config, niente da leggere.
  if (!resolveConfig(options, undefined).config.debug_log_enabled) return
  const { fs, clock, store, session } = ports($)
  const pluginRoot = $.plugin.root
  const work = (async () => {
    // Parte subito, ma si aspetta solo senza scheda: dopo un reload usage() può metterci più dei 300 ms di END_LOG_MS.
    const engine = $.session.id().then(
      s => (s === id ? engineStart($) : undefined),
      () => undefined,
    )
    const [file, startedAt] = await Promise.all([projectFileReader()(fs, session, true), startedAtOf(store, id)])
    const r = resolveConfig(options, (file as ProjectFile).values)
    const log = createDebugLog(fs, clock, logConfig(r.config, pluginRoot), id, startedAt ?? (await engine) ?? (await clock.now()))
    for (const error of errors) await log.event('store_error', error)
    await log.flush()
  })().catch(() => undefined)
  if (at === undefined) return work
  const left = at + END_LOG_MS - (await clock.now().catch(() => Infinity))
  if (left > 0) await Promise.race([work, clock.sleep(left).catch(() => undefined)])
}

// session.end chiude solo la sessione con l'id dell'evento: un secondo session.end (/clear e poi /exit) non scrive nel
// file della sessione chiusa, e un id diverso dalla sessione corrente non ne chiude il log.
// Senza quella sessione corrente (reload e subito /exit) la mod cancella lo stesso le chiavi dell'id dell'evento, e
// gli errori della pulizia vanno nel file della sessione dell'id (logLeft).
// deadline: la scadenza di session.end (endSoon), per l'attesa delle scritture in volo e le delete; undefined se
// l'orologio ha rifiutato, e allora niente scadenza.
async function end($: EngineInterface, sessionId: string, deadline: Promise<number | undefined>) {
  ended = sessionId
  const { store, clock } = ports($)
  const at = await deadline
  const until: Until | undefined = at === undefined ? undefined : { clock, deadline: at }
  const cur = current?.id === sessionId ? current : undefined
  if (!cur) {
    const inFlight = sealed.get(sessionId)
    sealed.delete(sessionId)
    // Al massimo SEALED_WAIT_MS e mai oltre la scadenza; uno sleep rifiutato vale come scadenza, come in fetchWithin.
    if (inFlight) {
      const left = at === undefined ? SEALED_WAIT_MS : at - (await clock.now().catch(() => at))
      if (left > 0) await Promise.race([inFlight, clock.sleep(Math.min(SEALED_WAIT_MS, left)).catch(() => undefined)])
    }
    const errors = await clearSession(store, sessionId, until)
    if (errors.length > 0) await logLeft($, sessionId, errors, at)
    return
  }
  current = undefined
  cur.beat?.cancel()
  // La fascia non mostra più gli avvisi della sessione chiusa (/clear: start() dopo non vede una sessione da lasciare).
  invalidateBand($)
  // Il log fin qui e la pulizia dello store partono insieme: dentro il budget di 1,5 s un I/O lento dell'uno non ferma
  // l'altro. Le chiavi si cancellano prima di session_end, così i loro errori stanno nel log prima dell'ultima riga.
  const [, errors] = await Promise.all([cur.log.flush(), cur.state ? cur.state.close(until) : cur.stored ? clearSession(store, sessionId, until) : []])
  await logStore(cur, errors)
  await cur.log.event('session_end', { session_id: cur.id })
  await cur.log.flush()
}

// session.end dietro un gestore fermo su una chiamata $ (ICH-543). Il limite di 1,5 s di session.end scorre anche
// durante le attese $ (tipi 2.1.330): il buffer del log va nel file subito, fuori coda. end() resta in coda, senza gare
// con start ed ensure: se non parte entro END_QUEUE_WAIT_MS, next(e) non lo aspetta e end() gira quando il gestore
// lento finisce (con /exit mai: la scheda la toglie la ricerca delle sessioni morte). Partito, si aspetta tutto.
const END_QUEUE_WAIT_MS = 500
// Scadenza condivisa di session.end (ICH-571, decisione dell'utente del 2026-11-21): dall'inizio dell'evento, l'attesa
// della coda, quella delle scritture in volo e le delete finiscono entro END_DEADLINE_MS. Il resto del limite di 1,5 s
// resta a store_error, session_end e next(e). Le chiavi rimaste tengono la scheda: le toglie la ricerca delle
// sessioni morte. Anche una chiusura partita dopo la fine di session.end (dietro un gestore fermo) non cancella niente.
// L'ora è di $.clock.now: next.budget.remainingMs non scende durante le chiamate $ (provato dal vivo, 2.1.330).
const END_DEADLINE_MS = 1000
async function endSoon($: EngineInterface, sessionId: string) {
  const flushed = current?.id === sessionId ? current.log.flush() : undefined
  const deadline = $.clock.now().then(
    t => t + END_DEADLINE_MS,
    () => undefined,
  )
  let started = false
  const done = serial(() => ((started = true), end($, sessionId, deadline)))
  const stop = new AbortController()
  // Uno sleep rifiutato vale come nessuna scadenza: si aspetta la coda, come prima. L'abort non lascia l'attesa in volo.
  await Promise.race([done, $.clock.sleep(END_QUEUE_WAIT_MS, { signal: stop.signal }).catch(() => done)])
  stop.abort()
  await (started ? done : flushed)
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
    const { http, clock, store } = ports($)
    // Passo 1 del §10: l'avviso nella chiave della sessione, poi il nuovo disegno della fascia. Una sessione lasciata
    // (/clear, session.end) rifiuta la scrittura: l'avviso non va nella fascia di un'altra sessione.
    const deliver = (text: string) =>
      band
        .add(store, cur.id, text, texts => (cur.state ? cur.state.set(OPEN, texts) : Promise.resolve({ ok: false, op: 'set', key: openKey(cur.id), error: 'no session state' } as const)))
        .then(r => (r.ok && invalidateBand($), r))
    const r = await failcheck({ http, clock, session, store, deliver, sessionId: cur.id }, config)
    if (!r) return
    // Come la knowledge page: niente righe dopo session_end, controllo e scrittura in coda.
    await serial(async () => {
      if (current !== cur) return
      await logStore(cur, r.errors)
      await cur.log.event('failcheck', r.event)
    })
  } catch {
    // il failcheck non rompe mai un prompt
  } finally {
    checking.delete(cur.id)
  }
}

// Recall staccato (spec/recall/spec.md §15): fino a ICH-249 solo shadow, anche con live. Ogni prompt.submit conta, di
// qualsiasi origine; un recall per prompt, senza code e senza stato; il gestore non lo aspetta. La config è quella del
// prompt, letta prima delle attese; con off il core non fa niente. Non lancia mai.
async function recallOn($: EngineInterface, e: PromptSubmitInput, cur: Current, session: SessionPort) {
  try {
    const { http, clock } = ports($)
    // Fino a ICH-249 live arriva al core come shadow e la domanda non ha un pannello: ICH-249 porta il blocco nel
    // context e l'adapter della domanda su $.
    const cfg = cur.config.recall_mode === 'live' ? { ...cur.config, recall_mode: 'shadow' as const } : cur.config
    // ICH-249 collega degraded a recordRerankDegraded con la sessione cur.id; in shadow il core non la chiama.
    const r = await recall({ http, clock, session, consent: { ask: async () => 'no_ui' }, degraded: async () => {} }, cfg, e.text)
    if (!r) return
    // Come il failcheck: niente righe dopo session_end, controllo e scrittura in coda.
    await serial(async () => {
      if (current !== cur) return
      for (const ev of r.events) await cur.log.event(ev.name, ev.fields)
    })
  } catch {
    // il recall non rompe mai un prompt
  }
}

// Fascia del failcheck (§8). Un nuovo disegno non lancia mai: senza superficie non c'è niente da disegnare.
function invalidateBand($: EngineInterface) {
  try {
    $.ui.invalidate('ui.render')
  } catch {
    // niente fascia
  }
}

// Gli avvisi aperti della sessione corrente di Claude Code, anche dopo un reload prima di ogni evento.
async function bandTexts($: EngineInterface): Promise<string[]> {
  try {
    return await band.texts(ports($).store, await $.session.id())
  } catch {
    return []
  }
}

// «Chiudi»: via tutti gli avvisi aperti. Un rifiuto della delete va nel log della sessione, se è ancora aperta.
async function closeBand($: EngineInterface) {
  try {
    const id = await $.session.id()
    const error = await band.close(ports($).store, id)
    invalidateBand($)
    if (error)
      await serial(async () => {
        if (current?.id === id) await logStore(current, [error])
      })
  } catch {
    // un id che rifiuta non chiude niente
  }
}

// I gestori lavorano uno alla volta, e un errore non ferma i successivi: due eventi insieme non avviano due volte
// la sessione e una config letta prima non si applica dopo una letta più tardi.
// ponytail: una chiamata $ che non risponde mai blocca anche gli eventi successivi; session.end la aspetta al massimo
// END_QUEUE_WAIT_MS (endSoon).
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
  // Come per un id nuovo: un battito in volo al reload non riscrive la scheda dopo un session.end subito dopo.
  retire(current)
  current?.beat?.cancel()
  current = undefined
  queue = Promise.resolve()
  sweepDead = sweeper()
  band = openBand()

  on('session.start', async ($, e, next) => {
    void sweep($, await serial(async () => (await ensure($), current)))
    return next(e)
  })
  on('prompt.submit', async ($, e, next) => {
    const session = oneRepo(ports($).session)
    // La sessione aperta da questo evento, letta in coda: se ensure rifiuta resta undefined, mai quella di prima.
    const cur = await serial(async () => (await ensure($, session), current))
    void sweep($, cur)
    if (cur) {
      void failcheckOn($, e, cur, session)
      void recallOn($, e, cur, session)
    }
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    await serial(() => ensure($, undefined, e))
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
    await endSoon($, e.sessionId)
    return next(e)
  })
  // La riga della mod nella fascia condivisa (ADR 0008): sempre next(e), e gli avvisi aperti sotto il suo disegno.
  // Con un sondaggio di Claude Code la mod cede la fascia; gli avvisi ricompaiono dopo. Il modello non li riceve.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    if (e.props.hasSurvey) return below
    const texts = await bandTexts($)
    if (texts.length === 0) return below
    const { Box, Text, Button } = $.ui.resolve(e)
    // Una riga vuota con uno spazio: un Text vuoto non occupa una riga.
    const rows = bandRows(texts).map(row => Text({ wrap: 'wrap', children: row.length === 0 ? ' ' : row.map(p => (p.bold ? Text({ bold: true, children: p.text }) : p.text)) }))
    const close = Button({ key: 'fc-close', label: 'Chiudi', hotkey: 'c', onPress: () => void closeBand($) })
    return Box({ flexDirection: 'column', children: [below, Box({ key: 'fc', flexDirection: 'column', width: e.props.bodyColumns, children: [...rows, close] })] })
  })
  // La riga della mod va in fondo alla fascia (decisione dell'utente del 2026-11-23, review di ICH-244): un avviso alto
  // scorre sotto blast-radius e le altre mod, che restano in vista. L'ordine delle altre righe non cambia.
  on('ui.render', { component: 'AbovePromptList', plugin: '*' }, ($, e, next) => {
    const name = $.plugin.name
    const own = (row: { plugin: string }) => row.plugin === name || row.plugin.startsWith(`${name}@`)
    const rows = e.props.rows
    if (!rows.some(own)) return next(e)
    return next({ ...e, props: { ...e.props, rows: [...rows.filter(r => !own(r)), ...rows.filter(own)] } })
  })
}
