import { strip } from './knowledge-page'
import { ellipsize, LABELS, type OpenQuestion } from './retain-questions'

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

// La prima domanda della fila (§5), che openQuestions dà già in ordine; undefined senza domande. «(1 di N)» solo con
// più domande. L'etichetta del context solo se non viene dal gate.
export function questionView(open: readonly OpenQuestion[]): QuestionView | undefined {
  const first = open[0]
  if (!first) return undefined
  const q = first.question
  const head = (text: string): Part[] => [{ text, bold: true }, ...(open.length > 1 ? [{ text: ` (1 di ${open.length})`, dim: true }] : [])]
  if (q.kind === 'invalidate')
    return {
      id: first.id,
      rows: [
        head(q.memories.length > 1 ? 'Ritiro le memorie contraddette?' : 'Ritiro la memoria contraddetta?'),
        ...q.memories.map(m => [{ text: `«${ellipsize(m.text)}» (bank ${m.bank})` }]),
        [{ text: `Motivo: ${q.reason}`, dim: true }],
        [],
      ],
    }
  const context = oneLine(q.context)
  return {
    id: first.id,
    rows: [
      head('Vuoi che salvi questa memoria?'),
      [{ text: q.preview }],
      [],
      [{ text: `${CONTEXT_LABEL}${context}`, dim: true, field: true }],
      ...(q.contextSource === 'gate' ? [] : [[{ text: LABELS[q.contextSource], dim: true }]]),
      [],
    ],
    context,
  }
}

// La risposta di /hindsight-domande (§3): Claude Code ci mette davanti il nome della mod.
export const questionsReply = (n: number) => (n === 0 ? 'nessuna domanda aperta.' : n === 1 ? '1 domanda aperta.' : `${n} domande aperte.`)
// La risposta quando lo store rifiuta una lettura e non c'è un conteggio da dare (decisione dell'utente del 2026-12-03).
export const QUESTIONS_UNREAD = 'domande non lette: riprova.'
