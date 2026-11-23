// Cosa ricordare di una chiamata allo strumento, secondo l'opzione `detail`.
//
// La timeline finisce anche in uno snapshot su disco: gli argomenti di un
// comando possono contenere segreti (token in una URL, password in una
// variabile d'ambiente). Per questo il livello predefinito, `summary`, tiene
// solo il programma di Bash, il nome (non il percorso) di un file, l'host di
// una URL. `full` è una scelta esplicita dell'utente.

import type { DetailLevel } from './config'
import { clip, formatCount } from './format'
import { LIMITS } from './model'

type Input = Readonly<Record<string, unknown>>

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Nome del file, con separatori di Windows o di Unix, senza cartelle. */
export function basename(path: string): string {
  const parts = path.split(/[\\/]+/).filter(part => part !== '')
  return parts.at(-1) ?? ''
}

const WRAPPERS = new Set(['sudo', 'env', 'time', 'nohup', 'command', 'exec'])

/**
 * Il programma di un comando di shell: salta le assegnazioni `VAR=valore` e
 * i wrapper più comuni, toglie virgolette e cartella. Niente argomenti.
 * Un programma tra virgolette può contenere spazi (`"C:\Program Files\x.exe"`):
 * per questo non si spezza semplicemente su spazi, si legge un token alla volta.
 */
export function programOf(command: string): string {
  let rest = command.trim()
  for (let guard = 0; guard < 32; guard += 1) {
    rest = rest.replace(/^[(\s]+/, '')
    const assignment = /^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s*/.exec(rest)
    if (assignment !== null) {
      rest = rest.slice(assignment[0].length)
      continue
    }
    const token = /^(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(rest)
    if (token === null) return ''
    const word = (token[1] ?? token[2] ?? token[3] ?? '').replace(/[")]+$/, '')
    if (WRAPPERS.has(word)) {
      rest = rest.slice(token[0].length)
      continue
    }
    return basename(word)
  }
  return ''
}

/** Host di una URL http(s), senza credenziali, porta, percorso o query. */
export function hostOf(url: string): string {
  const found = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(url.trim())
  return found?.[1]?.toLowerCase() ?? ''
}

/** Il primo campo "significativo" di un input, per il livello `full`. */
function firstField(input: Input): string {
  for (const key of ['command', 'file_path', 'notebook_path', 'pattern', 'url', 'query', 'path', 'description', 'prompt']) {
    const value = text(input[key])
    if (value !== '') return value
  }
  return ''
}

export function describeCall(tool: string, input: Input, level: DetailLevel): string {
  if (level === 'none') return ''
  if (level === 'full') return clip(firstField(input), LIMITS.note)
  switch (tool) {
    case 'Bash':
      return clip(programOf(text(input.command)), LIMITS.note)
    case 'Read':
    case 'Edit':
    case 'Write':
    case 'MultiEdit':
      return clip(basename(text(input.file_path)), LIMITS.note)
    case 'NotebookEdit':
      return clip(basename(text(input.notebook_path)), LIMITS.note)
    case 'WebFetch':
      return clip(hostOf(text(input.url)), LIMITS.note)
    default:
      return ''
  }
}

export type UsageLike = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
}

/** "12k↓ 340↑ tok": token in ingresso (cache compresa) e in uscita. Vuoto con `none` o senza dati. */
export function usageNote(usage: UsageLike | null | undefined, level: DetailLevel): string {
  if (level === 'none' || usage === null || usage === undefined) return ''
  const input = usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens
  return `${formatCount(input)}↓ ${formatCount(usage.output_tokens)}↑ tok`
}

/** La descrizione di un agente la scrive il modello in poche parole: `summary` la tiene corta, `full` per intero. */
export function agentNote(description: string, level: DetailLevel): string {
  if (level === 'none') return ''
  return clip(description, level === 'full' ? LIMITS.note : 40)
}

/** Nota di un passo del modello: strumenti richiesti, token, motivo di arresto. */
export function stepNote(toolUses: number, stopReason: string | null, usage: UsageLike | null | undefined, level: DetailLevel): string {
  if (level === 'none') return ''
  const parts = [`${toolUses} ${toolUses === 1 ? 'strumento' : 'strumenti'}`]
  const tokens = usageNote(usage, level)
  if (tokens !== '') parts.push(tokens)
  if (stopReason !== null) parts.push(stopReason)
  return clip(parts.join(' · '), LIMITS.note)
}
