// Convenzioni di progetto nel system prompt: costruzione della sezione e politica
// di inserimento. Funzioni pure sulle liste di sezioni di `prompt.compose`.
//
// Regole del motore che qui si rispettano (d.ts, PromptComposeResult):
//   - ogni sezione ha un id stabile (`<plugin>:<nome>` per le nostre) e uno scope;
//   - in una lista tutte le `shared` precedono tutte le `session`; una lista che
//     viola l'ordine fa saltare l'hook. La nostra e' sempre `session` e finisce in
//     coda, e una sostituzione "sul posto" conserva posizione e scope originali;
//   - testo `session` varia da sessione a sessione e sta DOPO il confine della
//     cache dei prompt, quindi non rovina la cache condivisa.

import type { PromptComposeSection } from 'claude-code'
import type { Mode } from './settings'

export const OWN_PREFIX = 'prompt-orchestrator:'
export const SECTION_ID = `${OWN_PREFIX}conventions`

export type ApplyAction = 'added' | 'replaced' | 'kept' | 'removed' | 'untouched'

/** Un prompt "bare" (--bare) vuole una sola riga: non si aggiunge nulla. */
export function isEligible(traits: readonly string[]): boolean {
  return !traits.includes('bare')
}

export function buildSection(rel: string, content: string, isTruncated: boolean): PromptComposeSection {
  const note = isTruncated ? ' The file was longer and has been truncated.' : ''
  const text =
    `# Project conventions\n` +
    `The maintainers of this project keep the conventions below in \`${rel}\`.${note} ` +
    `Follow them when they apply; an explicit instruction from the user takes precedence.\n\n` +
    content
  return { id: SECTION_ID, text, scope: 'session' }
}

export type Applied = { sections: PromptComposeSection[]; action: ApplyAction }

/**
 * Applica la modalita':
 *   off      lascia l'elenco com'e' (nemmeno si legge il file)
 *   strip    toglie le nostre sezioni, chiunque le abbia aggiunte
 *   append   aggiunge in coda; se c'e' gia' una nostra sezione la lascia
 *   replace  aggiunge in coda; se c'e' gia' una nostra sezione la sostituisce sul posto
 */
export function applyMode(sections: readonly PromptComposeSection[], mine: PromptComposeSection | undefined, mode: Mode): Applied {
  if (mode === 'off') return { sections: [...sections], action: 'untouched' }
  if (mode === 'strip') {
    const kept = sections.filter(s => !s.id.startsWith(OWN_PREFIX))
    return { sections: kept, action: kept.length === sections.length ? 'untouched' : 'removed' }
  }
  if (mine === undefined) return { sections: [...sections], action: 'untouched' }

  const at = sections.findIndex(s => s.id === mine.id)
  if (at === -1) return { sections: [...sections, mine], action: 'added' }
  if (mode === 'append') return { sections: [...sections], action: 'kept' }

  const out: PromptComposeSection[] = []
  sections.forEach((s, i) => {
    if (i === at) out.push({ ...s, text: mine.text }) // stessa posizione, stesso scope
    else if (s.id !== mine.id) out.push(s) // eventuali doppioni nostri spariscono
  })
  return { sections: out, action: 'replaced' }
}

/** I campi di `fs.stat` che decidono se la cache del file di convenzioni vale ancora. */
export type StatProbe = { realPath: string; mtimeMs: number; size: number }

export function isCacheFresh(
  entry: { settingsKey: string; realPath: string; mtimeMs: number; size: number } | null,
  probe: StatProbe,
  settingsKey: string,
): boolean {
  return (
    entry !== null &&
    entry.settingsKey === settingsKey &&
    entry.realPath === probe.realPath &&
    entry.mtimeMs === probe.mtimeMs &&
    entry.size === probe.size
  )
}
