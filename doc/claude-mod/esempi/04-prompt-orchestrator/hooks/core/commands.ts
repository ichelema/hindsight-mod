// Il comando `/macro`: analisi degli argomenti e testi di risposta. Funzioni pure:
// l'adapter raccoglie i dati (da `$.fs` e `$.state`) e qui diventano testo.
//
// Tutto cio' che viene da file o dal prompt passa da `sanitizeForDisplay` prima di
// finire nel transcript: un nome di file con sequenze di escape non deve poter
// pilotare il terminale.

import type { PromptOrchestratorSections, PromptOrchestratorUsage } from '../../types'
import { REASON_LABEL } from './submit'
import type { ExpandResult } from './expander'
import { formatBytes, sanitizeForDisplay } from './text'

export type Sub =
  | { name: 'help' | 'list' | 'reload' | 'stats' }
  | { name: 'show' | 'insert'; rest: string }
  | { name: 'preview'; rest: string }
  | { name: 'unknown'; input: string }

const MAX_ARGS_CHARS = 20_000

/** `list`, `show review`, `preview !a @file:x`... Alias: ls, cat, refresh. Maiuscole ignorate sul verbo. */
export function parseSubcommand(args: string): Sub {
  const trimmed = args.slice(0, MAX_ARGS_CHARS).trim()
  if (trimmed === '') return { name: 'help' }
  const m = /^(\S+)\s*([\s\S]*)$/.exec(trimmed)
  const verb = (m?.[1] ?? '').toLowerCase()
  const rest = (m?.[2] ?? '').trim()
  switch (verb) {
    case 'help': case '-h': case '--help': case '?': return { name: 'help' }
    case 'list': case 'ls': return { name: 'list' }
    case 'reload': case 'refresh': return { name: 'reload' }
    case 'stats': return { name: 'stats' }
    case 'show': case 'cat': return { name: 'show', rest }
    case 'insert': return { name: 'insert', rest }
    case 'preview': return { name: 'preview', rest }
    default: return { name: 'unknown', input: sanitizeForDisplay(verb).slice(0, 40) }
  }
}

export type Target =
  | { kind: 'macro' | 'snippet'; name: string }
  | { kind: 'file'; path: string }

const NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/

/**
 * `review`, `!review` -> macro; `#todo` -> snippet; `@file:src/a.ts` o `@src/a.ts` -> file.
 * Tutto il resto (nomi strani, percorsi con virgolette o controlli) -> undefined.
 */
export function parseTarget(rest: string): Target | undefined {
  const s = rest.trim()
  if (s === '' || s.length > 400) return undefined
  if (s.startsWith('#')) {
    const name = s.slice(1)
    return NAME.test(name) ? { kind: 'snippet', name: name.toLowerCase() } : undefined
  }
  if (s.startsWith('@')) {
    const path = s.startsWith('@file:') ? s.slice(6) : s.slice(1)
    if (path === '' || /[\u0000-\u001f\u007f"]/.test(path)) return undefined
    return { kind: 'file', path }
  }
  const name = s.startsWith('!') ? s.slice(1) : s
  return NAME.test(name) ? { kind: 'macro', name: name.toLowerCase() } : undefined
}

/** Il testo che `/macro insert` mette nel prompt (con uno spazio finale: si continua a scrivere). */
export function insertionText(t: Target): string {
  if (t.kind === 'file') return /\s/.test(t.path) ? `@file:"${t.path}" ` : `@file:${t.path} `
  return `${t.kind === 'macro' ? '!' : '#'}${t.name} `
}

export const HELP = [
  '/macro: macro, snippet e convenzioni di progetto',
  '  /macro list                 elenca macro (!nome) e snippet (#nome)',
  '  /macro show <nome|#nome>    mostra il contenuto',
  '  /macro insert <nome|#nome|@percorso>   scrive il token nel prompt, senza inviarlo',
  '  /macro preview <testo>      mostra come verrebbe espanso, senza inviare nulla',
  '  /macro reload               svuota la cache e rilegge cartella macro e convenzioni',
  '  /macro stats                uso, ultima composizione, cache, avvisi di configurazione',
  'Nel prompt: !nome (macro), #nome (snippet), @file:percorso[#L10-20] (allega un file).',
  'Prefisso \\ per scrivere il segno senza espanderlo (\\!nome).',
].join('\n')

export function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1))}…`
}

/** Il testo di una risposta e' sempre ripulito dai controlli e limitato. */
export function finish(text: string, max = 3500): string {
  return clip(sanitizeForDisplay(text, true), max)
}

// --- list -------------------------------------------------------------------

export type ListView = {
  dirLabel: string
  /** `ok`, oppure perche' la cartella non e' utilizzabile. */
  state: 'ok' | 'missing' | 'outside' | 'bad-path' | 'error' | 'no-root'
  macros: { name: string; description: string; size: number }[]
  /** Macro presenti ma non elencate perche' oltre il tetto di visualizzazione. */
  hiddenMacros: number
  snippets: [string, string][]
  snippetErrors: string[]
  isCapped: boolean
}

const STATE_TEXT: Record<Exclude<ListView['state'], 'ok'>, string> = {
  missing: 'la cartella non esiste (creala e metti un file nome.md per ogni macro)',
  outside: 'la cartella punta fuori dal progetto: ignorata',
  'bad-path': "il percorso configurato non e' valido",
  error: 'impossibile leggere la cartella',
  'no-root': 'radice del progetto non disponibile',
}

export function formatList(v: ListView): string {
  const lines: string[] = [`Cartella macro: ${v.dirLabel}`]
  if (v.state !== 'ok') {
    lines.push(STATE_TEXT[v.state])
    return finish(lines.join('\n'))
  }
  lines.push(v.macros.length + v.hiddenMacros === 0 ? 'Macro: nessuna' : `Macro (${v.macros.length + v.hiddenMacros}):`)
  for (const m of v.macros) lines.push(`  !${m.name}  ${clip(m.description, 70)}  (${formatBytes(m.size)})`)
  if (v.hiddenMacros > 0) lines.push(`  ... e altre ${v.hiddenMacros}`)
  if (v.isCapped) lines.push('  (elenco limitato: la cartella ha troppi file)')
  lines.push(v.snippets.length === 0 ? 'Snippet: nessuno' : `Snippet (${v.snippets.length}):`)
  for (const [n, t] of v.snippets.slice(0, 30)) lines.push(`  #${n}  ${clip(t.replace(/\s+/g, ' '), 70)}`)
  if (v.snippets.length > 30) lines.push(`  ... e altri ${v.snippets.length - 30}`)
  for (const e of v.snippetErrors.slice(0, 5)) lines.push(`  snippets.txt, ${e}`)
  return finish(lines.join('\n'))
}

export function formatShow(label: string, description: string, body: string): string {
  const head = description === '' ? label : `${label}  ${clip(description, 80)}`
  return finish(`${head}\n${'-'.repeat(Math.min(40, head.length))}\n${clip(body, 1800)}`)
}

// --- preview ------------------------------------------------------------------

export function formatPreview(r: ExpandResult): string {
  const lines: string[] = []
  if (!r.changed) lines.push("Nessuna espansione: il testo resta com'e'.")
  else lines.push(`Testo espanso (${r.text.length} caratteri):`, clip(r.text, 1500))
  if (r.context.length > 0) {
    lines.push(`Contesto allegato per il modello: ${r.context.length} blocco/i, ${r.context.reduce((n, c) => n + c.length, 0)} caratteri.`)
  }
  for (const u of r.used) lines.push(`  ok   ${u.kind === 'file' ? '@file:' : u.kind === 'macro' ? '!' : '#'}${sanitizeForDisplay(u.name)}  (${u.chars} caratteri)`)
  for (const s of r.skipped.slice(0, 12)) {
    const detail = s.detail === undefined ? '' : `: ${clip(sanitizeForDisplay(s.detail), 80)}`
    lines.push(`  no   ${s.kind === 'file' ? '@file:' : s.kind === 'macro' ? '!' : '#'}${sanitizeForDisplay(s.name).slice(0, 60)}  ${REASON_LABEL[s.reason]}${detail}`)
  }
  if (r.skipped.length > 12) lines.push(`  ... e altri ${r.skipped.length - 12}`)
  if (r.isTruncated) lines.push("Un tetto di espansione e' stato raggiunto.")
  return finish(lines.join('\n'), 3800)
}

// --- stats --------------------------------------------------------------------

/** "3 min fa", "2 h fa": gli orari assoluti dipenderebbero dal fuso e dalla lingua. */
export function formatAgo(now: number, at: number): string {
  if (at <= 0) return 'mai'
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 60) return `${s} s fa`
  if (s < 3600) return `${Math.round(s / 60)} min fa`
  if (s < 86400) return `${Math.round(s / 3600)} h fa`
  return `${Math.round(s / 86400)} g fa`
}

export type StatsView = {
  now: number
  mode: string
  conventionsFile: string
  macrosDir: string
  expandPrompts: boolean
  limits: string
  issues: readonly string[]
  usage: PromptOrchestratorUsage
  sections: PromptOrchestratorSections | null
  cache: { bodies: number; bodyChars: number; hasConventions: boolean; hasSnippets: boolean; indexItems: number | null }
}

export function formatStats(v: StatsView): string {
  const u = v.usage
  const lines: string[] = [
    `Modalita' convenzioni: ${v.mode} (${sanitizeForDisplay(v.conventionsFile)}); macro in ${sanitizeForDisplay(v.macrosDir)}; espansione ${v.expandPrompts ? 'attiva' : 'spenta'}`,
    `Limiti: ${v.limits}`,
    `Prompt con espansioni: ${u.prompts}; token lasciati come scritti: ${u.skipped}`,
  ]
  if (u.entries.length === 0) lines.push('Uso: nessuna macro, snippet o file espanso finora')
  else {
    lines.push("Piu' recenti:")
    for (const e of u.entries.slice(0, 10)) {
      const [kind, ...rest] = e.key.split(':')
      const sigil = kind === 'macro' ? '!' : kind === 'snippet' ? '#' : '@file:'
      lines.push(`  ${sigil}${sanitizeForDisplay(rest.join(':'))}  x${e.count}  ${formatAgo(v.now, e.lastAt)}`)
    }
  }
  lines.push(
    u.restoredFrom === 'none'
      ? 'Stato: nessun ripristino da $.store (sessione nuova o snapshot assente)'
      : `Stato: ripristinato da $.store dopo ${u.restoredFrom} (${formatAgo(v.now, u.restoredAt)})`,
  )
  const s = v.sections
  if (s === null) lines.push('Ultima composizione del system prompt: ancora nessuna')
  else {
    lines.push(
      `Ultima composizione (${formatAgo(v.now, s.at)}): ${s.action}, ${s.chars} caratteri${s.isTruncated ? ' (troncati)' : ''}` +
        `${s.source === '' ? '' : ` da ${sanitizeForDisplay(s.source)}`}${s.note === '' ? '' : `; ${sanitizeForDisplay(s.note)}`}`,
    )
    lines.push(`  sezioni: ${s.ids.length}${s.ids.length > 0 ? ` (${s.ids.slice(-3).map(x => sanitizeForDisplay(x)).join(', ')} ...)` : ''}`)
  }
  const c = v.cache
  lines.push(
    `Cache: ${c.bodies} macro (${formatBytes(c.bodyChars)}), convenzioni ${c.hasConventions ? 'si' : 'no'}, snippet ${c.hasSnippets ? 'si' : 'no'}, ` +
      `indice ${c.indexItems === null ? 'non letto' : `${c.indexItems} voci`}`,
  )
  if (v.issues.length > 0) {
    lines.push('Avvisi di configurazione:')
    for (const i of v.issues.slice(0, 8)) lines.push(`  ${sanitizeForDisplay(i)}`)
  }
  return finish(lines.join('\n'), 3800)
}
