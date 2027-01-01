import type { ElementConstructor, EngineInterface, PluginOptions, PromptSubmitInput, Register, TextProps, TurnCompleteInput } from 'claude-code'
import { bankEvent, resolveBanks } from '../src/core/banks'
import { type Config, configEvent, type ProjectFile, projectFileReader, resolveConfig } from '../src/core/config'
import { createDebugLog, type DebugLog, type DebugLogConfig, type LogRow } from '../src/core/debug-log'
import { bandRows, failcheck, OPEN, openBand, openKey, recordRerankDegraded, recordRetainNotArrived } from '../src/core/failcheck'
import { injectsOn, knowledgePage } from '../src/core/knowledge-page'
import { line, recall, type RecallEvent } from '../src/core/recall'
import { type RetainEvent, type RetainGate, retainGate, retainTurn } from '../src/core/retain'
import { answerQuestion, type OpenQuestion, openQuestions } from '../src/core/retain-questions'
import { addDebug, bandView, collectLost, DEBUG_CLOSED, DEBUG_EMPTY, DEBUG_OPENED, DEBUG_TITLE, debugClosedKey, debugView, EXIT, exitKey, exitReply, exitStop, FIELD_LABEL, fieldContext, LOST_OPEN, type LostCount, lostAtEnd, lostKey, lostRows, NO_SURFACE, opensDebug, PANE_TITLE, type Part, QUESTIONS_FOOTER, QUESTIONS_UNREAD, questionsReply, questionView, recordLost, redrawsDebug, restoreLost, statusLine } from '../src/core/ui'
import { SETTINGS_OPENED, SETTINGS_TITLE, settingsView, TAB, tabKey } from '../src/core/ui-settings'
import { beatNow, bornState, clearSession, heartbeat, isDate, lostReporter, openWithoutCard, type SessionState, type StoreFailure, startedAtOf, type Swept, sweeper, type Until } from '../src/core/session-state'
import type { ClockPort, ConsentAnswer, FsPort, GitInfo, HttpPort, RecallMemory, SessionPort, StorePort, Timer } from '../src/ports/ports'

// Unico modulo che conosce $ (spec/fondamenta/spec.md §1). Con le funzioni off i gestori scrivono solo il log di debug e
// lo stato di sessione, e chiamano sempre next(e) senza cambiare l'evento, anche quando log o store falliscono. Lo
// cambiano solo le funzioni accese: il blocco del recall in live, quello della knowledge page.
// Il caricatore accetta $ solo come argomento di funzioni dichiarate qui al livello alto.

let options: PluginOptions = {}
let readProjectFile = projectFileReader()
// logCfg.enabled cambia con il file del progetto: createDebugLog lo legge a ogni evento.
// config: l'ultima config effettiva, per risolvere i bank senza rileggere il file; project: i valori del file del progetto
// da cui viene, per il pannello delle impostazioni; banks: l'ultima risoluzione scritta
// nel log, per scriverne una nuova solo quando cambia. I bank si risolvono comunque a ogni evento: niente cache.
// state: lo stato in $.store, assente finché un evento del loop principale non trova un'interfaccia e una scheda leggibile.
// stored: lo store può avere chiavi della sessione (stato aperto, scheda trovata o non letta): session.end le cancella.
// startedAt: l'inizio della sessione su cui sta il file del log. beat: il battito, che c'è solo insieme a state.
// asked: le domande aperte all'ultima rilettura del pannello (repaint); un id fuori da qui è una domanda nuova o rimessa.
// tries: per id di domanda, quante pressioni la mod ha accettato, più una per ogni volta che la domanda è stata rimessa;
// un disegno porta il numero letto prima dello store (answerOn).
// events: gli ultimi eventi del log per l'Inspector, dal più recente. debugDone: con debug_panel auto l'Inspector non si
// apre più da solo in questa sessione, perché la mod l'ha già aperto o la persona l'ha chiuso.
type Current = { id: string; log: DebugLog; logCfg: DebugLogConfig; config: Config; project: ProjectFile['values']; banks: string; state?: SessionState; stored: boolean; startedAt: number; beat?: Timer; asked: Set<string>; tries: Map<string, number>; events: LogRow[]; debugDone: boolean }
let current: Current | undefined
// L'ultimo id chiuso da session.end: un turno che finisce dopo (Ctrl+C con un turno in corso) non lo riapre.
let ended: string | undefined
// Sessioni lasciate prima del loro session.end (/clear o reload, ICH-579): il loro stato non scrive più, e
// session.end aspetta le scritture già in volo (un battito) prima di cancellare le chiavi. La voce resta solo finché
// quelle scritture sono in volo, o fino al session.end dell'id. Con due stati lasciati dallo stesso id (due reload di
// fila) la voce aspetta anche le scritture del più vecchio: chi risponde a una domanda le aspetta tutte (answerOn).
const sealed = new Map<string, Promise<void>>()
// L'attesa di session.end, dentro il suo budget di 1,5 s: una scrittura che non risponde non ferma la coda degli eventi
// della sessione nuova. Una scheda scritta dopo la toglie la ricerca delle sessioni morte.
const SEALED_WAIT_MS = 1000
function retire(cur: Current | undefined) {
  if (!cur?.state) return
  const before = sealed.get(cur.id)
  const sealing = cur.state.seal()
  const done = before ? Promise.all([before, sealing]).then(() => undefined) : sealing
  sealed.set(cur.id, done)
  void done.then(() => sealed.get(cur.id) === done && sealed.delete(cur.id))
}
// Ricerca delle sessioni morte, al massimo una al minuto per processo (§9).
let sweepDead = sweeper()
// Avvisi aperti del failcheck nella fascia (s:<id>:fc:open): un reload li rilegge dallo store.
let band = openBand()
// L'avviso delle domande perse nella fascia (s:<id>:ui:open, spec/ui/spec.md §11), sotto quelli del failcheck.
let lostBand = openBand(LOST_OPEN)
// La fascia c'è solo sul terminale e sul desktop (spec/ui/spec.md §2): lì vanno gli avvisi.
async function hasBand($: EngineInterface) {
  return (await $.session.surfaces()).some(s => s === 'terminal' || s === 'desktop')
}

// Porta della UI per la pulizia delle sessioni morte (recordLostQuestions, spec/ui/spec.md §1, §11): con n maggiore di
// 0 la pulizia scrive la chiave ui:lost: della morte, che una sessione con la fascia raccoglie, prima di cancellare le
// chiavi della sessione morta. Se lo store rifiuta, il rifiuto va in ui_error e, nella ricerca, quelle chiavi restano
// alla pulizia dopo. Alla nascita dello stesso id le chiavi vanno via lo stesso, e il conteggio che rifiuta anche dopo
// le delete va fra i ripristini (bornSwept, ICH-653).
const reportLost = lostReporter(recordLost)

// Adapter delle porte su $.
function ports($: EngineInterface): { fs: FsPort; clock: ClockPort; http: HttpPort; session: SessionPort; store: StorePort } {
  return {
    store: {
      get: key => $.store.get(key),
      set: (key, value) => $.store.set(key, value),
      delete: key => $.store.delete(key),
      keys: () => $.store.keys(),
      getVersioned: key => $.store.get(key, { isVersioned: true }),
      setIf: (key, value, version) => $.store.set(key, value, { ifVersion: version }).then(r => r.isSet),
      deleteIf: (key, version) => $.store.delete(key, { ifVersion: version }).then(r => r.isDeleted),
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
      cwd: () => $.session.cwd(),
      repo: () => $.session.repo(),
      surfaces: () => $.session.surfaces(),
      git: () => gitInfo($),
    },
  }
}

// Branch e commit della cartella della sessione (spec/retain/spec.md §1): $.process.run senza cwd parte da lì. Ogni
// comando vale da solo: uscita vuota, exit code diverso da 0, rifiuto, timeout o $.process assente (solo CLI) danno ''.
// Un repo senza commit ha il branch e non il commit. Non rifiuta mai.
const GIT_TIMEOUT_MS = 5000
async function gitInfo($: EngineInterface): Promise<GitInfo> {
  const out = async (argv: string[]) => {
    try {
      const r = await $.process.run(argv, { timeoutMs: GIT_TIMEOUT_MS })
      return r.exitCode === 0 ? r.stdout.trim() : ''
    } catch {
      return ''
    }
  }
  const [branch, commit] = await Promise.all([out(['git', 'branch', '--show-current']), out(['git', 'rev-parse', '--short=12', 'HEAD'])])
  return { branch, commit }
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

// Marker locale del failcheck (reranker degradato, retain non arrivato): nessuna attesa dello store; un rifiuto va in
// store_error, in coda, solo se la sessione è ancora aperta.
function logMarker(cur: Current, marker: Promise<StoreFailure | undefined>) {
  void marker.then(
    f => f && serial(async () => current === cur && (await logStore(cur, [f]))),
    () => undefined,
  )
}

// Esito di una pulizia nel log: gli errori, e store_sweep solo se la pulizia ha trovato almeno una sessione morta o
// orfana (una ricerca al minuto senza niente non scrive righe).
async function logSwept(cur: Current, swept: Swept) {
  await logStore(cur, swept.errors)
  if (swept.sessions > 0 || swept.keys > 0) await cur.log.event('store_sweep', { sessions: swept.sessions, keys: swept.keys })
}

// I conteggi delle domande perse che la UI non ha salvato durante una pulizia (§11): ui_error, anche per un rifiuto
// della nascita dopo il quale la pulizia è andata avanti (retried, ICH-653).
function lostRefused(cur: Current | undefined, swept: Swept) {
  lostErrors(cur, swept.lost.flatMap(l => [l.retried, l.refused]))
}

// Pulizia della scheda di un processo morto con lo stesso id (claude --resume dopo un crash), fatta alla nascita. Qui
// le chiavi del processo morto vanno via anche con il conteggio rifiutato (ICH-653): il conteggio rimasto senza store va
// fra quelli da rimettere (unrestored), che ogni raccolta riprova; un reload o l'uscita del processo lo perdono.
async function bornSwept(cur: Current, swept: Swept | undefined) {
  if (!swept) return
  lostRefused(cur, swept)
  for (const l of swept.lost) if (l.refused) unrestored.push({ key: lostKey(l.sessionId, l.life), n: l.n })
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
// Le righe del log in coda e solo se la sessione è ancora aperta, come il failcheck. Dopo ogni ricerca, e sempre a
// session.start (atStart), la raccolta delle domande perse (collect): viene dopo la scrittura delle sessioni morte
// appena trovate, così il loro avviso compare subito. La raccolta di session.start non salta con la ricerca (seconda
// review di ICH-264, #5): parte anche se l'orologio della ricerca rifiuta e, con una ricerca già in volo, quando quella
// finisce. Non lancia mai.
let sweeping: Promise<void> | undefined
function sweep($: EngineInterface, cur: Current | undefined, atStart = false): Promise<void> {
  if (!cur?.state) return Promise.resolve()
  if (sweeping) return atStart ? sweeping.then(() => sweep($, cur, true)) : Promise.resolve()
  const done = (async () => {
    try {
      const { store } = ports($)
      // Un orologio che rifiuta salta solo la ricerca.
      const now = await $.clock.now().catch(() => undefined)
      const swept = now === undefined ? undefined : await sweepDead(store, cur.id, now, reportLost)
      if (swept) {
        // Le chiavi ui:lost: non sono di una sessione: i rifiuti vanno nel log della sessione aperta adesso, anche se
        // un /clear ha lasciato quella che ha avviato la ricerca (terza review di ICH-264, #6).
        lostRefused(current, swept)
        await serial(async () => {
          if (current === cur) await logSwept(cur, swept)
        })
      }
      if (swept || atStart) await collect($, cur)
    } catch {
      // la ricerca non rompe mai un evento
    }
  })().finally(() => {
    sweeping = undefined
  })
  sweeping = done
  return done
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
  const born = await bornState(store, port, id, now, main, (await engine) ?? now, reportLost)
  // Una sessione già nello store (reload della mod) resta com'è: il log continua il file del suo inizio, senza session_start.
  const log = createDebugLog(fs, clock, logCfg, id, born.startedAt, row => inspect($, cur, row))
  const cur: Current = { id, log, logCfg, config: r.config, project: file.values, banks: '', state: born.state, stored: born.stored, startedAt: born.startedAt, asked: new Set(), tries: new Map(), events: [], debugDone: false }
  retire(current)
  current?.beat?.cancel()
  // Un id nuovo (/clear) toglie dalla fascia gli avvisi della sessione lasciata: la fascia legge quelli dell'id nuovo.
  if (current) redraw($)
  current = cur
  restatus($, cur)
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
    const born = await bornState(store, port, id, await $.clock.now(), true, cur.startedAt, reportLost)
    cur.state = born.state
    cur.stored ||= born.stored
    // Una scheda nota letta solo ora (prima lettura rifiutata, o reload senza superfici): le righe da qui vanno nel file
    // dell'inizio della sessione. Quelle di prima restano nel file aperto all'evento che non l'ha letta.
    if (born.known && born.startedAt !== cur.startedAt) {
      await cur.log.flush()
      cur.log = createDebugLog(fs, clock, cur.logCfg, id, born.startedAt, row => inspect($, cur, row))
      cur.startedAt = born.startedAt
    }
    await logStore(cur, born.errors)
    await bornSwept(cur, born.swept)
    await beating($, cur, born.known)
    restatus($, cur)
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
    cur.project = file.values
    // Il pannello delle impostazioni aperto dice quali valori cambia il file (spec/ui/spec.md §13).
    redraw($)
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
  // Le domande della sessione si scartano qui: il pannello, che resta dopo /clear, non deve restare vuoto (decisione A3
  // su ICH-260). Senza attesa e senza righe: il log si sta chiudendo, e un pannello rimasto non fa danni. La chiusura
  // sta nella coda delle riletture: un'apertura già partita finisce prima e non lascia il pannello aperto e vuoto. Se un
  // evento della sessione nuova è arrivato prima di questo session.end, il pannello è già suo: lo decide la sua
  // rilettura, che lo tiene con le sue domande e lo chiude senza. Con il pannello va via la riga di stato, che conta
  // quelle domande (decisione dell'utente del 2026-12-04, ICH-263): dopo /clear non aspetta il primo evento dell'id nuovo.
  if (current && current.id !== sessionId) repaint($, current)
  else
    void painted(() => {
      showStatus($, undefined, 0)
      return closePane($)
    }).catch(() => undefined)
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
    // Il passo della UI (§11) vale anche qui: le domande di questa sessione stanno ancora nello store. Senza il suo
    // log aperto un rifiuto non lascia righe (§15). Se lo store ha rifiutato il conteggio, le chiavi restano: le
    // domande le conta la ricerca delle sessioni morte (review di ICH-264, #1).
    if ((await lostOn(store, sessionId, until)).unsaved) return
    const errors = await clearSession(store, sessionId, until)
    if (errors.length > 0) await logLeft($, sessionId, errors, at)
    return
  }
  current = undefined
  cur.beat?.cancel()
  // La fascia non mostra più gli avvisi della sessione chiusa (/clear: start() dopo non vede una sessione da lasciare).
  redraw($)
  // Prima il passo della UI (spec/ui/spec.md §11): conta le domande e scrive ui:lost: finché le chiavi della sessione
  // ci sono. Senza chiavi nello store (claude -p) niente letture.
  const late: StoreFailure[] = []
  const lost = cur.state || cur.stored ? await lostOn(store, sessionId, until, cur.state, errors => late.push(...errors)) : NOT_LOST
  for (const f of lost.errors) await cur.log.event('ui_error', { where: 'lost', error: refusal(f) })
  // Il log fin qui e la pulizia dello store partono insieme: dentro il budget di 1,5 s un I/O lento dell'uno non ferma
  // l'altro. Le chiavi si cancellano prima di session_end, così i loro errori stanno nel log prima dell'ultima riga.
  // Se lo store ha rifiutato il conteggio delle domande perse, niente pulizia: le chiavi restano con la scheda, e le
  // domande le conta la ricerca delle sessioni morte (review di ICH-264, #1).
  const [, errors] = await Promise.all([cur.log.flush(), lost.unsaved ? [] : cur.state ? cur.state.close(until) : cur.stored ? clearSession(store, sessionId, until) : []])
  await logStore(cur, errors)
  // Un rifiuto del conteggio arrivato dopo la scadenza, a pulizia ancora in corso (seconda review di ICH-264, #6).
  for (const f of late) await cur.log.event('ui_error', { where: 'lost', error: refusal(f) })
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
    if (!(await hasBand($))) return
    const { http, clock, store } = ports($)
    // Passo 1 del §10: l'avviso nella chiave della sessione, poi il nuovo disegno della fascia. Una sessione lasciata
    // (/clear, session.end) rifiuta la scrittura: l'avviso non va nella fascia di un'altra sessione.
    const deliver = (text: string) =>
      band
        .add(store, cur.id, text, texts => (cur.state ? cur.state.set(OPEN, texts) : Promise.resolve({ ok: false, op: 'set', key: openKey(cur.id), error: 'no session state' } as const)))
        .then(r => (r.ok && redraw($), r))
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

// Domanda del recall (spec/recall/spec.md §12, ADR 0006–0008): il pannello hindsight-recall, con un id suo e senza coda,
// vive solo durante l'attesa in prompt.submit, mai nello store. Una domanda alla volta: il pannello ha un solo id, e una
// seconda domanda mentre la prima aspetta vale no_ui. Conta solo la prima risposta (??=).
const RECALL_PANE = 'hindsight-recall'
const ASK_WAIT_MS = 60_000
type Asking = { memories: readonly RecallMemory[]; answer?: ConsentAnswer }
let asking: Asking | undefined

// Adapter di RecallConsentPort. La domanda solo con la persona davanti al prompt (§3): sessione interattiva, prompt
// del composer, pannello collocato. Un pannello non collocato resta aperto senza disegno e Claude Code lo mostrerebbe
// più tardi: la mod lo chiude anche con no_ui (decisione dell'utente del 2026-11-28). Il tempo dentro $.process.run
// non consuma il budget di prompt.submit (spike ICH-191 §7). Con un reload le chiamate $ rifiutano: timeout.
async function askRecall($: EngineInterface, e: PromptSubmitInput, memories: readonly RecallMemory[]): Promise<ConsentAnswer> {
  // asking si controlla dopo l'ultima attesa: controllo e assegnazione senza una domanda in mezzo.
  if (e.origin?.kind !== 'composer' || (await $.session.surfaces()).length === 0 || asking) return 'no_ui'
  const cur: Asking = { memories }
  asking = cur
  try {
    const opened = await $.ui.open({ id: RECALL_PANE, title: PANE_TITLE, focus: true, closeOnEscape: true })
    if (!opened.isPlaced) cur.answer = 'no_ui'
    const t0 = await $.clock.now()
    // Un sleep che esce con un errore (per esempio senza i decimali) vale come un rifiuto: senza pausa il ciclo girerebbe
    // a vuoto fino ai 60 s.
    while (!cur.answer && (await $.clock.now()) - t0 < ASK_WAIT_MS)
      await $.process.run(['sleep', '0.25']).then(
        r => {
          if (r.exitCode !== 0) cur.answer ??= 'timeout'
        },
        () => {
          cur.answer ??= 'timeout'
        },
      )
    return (cur.answer ??= 'timeout')
  } finally {
    if (asking === cur) asking = undefined
    // Dopo ogni risposta, e dopo un errore, il pannello va via: chiudere un pannello già chiuso non fa niente.
    await $.ui.close({ id: RECALL_PANE }).catch(() => undefined)
  }
}

// Recall (spec/recall/spec.md §3, §15). Ogni prompt.submit conta, di qualsiasi origine; un recall per prompt, senza code
// e senza stato. cfg è la config del prompt, letta prima delle attese; con off il core non fa niente. Gli eventi vanno nel
// log in coda, solo se la sessione è ancora aperta; dopo l'evento recall con una domanda (asked, solo in live) il buffer
// va subito nel file, così un reload durante la domanda non lo perde. Restituisce il blocco, o null. Non lancia mai.
async function recallOn($: EngineInterface, e: PromptSubmitInput, cur: Current, session: SessionPort, cfg: Config): Promise<string | null> {
  try {
    const { http, clock, store } = ports($)
    const log = async (ev: RecallEvent) => {
      await serial(async () => {
        if (current !== cur) return
        await cur.log.event(ev.name, ev.fields)
        if (ev.name === 'recall' && ev.fields.outcome === 'asked') await cur.log.flush()
      })
    }
    // Reranker degradato (§8): il prompt non aspetta lo store; un rifiuto va nel log, come per il failcheck.
    const degraded = async (messages: readonly string[]) => logMarker(cur, recordRerankDegraded({ store, clock, session }, cfg, cur.id, messages))
    const r = await recall({ http, clock, session, consent: { ask: m => askRecall($, e, m) }, degraded, log }, cfg, e.text)
    return r?.block ?? null
  } catch {
    // il recall non rompe mai un prompt
    return null
  }
}

// Gli eventi del retain vanno nel log in coda, senza attesa, solo se la sessione è ancora aperta.
function retainLog(cur: Current) {
  return (ev: RetainEvent) => void serial(async () => current === cur && (await cur.log.event(ev.name, ev.fields)))
}

// Errore della UI (spec/ui/spec.md §15): ui_error con where nel log, in coda, solo se la sessione è ancora aperta.
// Senza sessione (dopo un reload, prima di ogni evento: un disegno, o una pressione che non riesce ad aprirla) l'errore
// non ha un log. Non lancia mai.
function uiError(cur: Current | undefined, where: string, e: unknown) {
  if (cur) void serial(async () => current === cur && (await cur.log.event('ui_error', { where, error: e instanceof Error ? e.message : String(e) })))
}

// Un rifiuto dello store come testo di ui_error: l'operazione con la chiave, poi l'errore.
const refusal = (f: StoreFailure) => `${f.op} ${f.key}: ${f.error}`
// I rifiuti dello store nelle domande perse (§11, §15): ui_error con where lost.
function lostErrors(cur: Current | undefined, failures: readonly (StoreFailure | undefined)[]) {
  for (const f of failures) if (f) uiError(cur, 'lost', refusal(f))
}

// Raccolta delle domande perse (§11): solo una sessione con la fascia (terminale o desktop) somma le chiavi ui:lost:,
// mette l'avviso tra i suoi avvisi aperti, cancella le chiavi e chiede il nuovo disegno; le altre le lasciano. Prima la
// consegna, poi la cancellazione. Una sessione lasciata (/clear, session.end) rifiuta la scrittura: l'avviso non va
// nella fascia di un'altra sessione, e le chiavi restano. Gira dentro sweep, quindi una raccolta alla volta. Non
// lancia mai.
// unrestored: i conteggi che una raccolta ha cancellato e non ha potuto rimettere nello store, perché la scrittura ha
// rifiutato (terza review di ICH-264, #1). Stanno in memoria del modulo e ogni raccolta riprova per prima cosa, su
// ogni superficie; un reload o l'uscita del processo li perdono.
let unrestored: LostCount[] = []
async function collect($: EngineInterface, cur: Current) {
  try {
    const state = cur.state
    const { store } = ports($)
    const pending = unrestored
    unrestored = []
    if (pending.length > 0) {
      const back = await restoreLost(store, pending)
      unrestored.push(...back.left)
      lostErrors(current, back.errors)
    }
    if (!state || !(await hasBand($))) return
    // L'ultimo argomento: se la sessione finisce durante la raccolta, le chiavi ui:lost: tornano nello store.
    const r = await collectLost(store, text => lostBand.add(store, cur.id, text, texts => state.set(LOST_OPEN, texts)), () => current === cur)
    if (r.unrestored) unrestored.push(...r.unrestored)
    if (r.n > 0) {
      redraw($)
      void serial(async () => current === cur && (await cur.log.event('ui_lost', { sessions: r.sessions, n: r.n })))
    }
    // Le chiavi ui:lost: non sono di una sessione: i loro rifiuti vanno nel log della sessione aperta adesso, anche se
    // quella che raccoglie è finita nel frattempo (seconda review di ICH-264, #2). Gli altri restano della sua.
    const shared = (f: StoreFailure) => f.key.startsWith(lostKey(''))
    lostErrors(current, r.errors.filter(shared))
    lostErrors(cur, r.errors.filter(f => !shared(f)))
  } catch (e) {
    uiError(cur, 'lost', e)
  }
}

// Il passo della UI a session.end (§11), prima che la fondamenta cancelli le chiavi della sessione: lo stato non
// accetta più scritture e quelle in corso finiscono, poi il conteggio (lostAtEnd). Tutto entro la scadenza di
// session.end (until): passata quella la mod non conta, le chiavi restano con la scheda (store_error deadline) e le
// domande le trova la ricerca delle sessioni morte. Un orologio che rifiuta vale come scadenza passata; uno sleep che
// rifiuta come nessuna scadenza, come per l'attesa della coda (endSoon): il conteggio sono poche chiamate allo store.
// Alla scadenza il conteggio già partito non avvia altre chiamate allo store (review di ICH-264, #3): una chiamata già
// in volo finisce da sola. Prima di ogni chiamata il conteggio chiede stop: lo sleep della scadenza ha già risposto
// (late), oppure l'ora ha passato la scadenza, perché una risposta dello store può arrivare dopo la scadenza e prima di
// quella dello sleep (seconda review, #4). Restituisce i rifiuti dello store, e unsaved se un rifiuto ha lasciato le
// domande senza conteggio (lostAtEnd): la scadenza non è un rifiuto. onLate riceve i rifiuti di una chiamata finita
// dopo la scadenza, quando arrivano (seconda review, #6). Non lancia mai.
type LostAtEnd = Awaited<ReturnType<typeof lostAtEnd>>
const NOT_LOST: LostAtEnd = { errors: [], unsaved: false }
async function lostOn(store: StorePort, sessionId: string, until: Until | undefined, state?: SessionState, onLate?: (errors: StoreFailure[]) => void): Promise<LostAtEnd> {
  let late = false
  // late si rilegge dopo l'attesa dell'orologio: lo sleep della scadenza può rispondere durante quell'attesa (terza
  // review di ICH-264, #5).
  const stop = async () => {
    if (late || !until) return late
    const now = await until.clock.now().catch(() => until.deadline)
    return late || now >= until.deadline
  }
  // now: l'ora della fine, con cui il conteggio segna morta la scheda se lo store lo rifiuta (ICH-653). Senza scadenza
  // (orologio che rifiuta) niente ora, e la scheda resta com'è.
  const count = async (now?: number) => {
    await state?.seal()
    return lostAtEnd(store, sessionId, stop, now)
  }
  if (!until) return count()
  const now = await until.clock.now().catch(() => until.deadline)
  const left = until.deadline - now
  if (left <= 0) return NOT_LOST
  let counting = true
  const counted = count(now).finally(() => {
    counting = false
  })
  const expired = () => {
    late = true
    // Solo un conteggio ancora in corso finisce dopo la scadenza: i rifiuti di uno già finito li ha chi chiama, e non
    // sono tardivi (quarta review di ICH-264, #1).
    if (counting) void counted.then(r => onLate?.(r.errors))
    return NOT_LOST
  }
  return Promise.race([counted, until.clock.sleep(left).then(expired, () => counted)])
}

// Pannello e comando delle domande di salvataggio e di ritiro (§3, §4). I nomi stanno qui, scritti per esteso: il
// controllo di claude plugin validate non legge un nome importato.
const QUESTIONS_PANE = 'hindsight-domande'
const QUESTIONS_COMMAND = 'hindsight-domande'

// Il pannello delle domande è collocato (§7, §14), in memoria del modulo. Il primo disegno del pannello lo segna e chiede
// un ridisegno, così la fascia lascia la domanda; torna falso quando il pannello si chiude o un'apertura risponde
// isPlaced false, e register lo azzera. La fascia non lo cambia (legge $.ui.panes() a ogni disegno): così il pannello
// chiede il ridisegno solo al passaggio e non ridisegna sé stesso all'infinito. Un falso di troppo costa un ridisegno.
let placed = false

// Apertura e chiusura del pannello delle domande (§4). async: una chiamata che lancia prima di dare la promessa torna
// come rifiuto. Senza focus quando la mod apre da sola, così una lettera del prompt non risponde per errore. Dopo ogni
// esito, anche un rifiuto, la fascia si ridisegna (§7, §15): se il pannello non c'è o aspetta, la domanda va lì.
async function openPane($: EngineInterface, focus?: true) {
  try {
    const opened = await $.ui.open({ id: QUESTIONS_PANE, title: PANE_TITLE, ...(focus ? { focus } : {}) })
    if (!opened.isPlaced) placed = false
    return opened
  } finally {
    redraw($)
  }
}
async function closePane($: EngineInterface) {
  try {
    await $.ui.close({ id: QUESTIONS_PANE })
    placed = false
  } finally {
    redraw($)
  }
}

// Le bozze del campo del context, per id di domanda (§6, §14): solo in memoria del modulo, quindi un reload le perde.
// Una risposta che prende la domanda cancella la sua (answerOn); gli id sono UUID, quindi una bozza non passa a
// un'altra domanda.
let drafts = new Map<string, string>()

// Invio nel campo (§6), dopo aver salvato la bozza: il focus va su Sì; la memoria la salva solo Sì. Un { deny } (la
// persona ha già spostato il focus, il pannello non ha la tastiera) non cambia niente; un rifiuto va in ui_error.
// async: una chiamata che lancia prima di dare la promessa torna come rifiuto.
async function focusYes($: EngineInterface) {
  await $.ui.focus({ requestId: QUESTIONS_PANE, key: 'question-yes' })
}

// Le riletture del pannello vanno una alla volta: una chiusura decisa su una lista vecchia non arriva dopo l'apertura
// per una domanda rimessa.
let painting: Promise<unknown> = Promise.resolve()
// Un lavoro in quella coda, dietro le riletture e le aperture già partite; il suo rifiuto torna a chi chiama.
function painted<T>(work: () => Promise<T>): Promise<T> {
  const done = painting.then(work)
  painting = done.catch(() => undefined)
  return done
}

// Dopo changed() (§4, §9): il nuovo disegno parte subito, perché il disegno legge lo store da solo e la domanda dopo
// non aspetta né la richiesta né l'apertura o la chiusura del pannello. Poi, in coda, rilegge le domande della
// sessione. Una domanda nuova o rimessa (un id che l'ultima rilettura non aveva) apre il pannello; senza domande la
// mod lo chiude, così la persona non lo chiude a mano e Claude Code tiene la soglia di 110 colonne (ADR 0008). La mod
// non apre il pannello in altri momenti: dopo una chiusura della persona o un reload senza pannello aspetta la domanda
// nuova, il comando o «Apri il pannello», e intanto la domanda sta nella fascia (§4, §7, D3). Un errore di $.ui.open o
// di $.ui.close va in ui_error e le domande restano nello store (§15). back: l'id della domanda che una risposta ha
// rimesso dopo una richiesta fallita. Vale come nuova anche se due
// riletture in ritardo non l'hanno vista uscire dallo store. Una lettura incompleta (keys o una get rifiutate) non vale
// come fila vuota: il pannello resta, le domande già viste restano viste, la riga di stato resta com'è, e l'errore va
// in ui_error. La riga di stato (§10) segue ogni lettura completa, prima dell'apertura o della chiusura. Non lancia mai.
function repaint($: EngineInterface, cur: Current, back?: string) {
  redraw($)
  void painted(async () => {
    if (current !== cur) return
    const { open, complete } = await openQuestions({ store: ports($).store, log: retainLog(cur) }, cur.config, cur.id)
    if (current !== cur) return
    const fresh = open.some(q => q.id === back || !cur.asked.has(q.id))
    cur.asked = new Set([...(complete ? [] : cur.asked), ...open.map(q => q.id)])
    if (complete) showStatus($, cur, open.length)
    if (fresh) await openPane($).catch(e => uiError(cur, 'open', e))
    else if (open.length === 0 && complete) await closePane($).catch(e => uiError(cur, 'close', e))
    if (!complete) throw new Error(INCOMPLETE)
  }).catch(e => uiError(cur, 'changed', e))
}
const INCOMPLETE = 'lettura delle domande incompleta'

// La riga di stato (§10): quante domande aperte ha la sessione; a 0 la riga sparisce. Un rifiuto di $.ui.status va in
// ui_error (§15). Non lancia mai.
function showStatus($: EngineInterface, cur: Current | undefined, n: number) {
  try {
    $.ui.status(statusLine(n))
  } catch (e) {
    uiError(cur, 'status', e)
  }
}

// La riga di stato quando la sessione ha il suo stato (§10): session.start, il primo evento dopo un reload e quello di
// un id nuovo (dopo /clear la riga torna a 0). Senza stato niente: lo stato c'è solo con una superficie e dal loop
// principale, quindi senza superfici la mod non legge lo store e non scrive la riga. Solo la riga: per le domande già
// nello store la mod non apre il pannello da sola (§4). In coda con le riletture, così una lettura vecchia non scrive
// sopra un conteggio nuovo. Una lettura incompleta lascia la riga com'è e va in ui_error (decisione dell'utente del
// 2026-12-04, ICH-263). Non lancia mai.
function restatus($: EngineInterface, cur: Current) {
  if (!cur.state) return
  void painted(async () => {
    if (current !== cur) return
    const { open, complete } = await openQuestions({ store: ports($).store, log: retainLog(cur) }, cur.config, cur.id)
    if (current !== cur) return
    if (!complete) throw new Error(INCOMPLETE)
    showStatus($, cur, open.length)
  }).catch(e => uiError(cur, 'status', e))
}

// Guardia di /exit (§11, ADR 0007): con una domanda aperta che l'ultimo avviso non ha mostrato l'uscita si ferma. La mod
// salva l'avviso, apre il pannello con il focus (apertura della persona, §4) e risponde quante domande si scartano; il
// /exit dopo esce, e una domanda nuova ferma di nuovo. Restituisce il numero delle domande se l'uscita si ferma,
// undefined se passa. Lettura, avviso e apertura stanno nella coda delle riletture, come /hindsight-domande. Dopo un
// reload apre la sessione come ogni altro evento, perché l'avviso sta nel suo stato. La UI non blocca mai /exit (§15):
// ogni rifiuto fa uscire, con ui_error e senza ui_exit, anche la lettura incompleta e la scrittura dell'avviso, perché
// senza l'avviso salvato ogni /exit si fermerebbe. Solo un $.ui.open rifiutato non fa uscire: l'avviso è salvato e la
// domanda sta nella fascia (decisioni dell'utente del 2026-12-04, ICH-263). Senza superfici niente. Non lancia mai.
const EXIT_COMMAND = 'exit'
async function exitGuard($: EngineInterface): Promise<number | undefined> {
  let cur: Current | undefined
  try {
    if ((await $.session.surfaces()).length === 0) return undefined
    const opened = await entered($)
    if (!opened) return undefined
    if ('error' in opened) throw opened.error
    const session = opened.cur
    if (!session) return undefined
    cur = session
    const { store } = ports($)
    const { n, stopped } = await painted(async () => {
      const { open, complete } = await openQuestions({ store, log: retainLog(session) }, session.config, session.id)
      if (!complete) throw new Error(INCOMPLETE)
      const mark = open.length > 0 ? exitStop(open, await store.get(exitKey(session.id))) : undefined
      if (mark !== undefined) {
        await keep(session, EXIT, mark)
        await openPane($, true).catch(err => uiError(session, 'open', err))
      }
      return { n: open.length, stopped: mark !== undefined }
    })
    void serial(async () => current === session && (await session.log.event('ui_exit', { outcome: stopped ? 'stopped' : 'passed', n })))
    return stopped ? n : undefined
  } catch (err) {
    uiError(cur ?? current, 'exit', err)
    return undefined
  }
}

// Adapter di RetainUiPort (spec/ui/spec.md §1): la UI delle domande c'è se la sessione ha una superficie. Le righe e
// il pannello sono della sessione ancora aperta: mai nella sessione nuova dopo /clear.
function retainUi($: EngineInterface, cur: Current) {
  return {
    available: async () => (await $.session.surfaces()).length > 0,
    log: (line: string) => {
      if (current === cur) $.ui.log(line)
    },
    changed: () => repaint($, cur),
  }
}

// Le domande aperte della sessione corrente di Claude Code, per il disegno e per il comando, anche dopo un reload prima
// di ogni evento. Gli errori della lettura vanno nel log solo se la sessione è aperta.
async function questions($: EngineInterface): Promise<{ id: string; open: OpenQuestion[]; complete: boolean }> {
  const id = await $.session.id()
  const cur = current?.id === id ? current : undefined
  return { id, ...(await openQuestions({ store: ports($).store, log: cur ? retainLog(cur) : () => undefined }, cur?.config ?? { retain_mode: 'off' }, id)) }
}

// La sessione che continua cur (§9, decisione A1 su ICH-260): cur finché è quella aperta; dopo un reload della mod, la
// sessione aperta con lo stesso id, che la mod apre come fa una pressione se nessun evento l'ha ancora aperta. I
// controlli stanno in coda, dietro un session.end già arrivato: la mod non apre una sessione chiusa, e nemmeno quella
// di un'altra conversazione (dopo /clear l'id di Claude Code non è più quello di cur, e può essere di una sessione già
// chiusa a sua volta). Non lancia mai: serial inghiotte i rifiuti.
async function heir($: EngineInterface, cur: Current): Promise<Current | undefined> {
  if (current === cur) return cur
  if (!current)
    await serial(async () => {
      if (!current && ended !== cur.id && (await $.session.id()) === cur.id) await ensure($)
    })
  return current?.id === cur.id ? current : undefined
}

// La sessione aperta nella mod per un'azione della persona (una pressione, /exit), che dopo un reload la apre come ogni
// altro evento. In coda; serial inghiotte un rifiuto, quindi l'errore di ensure torna come valore: chi chiama lo
// scrive in ui_error (§15). id: la sessione dell'azione, quando la mod non deve riaprirla se session.end l'ha già chiusa;
// il controllo sta in coda, dietro un session.end già arrivato.
function entered($: EngineInterface, id?: string): Promise<{ cur: Current | undefined } | { error: unknown } | undefined> {
  return serial(async () => {
    if (id !== undefined && id === ended && current?.id !== id) return { cur: undefined }
    return ensure($).then(
      () => ({ cur: current }),
      (error: unknown) => ({ error }),
    )
  })
}

// Una chiave della UI nello stato della sessione (§14). Senza stato, o con lo store che rifiuta, lancia: chi chiama lo
// scrive in ui_error (§15).
async function keep(cur: Current, name: string, value: unknown) {
  if (!cur.state) throw new Error('no session state')
  const saved = await cur.state.set(name, value)
  if (!saved.ok) throw new Error(refusal(saved))
}

// Sì o No sulla domanda disegnata (§9, spec/retain/spec.md §13). context: il testo del campo che Sì manda (§6); senza,
// Sì salva con il context della domanda. La bozza della domanda si cancella quando la risposta la prende, al primo
// changed(): una pressione che non fa niente la lascia. La UI non aspetta la POST: answerQuestion toglie la domanda
// dallo store e chiama changed() prima. Lo stato è quello della sessione aperta al momento della pressione, che dopo un
// reload apre la sessione come ogni altro evento. Prima della risposta aspetta le operazioni che lo stato lasciato dallo stesso id aveva già accettato
// (decisione A1 su ICH-260): una risposta presa dallo stato vecchio ha già tolto la chiave. Tra due caricamenti del
// modulo la mod non vede le operazioni dell'altro: lì la domanda la protegge la cancellazione condizionale di take
// (ADR 0036, ICH-676), e una sola delle due risposte la consuma.
// attempt: il numero di pressioni accettate per la domanda quando il bottone è stato disegnato. Un disegno vale una
// pressione sola: una seconda pressione dello stesso disegno, o di un disegno più vecchio su un'altra superficie, non
// fa niente, nemmeno se arriva dopo che una richiesta fallita ha rimesso la domanda (§9). Per riprovare serve il
// disegno nuovo, che la mod chiede alla fine anche quando la domanda non è uscita dallo store. drawn: le domande in
// fila al disegno. La persona le ha già nel pannello, quindi per repaint non sono nuove nemmeno dopo un reload, quando
// la mod non ricorda più le riletture di prima. Non lancia mai.
async function answerOn($: EngineInterface, sessionId: string, id: string, attempt: number, drawn: readonly string[], answer: 'yes' | 'no', context?: string) {
  let cur: Current | undefined
  let accepted = false
  try {
    const opened = await entered($)
    if (!opened) return
    if ('error' in opened) return uiError(current, 'press', opened.error)
    cur = opened.cur
    // Un bottone disegnato per un'altra sessione (/clear) non risponde nella nuova.
    if (cur?.id !== sessionId) return
    if ((cur.tries.get(id) ?? 0) !== attempt) return
    cur.tries.set(id, attempt + 1)
    accepted = true
    for (const seen of drawn) cur.asked.add(seen)
    await sealed.get(cur.id)
    const { http, clock } = ports($)
    const session = cur
    // answerQuestion chiama changed() quando toglie la domanda e, dopo una richiesta fallita, quando l'ha rimessa: la
    // seconda chiamata è la domanda che torna. Riapre il pannello e conta come una pressione accettata: la domanda può
    // tornare cambiata (un ritiro con le sole memorie rimaste), e un disegno fatto prima non risponde più.
    let taken = false
    const of = (c: Current) => ({
      ui: {
        ...retainUi($, c),
        changed: () => {
          if (taken) c.tries.set(id, (c.tries.get(id) ?? 0) + 1)
          else drafts.delete(id)
          repaint($, c, taken ? id : undefined)
          taken = true
        },
      },
      log: retainLog(c),
      state: c.state,
    })
    // Dopo la richiesta l'esito va alla sessione che continua questa: un reload della mod con la richiesta in volo ha
    // sigillato lo stato di cur, che rifiuta la domanda rimessa e non scrive più righe.
    const after = async () => {
      const c = await heir($, session)
      return c && of(c)
    }
    await answerQuestion({ http, clock, ...of(session), after }, cur.config, cur.id, id, answer, context)
  } catch (e) {
    uiError(cur ?? current, 'press', e)
  } finally {
    // In coda, dietro le righe della risposta (retainLog): così l'Inspector le ha già nella lista (§12).
    if (accepted) void serial(async () => redraw($))
  }
}

// «Apri il pannello» nella fascia (§4, §8): un'apertura della persona, con il focus, che Claude Code colloca a ogni
// larghezza e che porta la soglia a 110 colonne. Sta nella coda delle riletture, come /hindsight-domande: se l'ultima
// risposta ha già svuotato la fila, non apre un pannello vuoto. Se Claude Code non colloca un id già aperto e in
// attesa, la mod lo chiude e lo riapre una volta (spec, note: da provare dal vivo). Un errore di $.ui.open o $.ui.close
// va in ui_error con il suo where, uno della lettura con where press, e la domanda resta nella fascia (§15). Non lancia
// mai.
function openAsked($: EngineInterface) {
  return painted(async () => {
    const { open, complete } = await questions($)
    // Una lettura incompleta non apre niente, come /hindsight-domande, e va in ui_error press (review #3).
    if (!complete) throw new Error(INCOMPLETE)
    if (open.length === 0) return
    const opened = await openPane($, true).catch(err => uiError(current, 'open', err))
    if (opened?.isPlaced !== false) return
    const closed = await closePane($).then(
      () => true,
      err => uiError(current, 'close', err),
    )
    if (closed) await openPane($, true).catch(err => uiError(current, 'open', err))
  }).catch(err => uiError(current, 'press', err))
}

// La domanda della fascia (§7, §8): la prima della fila se hindsight-domande non è collocato, con quello che serve ai
// bottoni, come nel disegno del pannello (i tentativi letti prima dello store, le domande in fila). Un pannello collocato
// dietro un'altra scheda conta come in vista: la mod non vede il cambio di scheda. Un errore (l'id della sessione o
// $.ui.panes() che rifiutano) va in ui_error e la fascia resta senza domanda. Non lancia mai.
async function bandQuestion($: EngineInterface) {
  try {
    const seen = new Map(current?.tries)
    const { id, open } = await questions($)
    if (open.length === 0) return undefined
    const view = bandView(open, (await $.ui.panes()).some(p => p.id === QUESTIONS_PANE && p.isPlaced))
    return view && { view, sessionId: id, attempt: seen.get(view.id) ?? 0, drawn: open.map(q => q.id) }
  } catch (err) {
    uiError(current, 'render', err)
    return undefined
  }
}

// Inspector (§12): il pannello con gli ultimi eventi del log di debug, aperto da /hindsight-debug e, con debug_panel auto,
// anche dalla mod.
const DEBUG_PANE = 'hindsight-debug'
const DEBUG_COMMAND = 'hindsight-debug'

// L'Inspector è in vista, in memoria del modulo: vero dal suo primo disegno, che c'è anche dopo un reload, falso quando si
// chiude. Un pannello aperto ma non collocato non si disegna, quindi non chiede ridisegni.
let inspecting = false

// I prompt.submit in corso: la promessa finisce quando sono finiti tutti quelli arrivati fin qui.
let prompting: Promise<void> = Promise.resolve()
function prompted<T>(work: () => Promise<T>): Promise<T> {
  const done = work()
  const before = prompting
  prompting = done.then(
    () => before,
    () => before,
  )
  return done
}

// Senza focus e senza closeOnEscape (§12).
function openDebug($: EngineInterface) {
  return $.ui.open({ id: DEBUG_PANE, title: DEBUG_TITLE })
}

// L'ascoltatore del log (§1): ogni evento della sessione aperta entra nella lista. Non lancia mai e non si aspetta.
function inspect($: EngineInterface, cur: Current, row: LogRow) {
  if (current !== cur) return
  addDebug(cur.events, row)
  if (inspecting && redrawsDebug(row)) redraw($)
  if (cur.config.debug_panel === 'auto' && opensDebug(row.event)) void openDebugAlone($, cur)
}

// L'apertura da sola (§12, debug_panel auto), una per sessione. Se un controllo la ferma (hindsight-domande aperto, nessuna
// superficie, un prompt nuovo, un errore) riprova l'evento di area dopo. Aspetta prima i prompt in corso: un $.ui.open
// nato in un prompt.submit ancora in corso vale come chiesto dalla persona, anche da un timer avviato lì o dal $ di un
// altro gestore (provato dal vivo, 2.1.358), quindi si collocherebbe a ogni larghezza e porterebbe la soglia a 110 colonne
// (ADR 0008); e la domanda del recall vive lì dentro, quindi l'Inspector non la copre. I comandi non serve aspettarli: un
// evento nato prima, o in classic.SessionStart di /clear e /compact, non conta come chiesto (provato dal vivo). I controlli
// e l'apertura stanno nella coda delle aperture di hindsight-domande, così un pannello delle domande in arrivo si vede.
// Non lancia mai.
async function openDebugAlone($: EngineInterface, cur: Current) {
  const wanted = () => current === cur && !inspecting && !cur.debugDone
  if (!wanted()) return
  const seen = prompting
  await seen
  await painted(async () => {
    if (!wanted() || (await $.session.surfaces()).length === 0) return
    // La chiusura della persona prima di un reload: la mod nuova la sa solo dallo store.
    if ((await ports($).store.get(debugClosedKey(cur.id))) === true) cur.debugDone = true
    const questioned = (await $.ui.panes()).some(p => p.id === QUESTIONS_PANE)
    if (questioned || !wanted() || prompting !== seen) return
    await openDebug($)
    cur.debugDone = true
  }).catch(e => uiError(cur, 'open', e))
}

// La chiusura della persona dell'Inspector (§12, §14): la chiave nello stato di sessione, così la mod non lo riapre da sola
// nemmeno dopo un reload. Dopo un reload apre la sessione come fa una pressione (entered), ma non una sessione che
// session.end ha già chiuso. Se lo store rifiuta, la chiusura resta in memoria (debugDone) e il rifiuto va in ui_error.
// Non lancia mai.
async function debugClosed($: EngineInterface) {
  try {
    const opened = await entered($, await $.session.id())
    if (!opened) return
    if ('error' in opened) throw opened.error
    const cur = opened.cur
    if (!cur) return
    cur.debugDone = true
    await keep(cur, DEBUG_CLOSED, true)
  } catch (err) {
    uiError(current, 'close', err)
  }
}

// Impostazioni (§13): il pannello con le chiavi della mod in schede. Il comando non è /hindsight: Claude Code lo rifiuta
// quando una skill si chiama così, come trinity:hindsight.
const SETTINGS_PANE = 'hindsight-impostazioni'
const SETTINGS_COMMAND = 'hindsight-impostazioni'

// L'ultima scheda scelta con un clic, con la sua sessione, in memoria del modulo: vale più della chiave nello store, così
// il clic risponde subito e anche con lo store che rifiuta. Dopo un reload vale la chiave.
let picked: { id: string; tab: string } | undefined

// Il clic su una scheda (§13, §14): il disegno nuovo parte subito, poi la chiave nello stato della sessione id, quella del
// disegno, che dopo un reload si apre come a ogni pressione. Un disegno rimasto da un'altra sessione (/clear) non scrive
// in quella nuova. Un errore va in ui_error con where press. Non lancia mai.
async function pickTab($: EngineInterface, id: string, tab: string) {
  picked = { id, tab }
  redraw($)
  try {
    const opened = await entered($, id)
    if (!opened) return
    if ('error' in opened) throw opened.error
    if (opened.cur?.id === id) await keep(opened.cur, TAB, tab)
  } catch (err) {
    uiError(current, 'press', err)
  }
}

// I comandi della mod (§3), al primo evento dopo ogni caricamento. Un rifiuto va in ui_error e l'evento dopo riprova.
let commanded = false
async function commands($: EngineInterface, cur: Current | undefined) {
  if (commanded) return
  commanded = true
  try {
    await $.command.register({ name: QUESTIONS_COMMAND, description: 'Domande aperte della memoria Hindsight' })
    await $.command.register({ name: DEBUG_COMMAND, description: 'Eventi di debug della memoria Hindsight' })
    await $.command.register({ name: SETTINGS_COMMAND, description: 'Impostazioni della memoria Hindsight' })
  } catch (e) {
    commanded = false
    uiError(cur, 'command', e)
  }
}

// Retain a fine turno (spec/retain/spec.md §3): la parte veloce gira prima di next(e), fuori dalla coda, così la
// finestra è quella di questo turno anche se la persona manda subito un altro prompt. Solo nel loop principale di una
// sessione interattiva; con off niente, nemmeno il log. Restituisce la finestra con la config del turno quando il gate
// parte, altrimenti null. Non lancia mai.
async function retainOn($: EngineInterface, e: TurnCompleteInput, cur: Current): Promise<{ cfg: Config; window: RetainGate } | null> {
  try {
    const cfg = cur.config
    if (cfg.retain_mode === 'off' || e.agentId !== undefined || (await $.session.surfaces()).length === 0) return null
    const window = await retainTurn({ messages: () => $.session.messages(), state: cur.state, log: retainLog(cur) }, cfg, cur.id, e)
    return window && { cfg, window }
  } catch {
    // il retain non rompe mai il turno
    return null
  }
}

// Lavoro staccato del retain (§3), dopo next(e) e senza await: candidati, gate e Jev, contatore e avviso, decisione e
// POST. Un gate in volo non si ferma per un turno nuovo (ADR 0010); fuori dalla coda, così una richiesta lenta non ferma
// gli eventi dopo. Lo stato chiuso da /clear o session.end rifiuta il decremento, e l'avviso, come gli eventi, esce solo
// se la sessione è ancora aperta: mai una riga nella sessione nuova. La POST invece parte anche a sessione chiusa, e il
// marker di una POST fallita si scrive lo stesso: è di tutti i progetti (decisione dell'utente su ICH-256). Non lancia mai.
async function retainGateOn($: EngineInterface, cur: Current, cfg: Config, window: RetainGate) {
  const log = retainLog(cur)
  try {
    const { http, clock, session, store } = ports($)
    const notArrived = (msg: string) => logMarker(cur, recordRetainNotArrived({ store, clock, session }, cfg, msg))
    await retainGate({ http, clock, session, state: cur.state, ui: retainUi($, cur), log, notArrived, id: () => crypto.randomUUID() }, cfg, cur.id, window)
  } catch (e) {
    // il lavoro staccato non lascia promesse rifiutate (§3)
    log({ name: 'retain_error', fields: { session: cur.id.slice(0, 8), mode: cfg.retain_mode, error: e instanceof Error ? e.message : String(e), where: 'gate' } })
  }
}

// Nuovo disegno della fascia del failcheck (§8), del pannello delle domande e dell'Inspector. Non lancia mai: senza
// superficie non c'è niente da disegnare.
function redraw($: EngineInterface) {
  try {
    $.ui.invalidate('ui.render')
  } catch {
    // niente da disegnare
  }
}

// Una riga di pezzi come Text, nel pannello e nella fascia: grassetto e testo secondario (dim, §3) in Text annidati. Una
// riga vuota con uno spazio: un Text vuoto non occupa una riga.
function partsText(Text: ElementConstructor<TextProps>, row: readonly Part[], wrap: TextProps['wrap']) {
  return Text({ wrap, children: row.length === 0 ? ' ' : row.map(p => (p.bold || p.dim ? Text({ bold: p.bold, dimColor: p.dim, children: p.text }) : p.text)) })
}

// Gli avvisi aperti della sessione corrente di Claude Code, anche dopo un reload prima di ogni evento: quelli del
// failcheck (fc) e quello delle domande perse (lost, spec/ui/spec.md §7).
async function bandTexts($: EngineInterface): Promise<{ fc: string[]; lost: string[] }> {
  try {
    const { store } = ports($)
    const id = await $.session.id()
    const [fc, lost] = await Promise.all([band.texts(store, id), lostBand.texts(store, id)])
    return { fc, lost }
  } catch {
    return { fc: [], lost: [] }
  }
}

// «Chiudi»: via tutti gli avvisi aperti, del failcheck e delle domande perse. Un rifiuto della delete va nel log della
// sessione, se è ancora aperta: store_error per il failcheck, ui_error per le domande perse (§15).
async function closeBand($: EngineInterface) {
  try {
    const id = await $.session.id()
    const { store } = ports($)
    const [error, lost] = await Promise.all([band.close(store, id), lostBand.close(store, id)])
    redraw($)
    lostErrors(current?.id === id ? current : undefined, [lost])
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
  lostBand = openBand(LOST_OPEN)
  unrestored = []
  asking = undefined
  painting = Promise.resolve()
  placed = false
  drafts = new Map()
  inspecting = false
  picked = undefined
  prompting = Promise.resolve()
  commanded = false

  on('session.start', async ($, e, next) => {
    const cur = await serial(async () => (await ensure($), current))
    void sweep($, cur, true)
    void commands($, cur)
    return next(e)
  })
  // prompted: l'apertura da sola dell'Inspector aspetta la fine del gestore.
  on('prompt.submit', ($, e, next) => prompted(async () => {
    const session = oneRepo(ports($).session)
    // La sessione aperta da questo evento, letta in coda: se ensure rifiuta resta undefined, mai quella di prima.
    const cur = await serial(async () => (await ensure($, session), current))
    void sweep($, cur)
    // All'avvio della REPL session.start può non arrivare (ICH-573): il primo prompt registra i comandi.
    void commands($, cur)
    if (cur) {
      void failcheckOn($, e, cur, session)
      // In live il prompt aspetta il recall e il blocco va in fondo al context (§3, §13); in shadow next(e) parte subito.
      const cfg = cur.config
      if (cfg.recall_mode === 'live') {
        const block = await recallOn($, e, cur, session, cfg)
        return next(block === null ? e : { ...e, context: [...(e.context ?? []), block] })
      }
      void recallOn($, e, cur, session, cfg)
    }
    return next(e)
  }))
  on('turn.complete', async ($, e, next) => {
    // La sessione aperta da questo evento, letta in coda: un turno dopo session.end non la riapre (undefined).
    const cur = await serial(async () => (await ensure($, undefined, e), current))
    const gate = cur ? await retainOn($, e, cur) : null
    const out = await next(e)
    if (cur && gate) void retainGateOn($, cur, gate.cfg, gate.window)
    return out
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
  // Il solo gestore di session.end della mod (spec/ui/spec.md §11): in end() prima la UI conta le domande perse e scrive
  // ui:lost:, poi la fondamenta svuota il log e cancella le chiavi della sessione; alla fine next(e).
  on('session.end', async ($, e, next) => {
    await endSoon($, e.sessionId)
    return next(e)
  })
  // La riga della mod nella fascia condivisa (ADR 0008, spec/ui/spec.md §7): sempre next(e), e sotto il suo disegno
  // prima la domanda (§8), se il pannello delle domande non è in vista, poi gli avvisi aperti: quelli del failcheck (ADR
  // 0016) e quello delle domande perse (§11).
  // Con un sondaggio di Claude Code la mod cede la fascia; domanda e avvisi ricompaiono dopo. Il modello non li riceve.
  // La fascia non guarda la vista della conversazione (view): le domande sono della sessione.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    if (e.props.hasSurvey) return below
    const [question, texts] = await Promise.all([bandQuestion($), bandTexts($)])
    const noticed = texts.fc.length > 0 || texts.lost.length > 0
    if (!question && !noticed) return below
    const { Box, Text, Button } = $.ui.resolve(e)
    const children = [below]
    if (question) {
      const { view, sessionId, attempt, drawn } = question
      // Sì senza context: nella fascia il campo non c'è, e la riga del context dice cosa salva (§6, §9).
      const answer = (a: 'yes' | 'no') => () => void answerOn($, sessionId, view.id, attempt, drawn, a)
      // Quattro righe, ognuna tagliata in fondo dentro bodyColumns (§8).
      const rows = view.rows.map(row => partsText(Text, row, 'truncate-end'))
      const buttons = Box({
        flexDirection: 'row',
        children: [
          Button({ key: 'band-yes', label: 'Sì', hotkey: 's', onPress: answer('yes') }),
          Button({ key: 'band-no', label: 'No', hotkey: 'n', onPress: answer('no') }),
          // La pressione aspetta l'apertura: un $.ui.open fuori dalla pressione non vale come apertura della persona.
          Button({ key: 'band-open', label: 'Apri il pannello', hotkey: 'p', onPress: () => openAsked($) }),
        ],
      })
      children.push(Box({ key: 'question', flexDirection: 'column', width: e.props.bodyColumns, children: [...rows, buttons] }))
    }
    if (noticed) {
      // Un solo blocco e un solo «Chiudi»: gli avvisi del failcheck, una riga vuota, l'avviso delle domande perse (§7).
      const gap: Part[][] = texts.fc.length > 0 && texts.lost.length > 0 ? [[]] : []
      const rows = [...bandRows(texts.fc), ...gap, ...lostRows(texts.lost)].map(row => partsText(Text, row, 'wrap'))
      const close = Button({ key: 'fc-close', label: 'Chiudi', hotkey: 'c', onPress: () => void closeBand($) })
      children.push(Box({ key: 'fc', flexDirection: 'column', width: e.props.bodyColumns, children: [...rows, close] }))
    }
    return Box({ flexDirection: 'column', children })
  })
  // Pannello della domanda del recall (§12). Fuori dall'attesa, o dopo la risposta, il disegno è quello di next(e).
  on('ui.render', { component: 'Pane', requestId: RECALL_PANE }, ($, e, next) => {
    const cur = asking
    if (!cur || cur.answer) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const answer = (a: ConsentAnswer) => () => void (cur.answer ??= a)
    return Box({
      flexDirection: 'column',
      children: [
        Text({ bold: true, children: PANE_TITLE }),
        Text({ wrap: 'wrap', children: 'Ho delle memorie che potrebbero essere utili, le vuoi usare?' }),
        ...cur.memories.map(m => Text({ wrap: 'wrap', children: line(m) })),
        Text({ wrap: 'wrap', dimColor: true, children: 'Senza risposta entro 60 s il prompt parte senza memorie.' }),
        Box({
          flexDirection: 'row',
          children: [
            Button({ key: 'recall-yes', label: 'Sì', hotkey: 's', onPress: answer('yes') }),
            Button({ key: 'recall-no', label: 'No', hotkey: 'n', onPress: answer('no') }),
          ],
        }),
      ],
    })
  })
  // La crocetta o Esc (closeOnEscape) valgono No; la chiusura della mod (plugin) non cambia niente. Con unload gli hook
  // della mod non girano: l'attesa finisce perché le chiamate $ rifiutano.
  on('ui.close', { id: RECALL_PANE }, (_, e, next) => {
    if (e.origin.kind === 'person' && asking) asking.answer ??= 'no'
    return next(e)
  })
  // Chiusura della persona di hindsight-domande (crocetta, Ctrl+X X; §4, §7): vale «dopo» (D3). Nessuna risposta, la
  // domanda resta nello store, la mod non riapre il pannello da sola (repaint), e la fascia, ridisegnata dopo la
  // chiusura, mostra la domanda. La chiusura della mod passa da closePane, che fa lo stesso: nel kit questo gestore non
  // gira per una chiusura chiesta dal $ di un disegno (una pressione nel pannello).
  on('ui.close', { id: QUESTIONS_PANE }, async ($, e, next) => {
    const out = await next(e)
    if (e.origin.kind === 'person') {
      placed = false
      redraw($)
    }
    return out
  })
  // Pannello delle domande di salvataggio e di ritiro (spec/ui/spec.md §3, §5): la prima della fila, letta dallo store a
  // ogni disegno, anche dopo un reload. Stesso titolo e stessi bottoni del pannello del recall. Senza domande, o con un
  // errore (ui_error), il disegno è quello di next(e).
  on('ui.render', { component: 'Pane', requestId: QUESTIONS_PANE }, async ($, e, next) => {
    // Claude Code disegna solo un pannello collocato: al passaggio la fascia si ridisegna e lascia la domanda (§7). Solo
    // al passaggio, perché il ridisegno chiede anche questo disegno.
    if (!placed) {
      placed = true
      redraw($)
    }
    try {
      // I tentativi si leggono prima dello store: se una risposta toglie o rimette la domanda durante la lettura, questo
      // disegno porta il numero vecchio e il suo bottone non risponde su un contenuto che la persona non vede (§9).
      const seen = new Map(current?.tries)
      const { id, open } = await questions($)
      const view = questionView(open)
      if (!view) return next(e)
      const { Box, Text, Button, Input } = $.ui.resolve(e)
      const attempt = seen.get(view.id) ?? 0
      const drawn = open.map(q => q.id)
      // Il campo del context (§2, §6), tranne su mobile: un'app mobile che non ha nominato Input riceve un Box vuoto e
      // l'hook non lo sa (tipi 2.1.335), quindi lì il context resta testo e Sì salva con il context della domanda.
      const field = e.surface === 'mobile' ? undefined : view.context
      // Il testo nel campo di questo disegno: la bozza al disegno, poi quello che la persona scrive qui. Sì lo legge alla
      // pressione, così una bozza scritta su un'altra superficie non parte da un campo che mostra ancora il context;
      // un disegno nuovo la mostra e la manda (review di ICH-261, #3).
      let shown = drafts.get(view.id)
      const keep = (value: string) => {
        shown = value
        drafts.set(view.id, value)
      }
      const typed = () => (field === undefined ? undefined : fieldContext(shown, field))
      const answer = (a: 'yes' | 'no') => () => void answerOn($, id, view.id, attempt, drawn, a, a === 'yes' ? typed() : undefined)
      return Box({
        flexDirection: 'column',
        children: [
          Text({ bold: true, children: PANE_TITLE }),
          ...view.rows.map(row =>
            field !== undefined && row[0]?.field
              ? Input({
                  key: 'context',
                  label: FIELD_LABEL,
                  value: shown ?? field,
                  onInput: keep,
                  onSubmit: value => {
                    keep(value)
                    void focusYes($).catch(err => uiError(current, 'focus', err))
                  },
                })
              : partsText(Text, row, 'wrap'),
          ),
          Box({
            flexDirection: 'row',
            children: [
              Button({ key: 'question-yes', label: 'Sì', hotkey: 's', onPress: answer('yes') }),
              Button({ key: 'question-no', label: 'No', hotkey: 'n', onPress: answer('no') }),
            ],
          }),
          Text({ wrap: 'wrap', dimColor: true, children: QUESTIONS_FOOTER }),
        ],
      })
    } catch (err) {
      uiError(current, 'render', err)
      return next(e)
    }
  })
  // /hindsight-domande (§3, §4): lo chiede la persona, quindi il pannello si apre con il focus e a ogni larghezza. Senza
  // superfici e senza domande nessun pannello. Un'apertura rifiutata va in ui_error e il comando risponde lo stesso; con
  // una lettura dello store rifiutata risponde che le domande non sono state lette, e scrive ui_error.
  // Lettura e apertura stanno nella coda delle riletture: la chiusura per un'ultima risposta arrivata insieme al
  // comando viene dopo l'apertura, e non resta un pannello vuoto.
  on('command.run', { command: QUESTIONS_COMMAND }, async ($, e, next) => {
    try {
      // isTextDisplayOnly: la risposta è per la persona e resta fuori dalle richieste al modello (ADR 0006).
      if ((await $.session.surfaces()).length === 0) return { text: NO_SURFACE, isTextDisplayOnly: true }
      const n = await painted(async () => {
        const { open, complete } = await questions($)
        // Senza una lettura completa non c'è un conteggio da dare, e nessun pannello.
        if (!complete) return null
        if (open.length > 0) await openPane($, true).catch(err => uiError(current, 'open', err))
        return open.length
      })
      if (n === null) {
        uiError(current, 'command', new Error(INCOMPLETE))
        return { text: QUESTIONS_UNREAD, isTextDisplayOnly: true }
      }
      return { text: questionsReply(n), isTextDisplayOnly: true }
    } catch (err) {
      uiError(current, 'command', err)
      return next(e)
    }
  })
  // Inspector (§12): gli eventi della sessione corrente di Claude Code, dal più recente. Dopo /clear, finché la mod non ha
  // chiuso la sessione lasciata, l'id non è il suo e la lista è vuota.
  on('ui.render', { component: 'Pane', requestId: DEBUG_PANE }, async ($, e, next) => {
    inspecting = true
    try {
      const id = await $.session.id()
      const rows = current?.id === id ? current.events : []
      const { Box, Text, Code } = $.ui.resolve(e)
      return Box({
        flexDirection: 'column',
        children: [
          Text({ bold: true, children: PANE_TITLE }),
          ...(rows.length === 0
            ? [Text({ children: DEBUG_EMPTY })]
            : rows.map(debugView).flatMap(v => [Text({ bold: true, children: v.title }), Code({ source: v.source, language: 'json' })])),
        ],
      })
    } catch (err) {
      uiError(current, 'render', err)
      return next(e)
    }
  })
  // La chiusura della persona vale subito in memoria, prima di next(e): un evento che arriva intanto non lo riapre.
  on('ui.close', { id: DEBUG_PANE }, async ($, e, next) => {
    const person = e.origin.kind === 'person'
    if (person && current) current.debugDone = true
    const out = await next(e)
    inspecting = false
    if (person) void debugClosed($)
    return out
  })
  // /hindsight-debug (§3): lo chiede la persona, quindi il pannello si apre a ogni larghezza, ma senza focus (§12).
  on('command.run', { command: DEBUG_COMMAND }, async ($, e, next) => {
    let where = 'command'
    try {
      // isTextDisplayOnly: la risposta è per la persona e resta fuori dalle richieste al modello (ADR 0006).
      if ((await $.session.surfaces()).length === 0) return { text: NO_SURFACE, isTextDisplayOnly: true }
      where = 'open'
      await openDebug($)
      return { text: DEBUG_OPENED, isTextDisplayOnly: true }
    } catch (err) {
      uiError(current, where, err)
      return next(e)
    }
  })
  // Pannello delle impostazioni (§13), in sola lettura. I valori del file del progetto sono quelli che la mod usa; dopo un
  // reload, prima di ogni evento, il disegno legge il file da sé. Con la sola lettura della scheda rifiutata il pannello
  // apre Funzioni. picked si legge dopo le attese: un disegno partito prima di un clic non riporta la scheda di prima. Gli
  // errori hanno where render: con un altro where, a Inspector aperto, errore e disegno girerebbero all'infinito
  // (redrawsDebug).
  on('ui.render', { component: 'Pane', requestId: SETTINGS_PANE }, async ($, e, next) => {
    try {
      const id = await $.session.id()
      const { fs, session, store } = ports($)
      const cur = current?.id === id ? current : undefined
      const [rows, project, saved] = await Promise.all([
        $.config.list(),
        cur ? cur.project : projectFileReader()(fs, session, true).then(file => file?.values),
        store.get(tabKey(id)).catch(err => uiError(current, 'render', err)),
      ])
      const view = settingsView({ rows, options, project, tab: picked?.id === id ? picked.tab : saved, mobile: e.surface === 'mobile' })
      const { Box, Text, Button } = $.ui.resolve(e)
      const tabs = view.tabs.map(tab => {
        const onPress = () => void pickTab($, id, tab)
        if (tab !== view.tab) return Button({ key: `tab-${tab}`, label: tab, onPress })
        const label = `▸ ${tab}`
        return Button({ key: `tab-${tab}`, label, children: Text({ bold: true, children: label }), onPress })
      })
      return Box({
        flexDirection: 'column',
        children: [
          Text({ bold: true, children: PANE_TITLE }),
          Box({ flexDirection: 'row', flexWrap: 'wrap', width: e.props.bodyColumns, children: tabs }),
          ...view.lines.map(line => partsText(Text, line.parts, line.cut ? 'truncate-end' : 'wrap')),
        ],
      })
    } catch (err) {
      uiError(current, 'render', err)
      return next(e)
    }
  })
  // /hindsight-impostazioni (§3): lo chiede la persona, quindi il pannello si apre a ogni larghezza, e con il focus: Tab e
  // Invio scelgono la scheda.
  on('command.run', { command: SETTINGS_COMMAND }, async ($, e, next) => {
    let where = 'command'
    try {
      // isTextDisplayOnly: la risposta è per la persona e resta fuori dalle richieste al modello (ADR 0006).
      if ((await $.session.surfaces()).length === 0) return { text: NO_SURFACE, isTextDisplayOnly: true }
      where = 'open'
      await $.ui.open({ id: SETTINGS_PANE, title: SETTINGS_TITLE, focus: true })
      return { text: SETTINGS_OPENED, isTextDisplayOnly: true }
    } catch (err) {
      uiError(current, where, err)
      return next(e)
    }
  })
  // Guardia di /exit (§11): la risposta senza next(e) tiene aperta la sessione (spike ICH-191 §7), ed è solo per la
  // persona, come quelle dei comandi della mod (ADR 0006).
  on('command.run', { command: EXIT_COMMAND }, async ($, e, next) => {
    const n = await exitGuard($)
    return n === undefined ? next(e) : { text: exitReply(n), isTextDisplayOnly: true }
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
