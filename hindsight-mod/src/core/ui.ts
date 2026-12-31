import type { StorePort } from '../ports/ports'
import type { LogRow } from './debug-log'
import { strip } from './knowledge-page'
import { ellipsize, LABELS, type OpenQuestion, type Question } from './retain-questions'
import { endLife, failure, lifeOf, readVersioned, type StoreFailure, type StoreResult } from './session-state'

// Interfaccia della mod (spec/ui/spec.md §3, §5): cosa disegnare dalle domande aperte, senza $. Il modulo di hook
// traduce le righe in elementi e ci mette i bottoni.

// Stile comune (§3): la prima riga in grassetto di ogni pannello, e il title di $.ui.open per le domande e per il recall.
export const PANE_TITLE = 'Hindsight'
export const NO_SURFACE = 'nessuna interfaccia in questa sessione.'
export const QUESTIONS_FOOTER = 'Le domande senza risposta si scartano a fine sessione.'

// Un pezzo di riga: dim è il testo secondario (§3); field segna la riga del context, che il modulo di hook disegna come
// campo dove la superficie lo ha (§6). Una riga vuota è una lista senza pezzi, come nella fascia.
export type Part = { text: string; bold?: boolean; dim?: boolean; field?: true }
// id: la domanda disegnata, quella a cui rispondono Sì e No. rows: le righe sopra i bottoni, senza il titolo. context:
// per una domanda di salvataggio, il suo context su una riga, il valore del campo finché la persona non scrive (§6).
export type QuestionView = { id: string; rows: Part[][]; context?: string }

// La label del campo del context (§6), e l'inizio della riga dove il context è testo (§5, §8). Sul terminale Claude Code
// aggiunge «: » dopo la label (dal vivo, ICH-662): così il campo si legge come la riga di testo.
export const FIELD_LABEL = 'Context'
export const CONTEXT_LABEL = `${FIELD_LABEL}: `

// Il context su una riga (decisione A4 su ICH-260): gli a capo interni diventano uno spazio solo sullo schermo.
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ')

// Il context che Sì manda dal campo (§6, decisione dell'utente del 2026-12-04 su ICH-261): il testo della persona su
// una riga. Senza bozza, o con il testo che su una riga e senza spazi ai bordi è il context della domanda, niente: Sì
// salva come senza campo, con il context intero della domanda e la sua etichetta. Gli spazi ai bordi non contano
// perché li toglie anche il retain (review di ICH-261, #2). context: quello della vista, già su una riga.
export function fieldContext(typed: string | undefined, context: string): string | undefined {
  if (typed === undefined) return undefined
  const text = oneLine(typed)
  return strip(text) === strip(context) ? undefined : text
}

// La domanda, uguale nel pannello e nella fascia (§5, §8): il ritiro al singolare o al plurale.
const ask = (q: Question) =>
  q.kind === 'save' ? 'Vuoi che salvi questa memoria?' : q.memories.length > 1 ? 'Ritiro le memorie contraddette?' : 'Ritiro la memoria contraddetta?'
const memoryRow = (m: { text: string; bank: string }): Part[] => [{ text: `«${ellipsize(m.text)}» (bank ${m.bank})` }]

// La prima domanda della fila (§5), che openQuestions dà già in ordine; undefined senza domande. «(1 di N)» solo con
// più domande. L'etichetta del context solo se non viene dal gate.
export function questionView(open: readonly OpenQuestion[]): QuestionView | undefined {
  const first = open[0]
  if (!first) return undefined
  const q = first.question
  const head: Part[] = [{ text: ask(q), bold: true }, ...(open.length > 1 ? [{ text: ` (1 di ${open.length})`, dim: true }] : [])]
  if (q.kind === 'invalidate') return { id: first.id, rows: [head, ...q.memories.map(memoryRow), [{ text: `Motivo: ${q.reason}`, dim: true }], []] }
  const context = oneLine(q.context)
  return {
    id: first.id,
    rows: [
      head,
      [{ text: q.preview }],
      [],
      [{ text: `${CONTEXT_LABEL}${context}`, dim: true, field: true }],
      ...(q.contextSource === 'gate' ? [] : [[{ text: LABELS[q.contextSource], dim: true }]]),
      [],
    ],
    context,
  }
}

// La domanda nella fascia (§7, §8): la prima della fila, solo se il pannello non è in vista (inView: hindsight-domande
// collocato in $.ui.panes()). Tre righe di testo sopra i bottoni: il titolo con «Hindsight» in grassetto e « · 1 di N»
// solo con più domande; la preview, o la prima memoria del ritiro; in dim il context con l'etichetta (non per il gate),
// che dice cosa salva Sì perché nella fascia il campo non c'è, o il motivo del ritiro.
export function bandView(open: readonly OpenQuestion[], inView: boolean): QuestionView | undefined {
  const first = open[0]
  if (!first || inView) return undefined
  const q = first.question
  const title: Part[] = [{ text: PANE_TITLE, bold: true }, { text: `${open.length > 1 ? ` · 1 di ${open.length}` : ''} — ${ask(q)}` }]
  // Ogni riga su una riga, come il context: un a capo nella preview o nella memoria allungherebbe la fascia (review #2).
  if (q.kind === 'invalidate') return { id: first.id, rows: [title, ...q.memories.slice(0, 1).map(m => memoryRow({ ...m, text: oneLine(m.text) })), [{ text: `Motivo: ${q.reason}`, dim: true }]] }
  const label = q.contextSource === 'gate' ? '' : ` (${LABELS[q.contextSource]})`
  return { id: first.id, rows: [title, [{ text: oneLine(q.preview) }], [{ text: `${CONTEXT_LABEL}${oneLine(q.context)}${label}`, dim: true }]] }
}

// La risposta di /hindsight-domande (§3): Claude Code ci mette davanti il nome della mod.
export const questionsReply = (n: number) => (n === 0 ? 'nessuna domanda aperta.' : n === 1 ? '1 domanda aperta.' : `${n} domande aperte.`)
// La risposta quando lo store rifiuta una lettura e non c'è un conteggio da dare (decisione dell'utente del 2026-12-03).
export const QUESTIONS_UNREAD = 'domande non lette: riprova.'

// La riga di stato (§10, ADR 0007): solo il numero delle domande aperte; a 0 undefined, e la riga sparisce (D2).
export const statusLine = (n: number) => (n === 0 ? undefined : n === 1 ? 'Hindsight: 1 domanda aperta' : `Hindsight: ${n} domande aperte`)

// L'ultimo avviso della guardia di /exit (§11, §14): il nome per lo stato di sessione e la chiave nello store.
export const EXIT = 'ui:exit'
export const exitKey = (id: string) => `s:${id}:${EXIT}`

// La regola di /exit (§11, ADR 0007): l'uscita si ferma se c'è una domanda aperta che l'ultimo avviso non ha mostrato.
// warned: il valore di exitKey, gli id delle domande aperte all'ultimo avviso; assente o non un elenco vale come
// nessun avviso. Restituisce gli id da salvare quando l'uscita si ferma, altrimenti undefined. Gli id e non il
// createdAt più recente (decisione dell'utente del 2026-12-04, review di ICH-263): il ritiro dello stesso turno ha il
// createdAt del salvataggio, e scritto dopo l'avviso non sarebbe più recente. Una domanda rimessa dopo una richiesta
// fallita tiene il suo id: non ferma di nuovo. Della domanda serve solo l'id: il conteggio a session.end ha solo quello.
export function exitStop(open: readonly { id: string }[], warned: unknown): string[] | undefined {
  const shown = new Set<unknown>(Array.isArray(warned) ? warned : [])
  return open.some(q => !shown.has(q.id)) ? open.map(q => q.id) : undefined
}

// La risposta della guardia quando ferma /exit (§11): Claude Code ci mette davanti il nome della mod.
export const exitReply = (n: number) =>
  n === 1
    ? '1 domanda aperta. Se esci, viene scartata: rispondi nel pannello, oppure ripeti /exit per uscire.'
    : `${n} domande aperte. Se esci, vengono scartate: rispondi nel pannello, oppure ripeti /exit per uscire.`

// Inspector (§12, ADR 0009): gli ultimi eventi del log di debug della sessione, già redatti (ADR 0013), nel pannello.
export const DEBUG_TITLE = `${PANE_TITLE} · debug`
export const DEBUG_OPENED = 'debug aperto.'
export const DEBUG_EMPTY = 'Nessun evento in questa sessione.'
// La chiusura della persona (§14): il nome per lo stato di sessione e la chiave nello store.
export const DEBUG_CLOSED = 'ui:debug-closed'
export const debugClosedKey = (id: string) => `s:${id}:${DEBUG_CLOSED}`

// La lista del pannello, dal più recente: un evento nuovo va in testa, e oltre DEBUG_MAX escono i più vecchi.
const DEBUG_MAX = 100
export function addDebug(rows: LogRow[], row: LogRow): void {
  rows.unshift(row)
  rows.splice(DEBUG_MAX)
}

// Un evento nel pannello: il titolo con l'ora UTC, e gli altri campi come JSON. Un carattere di controllo fa rifiutare a
// Claude Code l'intero disegno (provato nel kit 2.1.358), e JSON.stringify lascia in chiaro quelli da \x7f a \x9f.
export const debugView = ({ ts, event, ...fields }: LogRow) => ({
  title: `${ts.slice(11, 19)} ${event}`,
  source: JSON.stringify(fields, null, 2).replace(/[\x7f-\x9f]/g, c => `\\u00${c.charCodeAt(0).toString(16)}`),
})

// Con debug_panel auto il pannello si apre da solo per un evento di recall, retain (invalidate_* compresi), knowledge
// page o failcheck.
export const opensDebug = (event: string) => /^(recall|retain|invalidate|knowledge_page|failcheck)(_|$)/.test(event)

// Gli errori che scrive un disegno (la fascia, un pannello, la lettura delle domande che fanno) entrano nella lista ma
// non chiedono un altro disegno: con lo store che rifiuta, evento e ridisegno girerebbero all'infinito.
export const redrawsDebug = (row: LogRow) => !(row.event === 'ui_error' && row.where === 'render') && !(row.event === 'retain_error' && row.where === 'questions')

// Domande perse (§11, §14, ADR 0007): le domande senza risposta si scartano a fine sessione, e una sessione dopo lo
// dice nella fascia. ui:lost:<sessionId>:<life> = { n } non ha il prefisso s:, così resta dopo la fine della sessione e
// dopo la pulizia; LOST_OPEN è il nome, nello stato della sessione che raccoglie, della lista dei testi mostrati nella
// fascia. Le funzioni con lo store non lanciano mai: un rifiuto torna a chi chiama, che lo scrive in ui_error (§15).
export const LOST_OPEN = 'ui:open'
const LOST = 'ui:lost:'
// Una chiave per morte (decisione dell'utente del 2026-12-05, ICH-650): life è il seenAt della scheda della sessione
// morta o finita, che dice quale vita dell'id conta. Senza scheda (sessione orfana) la chiave è ui:lost:<sessionId>.
export const lostKey = (id: string, life?: number) => (life === undefined ? `${LOST}${id}` : `${LOST}${id}:${life}`)

export const lostText = (n: number) =>
  n === 1
    ? 'Hindsight: 1 domanda senza risposta scartata: la sua sessione si è chiusa prima della risposta (Ctrl+C, /clear, terminale chiuso o crash).'
    : `Hindsight: ${n} domande senza risposta scartate: la loro sessione si è chiusa prima della risposta (Ctrl+C, /clear, terminale chiuso o crash).`

// Le righe dell'avviso nella fascia (§7): una per testo, con una riga vuota fra due testi; solo «Hindsight» in
// grassetto, come nei titoli della fascia (§3).
export function lostRows(texts: readonly string[]): Part[][] {
  return texts.flatMap((t, i) => [
    ...(i > 0 ? [[]] : []),
    t.startsWith(PANE_TITLE) ? [{ text: PANE_TITLE, bold: true }, { text: t.slice(PANE_TITLE.length) }] : [{ text: t }],
  ])
}

// Il valore di una chiave ui:lost:; un valore di un'altra forma conta 0.
const lostCount = (v: unknown): number => {
  const n = typeof v === 'object' && v !== null ? (v as { n?: unknown }).n : undefined
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : 0
}

type Stop = () => boolean | Promise<boolean>

// I giri di raiseLost, il primo incluso (ADR 0036, regola 2).
const LOST_TURNS = 3

// La sola regola di scrittura delle domande perse (ICH-650): scrive { n } sotto key solo se il conteggio presente è
// più piccolo. La chiave è di una morte, quindi un conteggio già presente è della stessa morte, contato da un altro
// processo o prima di una pulizia rimasta a metà: il più grande è quello giusto, e la somma conterebbe due volte. Una
// lettura rifiutata torna come rifiuto: una scrittura alla cieca può mettere un numero più piccolo sopra uno più
// grande.
// La scrittura è condizionale (ADR 0036, ICH-677): passa solo se la chiave è ancora alla versione letta, anche per una
// chiave letta assente. Se non passa, un altro processo ha scritto la chiave in mezzo (o è un falso conflitto): la mod
// rilegge e rifà il confronto, al massimo LOST_TURNS giri in tutto; al terzo conflitto è un rifiuto, come una set
// rifiutata. Un rifiuto dello store ferma subito i giri.
// stop: vero dopo la scadenza di session.end. raiseLost lo chiede prima di ogni chiamata allo store, in ogni giro: da
// lì niente lettura, niente scrittura e nessun altro giro, e nessun rifiuto, perché la scadenza non lo è.
async function raiseLost(store: StorePort, key: string, n: number, stop: Stop = () => false): Promise<StoreFailure | undefined> {
  for (let turn = 0; turn < LOST_TURNS; turn++) {
    if (await stop()) return undefined
    const read = await readVersioned(store, key)
    if ('error' in read) return read
    if (lostCount(read.value) >= n || (await stop())) return undefined
    try {
      if (await store.setIf(key, { n }, read.version)) return undefined
    } catch (e) {
      return failure('set', key, e)
    }
  }
  return failure('set', key, new Error(`chiave cambiata ${LOST_TURNS} volte`))
}

// recordLostQuestions (§1, §11): le domande di una sessione morta, contate dalla pulizia della fondamenta, sotto la
// chiave della sua morte (life, il seenAt della scheda morta). Con n maggiore di 0 scrive la chiave (raiseLost); con 0
// niente. Un rifiuto vale come conteggio non salvato: le chiavi della sessione morta restano, e la ricerca dopo riprova.
// Alla nascita dello stesso id la pulizia va avanti lo stesso e riprova dopo le delete (sweepKeys con force, ICH-653).
export async function recordLost(store: StorePort, sessionId: string, n: number, life?: number): Promise<StoreFailure | undefined> {
  return n > 0 ? raiseLost(store, lostKey(sessionId, life), n) : undefined
}

// Il conteggio a session.end (§11), prima che la fondamenta cancelli le chiavi della sessione: se almeno una domanda
// aperta non era nell'ultimo avviso di /exit (exitStop), scrive la chiave della morte (lostKey) con tutte le domande
// aperte. Conta le chiavi s:<sessionId>:q:, come la pulizia delle sessioni morte, senza leggere le domande. Un avviso di
// /exit che non si legge vale come nessun avviso: una ripetizione costa meno di un avviso perso.
// La chiave è quella della morte che la ricerca delle sessioni morte darebbe a questa vita (ICH-650): il seenAt della
// scheda com'è nello store, letto dopo seal(). Così una pulizia della nascita rimasta a metà (claude --resume dopo un
// crash) e questo conteggio scrivono la stessa chiave, e le domande del processo morto non si contano due volte.
// stop: vero dopo la scadenza di session.end; il conteggio lo chiede prima di ogni chiamata allo store, e da lì non ne
// avvia altre (review di ICH-264, #3; seconda review, #4). Prima delle chiamate sulla chiave ui:lost: lo chiede
// raiseLost, anche nei giri ripetuti.
// unsaved: lo store ha rifiutato keys, la lettura della scheda o la lettura o la scrittura della chiave (anche con tre
// conflitti di seguito, raiseLost), e le domande non hanno un conteggio: chi chiama non cancella le chiavi della
// sessione, così le trova la ricerca delle sessioni morte (review #1; ICH-650 per le letture).
// now: l'ora della fine. Con now, quando keys o la chiave ui:lost: rifiutano, la scheda si segna morta (endLife,
// ICH-653): un claude --resume entro DEAD_MS conta le domande della vita finita invece di riusarle, e la ricerca di
// un'altra sessione le trova subito. Non dopo una lettura rifiutata della scheda, che endLife rifarebbe.
export async function lostAtEnd(store: StorePort, sessionId: string, stop: Stop = () => false, now?: number): Promise<{ errors: StoreFailure[]; unsaved: boolean }> {
  const prefix = `s:${sessionId}:q:`
  const errors: StoreFailure[] = []
  const out = (unsaved = false) => ({ errors, unsaved })
  const unsaved = async () => {
    if (now !== undefined && !(await stop())) {
      const refused = await endLife(store, sessionId, now, stop)
      if (refused) errors.push(refused)
    }
    return out(true)
  }
  if (await stop()) return out()
  let open: { id: string }[]
  try {
    open = (await store.keys()).filter(k => k.startsWith(prefix)).map(k => ({ id: k.slice(prefix.length) }))
  } catch (e) {
    errors.push(failure('keys', `${prefix}*`, e))
    return unsaved()
  }
  if (open.length === 0 || (await stop())) return out()
  let warned: unknown
  try {
    warned = await store.get(exitKey(sessionId))
  } catch (e) {
    errors.push(failure('get', exitKey(sessionId), e))
  }
  if (!exitStop(open, warned) || (await stop())) return out()
  const card = await lifeOf(store, sessionId)
  if (card.error) {
    errors.push(card.error)
    return out(true)
  }
  const refused = await raiseLost(store, lostKey(sessionId, card.life), open.length, stop)
  if (!refused) return out()
  errors.push(refused)
  return unsaved()
}

// Un conteggio che la raccolta ha cancellato e deve rimettere nello store, con la sua chiave intera.
export type LostCount = { key: string; n: number }
// Rimette i conteggi nello store con la regola del più grande (raiseLost): un conteggio scritto nel frattempo sotto la
// stessa chiave è della stessa morte. left: quelli che lo store ha rifiutato; chi chiama li tiene e riprova, così un
// rifiuto non perde l'avviso (terza review di ICH-264, #1). Un conteggio 0 (una chiave di un'altra forma, cancellata
// dalla raccolta) non ha niente da rimettere.
export async function restoreLost(store: StorePort, counts: readonly LostCount[]): Promise<{ left: LostCount[]; errors: StoreFailure[] }> {
  const left: LostCount[] = []
  const errors: StoreFailure[] = []
  for (const c of counts) {
    if (!(c.n > 0)) continue
    const refused = await raiseLost(store, c.key, c.n)
    if (refused) {
      errors.push(refused)
      left.push(c)
    }
  }
  return { left, errors }
}

// La raccolta (§11): somma le chiavi ui:lost:, consegna il testo con deliver (la lista LOST_OPEN della sessione che
// raccoglie) e solo dopo cancella le chiavi lette: un errore ripete l'avviso, non lo perde. Una chiave che non si legge
// resta per la raccolta dopo; una chiave con un valore di un'altra forma si cancella senza contare. sessions e n
// dicono cosa è entrato nella fascia: 0 senza chiavi o con la consegna rifiutata.
// alive: la sessione che raccoglie è ancora aperta. Se finisce dopo la consegna, la sua lista va via con le sue chiavi,
// forse prima di un disegno (review di ICH-264, #4): da lì la raccolta non avvia altre delete, e rimette nello store le
// sole chiavi che ha cancellato (seconda review, #2; restoreLost). La sessione dopo le raccoglie di nuovo.
// Prima di ogni delete la raccolta rilegge la chiave: un conteggio cambiato dopo la lettura ha dentro domande che
// l'avviso consegnato non conta (la stessa morte contata di nuovo con più domande). La chiave resta, e la raccolta
// dopo la consegna intera: una ripetizione, non un avviso perso. Una morte nuova dello stesso id scrive una chiave
// nuova, che questa raccolta non ha letto e non cancella (ICH-650).
// La rilettura è versionata e la delete condizionale (ADR 0036, ICH-677): se un altro processo scrive la chiave fra la
// rilettura e la delete, la delete non passa e la chiave resta alla raccolta dopo, senza errore. Solo una delete
// passata conta fra le chiavi cancellate, quelle che il ripristino rimette. Una chiave che la rilettura trova assente
// non si cancella: con la versione 0 la delete risponde vero anche senza chiave.
// unrestored: solo a sessione finita, i conteggi cancellati che il ripristino non ha rimesso (restoreLost).
export async function collectLost(store: StorePort, deliver: (text: string) => Promise<StoreResult>, alive: () => boolean = () => true): Promise<{ sessions: number; n: number; errors: StoreFailure[]; unrestored?: LostCount[] }> {
  let keys: string[]
  try {
    keys = (await store.keys()).filter(k => k.startsWith(LOST))
  } catch (e) {
    return { sessions: 0, n: 0, errors: [failure('keys', `${LOST}*`, e)] }
  }
  const errors: StoreFailure[] = []
  const read: LostCount[] = []
  let sessions = 0
  let n = 0
  for (const key of keys) {
    let lost: number
    try {
      lost = lostCount(await store.get(key))
    } catch (e) {
      errors.push(failure('get', key, e))
      continue
    }
    read.push({ key, n: lost })
    if (lost > 0) {
      sessions++
      n += lost
    }
  }
  if (n > 0) {
    const r = await deliver(lostText(n))
    if (!r.ok) return { sessions: 0, n: 0, errors: [...errors, { op: r.op, key: r.key, error: r.error }] }
  }
  const gone = () => n > 0 && !alive()
  const deleted: LostCount[] = []
  for (const item of read) {
    if (gone()) break
    const again = await readVersioned(store, item.key)
    if ('error' in again) {
      errors.push(again)
      continue
    }
    if (again.value === undefined || lostCount(again.value) !== item.n) continue
    // La sessione può finire durante la rilettura (terza review di ICH-264, #3).
    if (gone()) break
    try {
      if (await store.deleteIf(item.key, again.version)) deleted.push(item)
    } catch (e) {
      errors.push(failure('delete', item.key, e))
    }
  }
  if (!gone()) return { sessions, n, errors }
  const back = await restoreLost(store, deleted)
  return { sessions: 0, n: 0, errors: [...errors, ...back.errors], unrestored: back.left }
}
