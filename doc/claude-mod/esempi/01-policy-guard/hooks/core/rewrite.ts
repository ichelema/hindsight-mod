// Riscritture "sicure": trasformano una chiamata in una piu' prudente invece di
// rifiutarla. Tre regole di prudenza che le rendono accettabili:
//   1. solo modifiche che AGGIUNGONO sicurezza (--force -> --force-with-lease,
//      togliere --no-verify, abbassare un timeout): mai il contrario;
//   2. modifiche minime, sugli offset dei token originali: il resto del comando
//      resta byte per byte com'era;
//   3. se una forma non si sa riscrivere con certezza (`+refspec`, `--mirror`,
//      `-fu`), non si tocca nulla e decide la regola di giudizio successiva.
// Il chiamante ricalcola i fatti sulla chiamata riscritta: il giudizio vale per
// cio' che verra' davvero eseguito, non per cio' che il modello aveva scritto.

import type { Facts } from './facts'
import type { RewriteSpec } from './rules'
import type { CallInput } from './types'

export type RewritePlan = {
  /** Solo i campi che cambiano (da fondere nell'input originale). */
  changes: Record<string, unknown>
  note: string
}

type Edit = { start: number; end: number; text: string }

const isSpace = (ch: string): boolean => ch === ' ' || ch === '\t'

/** Estende un intervallo da cancellare agli spazi vicini, senza lasciare doppi spazi o spazi finali. */
function widenDeletion(source: string, start: number, end: number): { start: number; end: number } {
  let from = start
  let to = end
  while (to < source.length && isSpace(source.charAt(to))) to += 1
  const atBoundary = to >= source.length || ';&|\n'.includes(source.charAt(to))
  if (atBoundary) while (from > 0 && isSpace(source.charAt(from - 1))) from -= 1
  return { start: from, end: to }
}

function applyEdits(source: string, edits: readonly Edit[]): string | null {
  const sorted = [...edits].sort((a, b) => b.start - a.start)
  let out = source
  let floor = Number.POSITIVE_INFINITY
  for (const edit of sorted) {
    if (edit.end > floor || edit.start < 0 || edit.end > source.length || edit.start > edit.end) return null // sovrapposizioni o offset fuori testo
    out = out.slice(0, edit.start) + edit.text + out.slice(edit.end)
    floor = edit.start
  }
  return out
}

function commandEdits(spec: RewriteSpec, facts: Facts, source: string): { edits: Edit[]; note: string } | null {
  const edits: Edit[] = []
  let note = ''
  if (spec.kind === 'git-force-with-lease') {
    for (const finding of facts.findings) {
      if (finding.cls !== 'git-push-force' || finding.fix === null || !finding.fix.rewritable) continue
      for (const token of finding.fix.tokens) edits.push({ start: token.start, end: token.end, text: '--force-with-lease' })
    }
    note = 'git push --force riscritto in --force-with-lease (non sovrascrive commit remoti che non hai visto)'
  } else if (spec.kind === 'strip-no-verify') {
    for (const finding of facts.findings) {
      if (finding.cls !== 'git-no-verify' || finding.fix === null || !finding.fix.rewritable) continue
      for (const token of finding.fix.tokens) {
        const range = widenDeletion(source, token.start, token.end)
        edits.push({ start: range.start, end: range.end, text: '' })
      }
    }
    note = 'rimosso --no-verify: gli hook di git girano come previsto'
  }
  // Dedupe di intervalli identici (stessa riga analizzata due volte).
  const unique = edits.filter((e, i) => edits.findIndex(o => o.start === e.start && o.end === e.end) === i)
  return unique.length === 0 ? null : { edits: unique, note }
}

/** Pianifica la riscrittura di `spec` per questa chiamata; null = niente da fare (o forma non riscrivibile). */
export function planRewrite(spec: RewriteSpec, call: CallInput, facts: Facts): RewritePlan | null {
  if (spec.kind === 'clamp-arg') {
    const field = spec.field
    const max = spec.max
    if (field === undefined || max === undefined) return null
    const value = call.input[field]
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= max) return null
    return { changes: { [field]: max }, note: `${field} ridotto da ${value} a ${max}` }
  }
  // Riscritture sul testo: solo comandi shell di primo livello, con offset affidabili.
  if (!facts.isShell || facts.command === null || call.source !== 'tool' || typeof call.input.command !== 'string') return null
  const source = call.input.command
  if (source !== facts.command) return null
  const planned = commandEdits(spec, facts, source)
  if (planned === null) return null
  const rewritten = applyEdits(source, planned.edits)
  if (rewritten === null || rewritten === source || rewritten.trim() === '') return null
  return { changes: { command: rewritten }, note: planned.note }
}
