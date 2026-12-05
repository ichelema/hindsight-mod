import type { StorePort } from '../ports/ports'
import { strip } from './knowledge-page'
import { ellipsize, LABELS, type OpenQuestion, type Question } from './retain-questions'
import { failure, type StoreFailure, type StoreResult } from './session-state'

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

// L'etichetta del campo del context, e l'inizio della riga dove il context è testo (§5, §6).
export const CONTEXT_LABEL = 'Context: '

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

// Domande perse (§11, §14, ADR 0007): le domande senza risposta si scartano a fine sessione, e una sessione dopo lo
// dice nella fascia. ui:lost:<sessionId> = { n } non ha il prefisso s:, così resta dopo la fine della sessione e dopo la
// pulizia; LOST_OPEN è il nome, nello stato della sessione che raccoglie, della lista dei testi mostrati nella fascia.
// Le funzioni con lo store non lanciano mai: un rifiuto torna a chi chiama, che lo scrive in ui_error (§15).
export const LOST_OPEN = 'ui:open'
const LOST = 'ui:lost:'
export const lostKey = (id: string) => `${LOST}${id}`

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

// Scrive ui:lost:<sessionId> = { n }; restituisce il rifiuto dello store.
async function writeLost(store: StorePort, sessionId: string, n: number): Promise<StoreFailure | undefined> {
  const key = lostKey(sessionId)
  try {
    await store.set(key, { n })
  } catch (e) {
    return failure('set', key, e)
  }
}

// Il valore di una chiave ui:lost:; un valore di un'altra forma conta 0.
const lostCount = (v: unknown): number => {
  const n = typeof v === 'object' && v !== null ? (v as { n?: unknown }).n : undefined
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : 0
}

// recordLostQuestions (§1, §11): le domande di una sessione morta, contate dalla pulizia della fondamenta. Con n
// maggiore di 0 scrive la chiave; con 0 niente.
// Non scrive sotto un conteggio già presente (terza review di ICH-264, #2): una pulizia rimasta a metà ha salvato il
// totale e cancellato una parte delle domande, e un altro processo che pulisce la stessa morte ne conta meno. La
// chiave non dice di quale morte è il conteggio, quindi vale lo stesso per un conteggio non raccolto di un'altra vita
// dello stesso id: resta il più grande dei due. Una lettura rifiutata vale come conteggio non salvato: le chiavi della
// sessione morta restano, e la ricerca dopo riprova.
export async function recordLost(store: StorePort, sessionId: string, n: number): Promise<StoreFailure | undefined> {
  if (!(n > 0)) return undefined
  const key = lostKey(sessionId)
  let saved: unknown
  try {
    saved = await store.get(key)
  } catch (e) {
    return failure('get', key, e)
  }
  return lostCount(saved) >= n ? undefined : writeLost(store, sessionId, n)
}

// Il conteggio a session.end (§11), prima che la fondamenta cancelli le chiavi della sessione: se almeno una domanda
// aperta non era nell'ultimo avviso di /exit (exitStop), scrive ui:lost:<sessionId> con tutte le domande aperte. Conta
// le chiavi s:<sessionId>:q:, come la pulizia delle sessioni morte, senza leggere le domande. Un avviso di /exit che
// non si legge vale come nessun avviso: una ripetizione costa meno di un avviso perso.
// Un conteggio già sotto la stessa chiave è di un'altra vita dello stesso id (claude --resume) che nessuna fascia ha
// ancora raccolto: il numero nuovo si aggiunge (review di ICH-264, #2); se non si legge vale come assente.
// stop: vero dopo la scadenza di session.end; il conteggio lo chiede prima di ogni chiamata allo store, e da lì non ne
// avvia altre (review #3; seconda review, #4).
// unsaved: lo store ha rifiutato keys o la scrittura, e le domande non hanno un conteggio: chi chiama non cancella le
// chiavi della sessione, così le trova la ricerca delle sessioni morte (review #1).
type Stop = () => boolean | Promise<boolean>
export async function lostAtEnd(store: StorePort, sessionId: string, stop: Stop = () => false): Promise<{ errors: StoreFailure[]; unsaved: boolean }> {
  const prefix = `s:${sessionId}:q:`
  const errors: StoreFailure[] = []
  const out = (unsaved = false) => ({ errors, unsaved })
  if (await stop()) return out()
  let open: { id: string }[]
  try {
    open = (await store.keys()).filter(k => k.startsWith(prefix)).map(k => ({ id: k.slice(prefix.length) }))
  } catch (e) {
    errors.push(failure('keys', `${prefix}*`, e))
    return out(true)
  }
  if (open.length === 0 || (await stop())) return out()
  let warned: unknown
  try {
    warned = await store.get(exitKey(sessionId))
  } catch (e) {
    errors.push(failure('get', exitKey(sessionId), e))
  }
  if (!exitStop(open, warned) || (await stop())) return out()
  const added = await addLost(store, sessionId, open.length, stop)
  errors.push(...added.errors)
  return out(added.unsaved)
}

// Aggiunge n al conteggio già sotto ui:lost:<sessionId>; con n 0 niente. Un valore che non si legge vale come assente,
// e il rifiuto torna negli errori. unsaved: la scrittura ha rifiutato. Lettura e scrittura sono due chiamate: lo store
// non ha una scrittura condizionale in uso (ADR 0011), quindi un'altra scrittura in mezzo si perde.
async function addLost(store: StorePort, sessionId: string, n: number, stop: Stop = () => false): Promise<{ errors: StoreFailure[]; unsaved: boolean }> {
  const errors: StoreFailure[] = []
  if (!(n > 0)) return { errors, unsaved: false }
  let before: unknown
  try {
    before = await store.get(lostKey(sessionId))
  } catch (e) {
    errors.push(failure('get', lostKey(sessionId), e))
  }
  if (await stop()) return { errors, unsaved: false }
  const refused = await writeLost(store, sessionId, n + lostCount(before))
  if (refused) errors.push(refused)
  return { errors, unsaved: refused !== undefined }
}

// Un conteggio che la raccolta ha cancellato e deve rimettere nello store.
export type LostCount = { sessionId: string; n: number }
// Rimette i conteggi nello store, ognuno sommato a quello presente (addLost). left: quelli che la scrittura ha
// rifiutato; chi chiama li tiene e riprova, così un rifiuto non perde l'avviso (terza review di ICH-264, #1).
export async function restoreLost(store: StorePort, counts: readonly LostCount[]): Promise<{ left: LostCount[]; errors: StoreFailure[] }> {
  const left: LostCount[] = []
  const errors: StoreFailure[] = []
  for (const c of counts) {
    const r = await addLost(store, c.sessionId, c.n)
    errors.push(...r.errors)
    if (r.unsaved) left.push(c)
  }
  return { left, errors }
}

// La raccolta (§11): somma le chiavi ui:lost:, consegna il testo con deliver (la lista LOST_OPEN della sessione che
// raccoglie) e solo dopo cancella le chiavi lette: un errore ripete l'avviso, non lo perde. Una chiave che non si legge
// resta per la raccolta dopo; una chiave con un valore di un'altra forma si cancella senza contare. sessions e n
// dicono cosa è entrato nella fascia: 0 senza chiavi o con la consegna rifiutata.
// alive: la sessione che raccoglie è ancora aperta. Se finisce dopo la consegna, la sua lista va via con le sue chiavi,
// forse prima di un disegno (review di ICH-264, #4): da lì la raccolta non avvia altre delete, e rimette nello store le
// sole chiavi che ha cancellato, sommate a un conteggio scritto nel frattempo (seconda review, #1 e #2). La sessione
// dopo le raccoglie di nuovo.
// Prima di ogni delete la raccolta rilegge la chiave: un conteggio cambiato dopo la lettura ha dentro domande che
// l'avviso consegnato non conta (un'altra vita dello stesso id, seconda review #1). La chiave resta, e la raccolta dopo
// la consegna intera: una ripetizione, non un avviso perso. Rilettura e delete sono due chiamate, senza una delete
// condizionale (ADR 0011): una scrittura in mezzo si perde ancora.
// unrestored: solo a sessione finita, i conteggi cancellati che il ripristino non ha rimesso (restoreLost).
export async function collectLost(store: StorePort, deliver: (text: string) => Promise<StoreResult>, alive: () => boolean = () => true): Promise<{ sessions: number; n: number; errors: StoreFailure[]; unrestored?: LostCount[] }> {
  let keys: string[]
  try {
    keys = (await store.keys()).filter(k => k.startsWith(LOST))
  } catch (e) {
    return { sessions: 0, n: 0, errors: [failure('keys', `${LOST}*`, e)] }
  }
  const errors: StoreFailure[] = []
  const read: { key: string; lost: number }[] = []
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
    read.push({ key, lost })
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
  const deleted: typeof read = []
  for (const item of read) {
    if (gone()) break
    try {
      if (lostCount(await store.get(item.key)) !== item.lost) continue
    } catch (e) {
      errors.push(failure('get', item.key, e))
      continue
    }
    // La sessione può finire durante la rilettura (terza review di ICH-264, #3).
    if (gone()) break
    try {
      await store.delete(item.key)
      deleted.push(item)
    } catch (e) {
      errors.push(failure('delete', item.key, e))
    }
  }
  if (!gone()) return { sessions, n, errors }
  const back = await restoreLost(store, deleted.map(({ key, lost }) => ({ sessionId: key.slice(LOST.length), n: lost })))
  return { sessions: 0, n: 0, errors: [...errors, ...back.errors], unrestored: back.left }
}
