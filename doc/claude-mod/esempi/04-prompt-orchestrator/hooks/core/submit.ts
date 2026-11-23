// Decisioni pure su `prompt.submit`: CHI puo' vedersi espandere un prompt e COME si
// riassume cio' che e' successo. Niente `$`, quindi si prova con valori letterali.

import { tokenize } from './parser'
import type { ExpandResult, SkipReason } from './expander'
import { sanitizeForDisplay } from './text'

/**
 * Le origini che sono "parole della persona": il suo Invio (`composer`), il
 * ponte remoto (`bridge`) e lo script che usa `claude -p` (`sdk`). Notifiche di
 * task, messaggi di altre sessioni, trigger programmati e altri plugin NON si
 * espandono: un testo che arriva da una macchina non deve poter far leggere file
 * a nome dell'utente (e un loop di notifiche non deve innescare espansioni).
 */
const HUMAN_ORIGINS: ReadonlySet<string> = new Set(['composer', 'bridge', 'sdk'])

export function isHumanOrigin(kind: string): boolean {
  return HUMAN_ORIGINS.has(kind)
}

/** `/macro list`, `/review x`: un comando, non un prompt. `/home/me/file` non lo e'. */
const SLASH_COMMAND = /^\s*\/[A-Za-z][\w:.-]*(?:\s|$)/

export function looksLikeSlashCommand(text: string): boolean {
  return SLASH_COMMAND.test(text)
}

/**
 * Vale la pena aprire il disco? Solo se l'origine e' la persona, il testo non e' un comando
 * e il parser (lineare, senza I/O) trova almeno un token vero: un "wow!" o un "#123" non
 * costano nemmeno una lettura. `maxTokens` e' lo stesso tetto dell'espansione.
 */
export function shouldExpand(originKind: string, text: string, maxTokens = 200): boolean {
  return isHumanOrigin(originKind) && !looksLikeSlashCommand(text) && tokenize(text, maxTokens).count > 0
}

export const REASON_LABEL: Record<SkipReason, string> = {
  unknown: 'sconosciuto',
  cycle: 'ciclo',
  depth: 'troppo annidato',
  budget: 'tetto di espansioni raggiunto',
  'files-budget': 'troppi file',
  'input-too-large': 'prompt troppo lungo',
  'bad-path': 'percorso non valido',
  'outside-project': 'fuori dal progetto',
  sensitive: 'file sensibile',
  'not-found': 'non trovato',
  'not-a-file': "non e' un file",
  'too-large': 'troppo grande',
  binary: 'file binario',
  'read-error': 'lettura fallita',
}

type Labelled = { kind: 'macro' | 'snippet' | 'file'; name: string }

function itemLabel(i: Labelled): string {
  const name = sanitizeForDisplay(i.name).slice(0, 60)
  if (i.kind === 'macro') return i.name === '*' ? 'prompt' : `!${name}`
  return i.kind === 'snippet' ? `#${name}` : `@file:${name}`
}

export type Summary = {
  /** `none`: niente da dire; `ok`: solo espansioni; `warn`: qualcosa e' stato rifiutato o troncato. */
  level: 'none' | 'ok' | 'warn'
  text: string
}

const MAX_LISTED = 4

/** Una riga per la persona: cosa e' stato espanso e cosa no (i token "sconosciuti" sono testo normale e non si citano). */
export function summarize(r: Pick<ExpandResult, 'used' | 'skipped' | 'isTruncated'>): Summary {
  const count = (k: Labelled['kind']) => r.used.filter(u => u.kind === k).length
  const parts: string[] = []
  const nMacro = count('macro')
  const nSnippet = count('snippet')
  const nFile = count('file')
  if (nMacro > 0) parts.push(`${nMacro} macro`)
  if (nSnippet > 0) parts.push(`${nSnippet} snippet`)
  if (nFile > 0) parts.push(`${nFile} file`)

  const refused = r.skipped.filter(s => s.reason !== 'unknown')
  if (parts.length === 0 && refused.length === 0) return { level: 'none', text: '' }

  let text = parts.length > 0 ? `prompt-orchestrator: espanse ${parts.join(', ')}.` : 'prompt-orchestrator:'
  if (refused.length > 0) {
    const shown = refused.slice(0, MAX_LISTED).map(s => `${itemLabel(s)} (${REASON_LABEL[s.reason]})`)
    const more = refused.length > MAX_LISTED ? ` e altri ${refused.length - MAX_LISTED}` : ''
    text += ` Lasciati come scritti: ${shown.join(', ')}${more}.`
  }
  if (r.isTruncated) text += ' Alcuni tetti di espansione sono stati raggiunti.'
  return { level: refused.length > 0 || r.isTruncated ? 'warn' : 'ok', text }
}
