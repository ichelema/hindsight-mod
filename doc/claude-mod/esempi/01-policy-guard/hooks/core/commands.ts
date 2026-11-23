// Parsing degli argomenti di `/policy`. Puro: l'adapter chiama `parseCommand`
// e poi decide cosa leggere (stato, store, file) per servire il sottocomando.

import type { EntryFilter } from './ledger'

export type PolicyCommand =
  | { kind: 'status' }
  | { kind: 'rules'; filter: string | null }
  | { kind: 'why'; n: number | null }
  | { kind: 'audit'; limit: number; filter: EntryFilter }
  | { kind: 'export'; path: string | null }
  | { kind: 'reload' }
  | { kind: 'help'; error: string | null }

export const AUDIT_DEFAULT_LIMIT = 15
export const AUDIT_MAX_LIMIT = 100
const AUDIT_KINDS: readonly string[] = ['deny', 'allow', 'ask', 'would', 'rewrite']

/** Spezza rispettando le virgolette (percorsi Windows con spazi: `export "C:\Mie cartelle\a.jsonl"`). */
export function splitArgs(args: string): string[] {
  const out: string[] = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  for (const match of args.matchAll(re)) out.push(match[1] ?? match[2] ?? match[3] ?? '')
  return out
}

export function parseCommand(args: string): PolicyCommand {
  const words = splitArgs(typeof args === 'string' ? args.slice(0, 2000) : '')
  const head = (words[0] ?? 'status').toLowerCase()
  const rest = words.slice(1)
  switch (head) {
    case 'status':
    case 'stato':
      return { kind: 'status' }
    case 'rules':
    case 'regole':
      return { kind: 'rules', filter: rest[0] ?? null }
    case 'why':
    case 'perche':
    case 'explain': {
      const first = rest[0]
      if (first === undefined || first === 'last') return { kind: 'why', n: null }
      const n = Number(first.replace(/^#/, ''))
      if (!Number.isInteger(n) || n < 1) return { kind: 'help', error: `"${first}" non e' un numero di chiamata (1, 2, ... oppure "last")` }
      return { kind: 'why', n }
    }
    case 'audit':
    case 'log': {
      let limit = AUDIT_DEFAULT_LIMIT
      const filter: EntryFilter = {}
      for (const word of rest) {
        const lowered = word.toLowerCase()
        if (/^\d+$/.test(word)) limit = Math.min(AUDIT_MAX_LIMIT, Math.max(1, Number(word)))
        else if (AUDIT_KINDS.includes(lowered)) filter.kind = lowered as EntryFilter['kind']
        else if (lowered.startsWith('tool=')) filter.tool = word.slice(5)
        else if (lowered.startsWith('rule=')) filter.rule = word.slice(5)
        else return { kind: 'help', error: `filtro sconosciuto "${word}"` }
      }
      return { kind: 'audit', limit, filter }
    }
    case 'export':
    case 'esporta':
      return { kind: 'export', path: rest[0] ?? null }
    case 'reload':
    case 'ricarica':
      return { kind: 'reload' }
    case 'help':
    case '?':
    case '--help':
      return { kind: 'help', error: null }
    default:
      return { kind: 'help', error: `sottocomando sconosciuto "${head}"` }
  }
}
