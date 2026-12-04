import { strip } from './knowledge-page'
import { ellipsize, LABELS, type OpenQuestion, type Question } from './retain-questions'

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
// fallita tiene il suo id: non ferma di nuovo.
export function exitStop(open: readonly OpenQuestion[], warned: unknown): string[] | undefined {
  const shown = new Set<unknown>(Array.isArray(warned) ? warned : [])
  return open.some(q => !shown.has(q.id)) ? open.map(q => q.id) : undefined
}

// La risposta della guardia quando ferma /exit (§11): Claude Code ci mette davanti il nome della mod.
export const exitReply = (n: number) =>
  n === 1
    ? '1 domanda aperta. Se esci, viene scartata: rispondi nel pannello, oppure ripeti /exit per uscire.'
    : `${n} domande aperte. Se esci, vengono scartate: rispondi nel pannello, oppure ripeti /exit per uscire.`
