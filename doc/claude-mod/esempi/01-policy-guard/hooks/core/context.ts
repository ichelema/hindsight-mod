// Il collante puro tra l'adapter e il motore: costruzione della chiamata, del
// contesto di valutazione e del set di regole. Sta nel core (senza `$`) perche'
// e' la parte che gli errori fanno piu' male: la si vuole testabile da sola.

import { builtinRules, lockedBuiltinIds } from './defaults'
import { RESERVED_INPUT_KEYS } from './facts'
import { detectPlatform } from './paths'
import { compileRulesDoc, composeRuleSet, parseRulesText } from './rules'
import type { CompiledRuleSet } from './rules'
import type { CallInput, CallSource, EvalContext, Platform } from './types'
import { DEFAULT_MAX_ARG_CHARS } from './types'

/** Normalizza l'evento (strumento o operazione `$`) in una `CallInput`, senza i campi riservati dell'envelope. */
export function makeCall(source: CallSource, tool: string, raw: unknown, via?: string): CallInput {
  const input: Record<string, unknown> = {}
  if (typeof raw === 'object' && raw !== null) {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (key === 'tool' && source === 'tool') continue
      if (RESERVED_INPUT_KEYS.has(key)) continue
      input[key] = value
    }
  }
  return via === undefined ? { tool, source, input } : { tool, source, input, via }
}

const ABSOLUTE = /^(?:\/|[A-Za-z]:[\\/]|\\\\|~(?:[\\/]|$))/

/** Percorso assoluto da uno eventualmente relativo alla cwd (nessun I/O, nessuna normalizzazione dei `..`). */
export function absolutize(path: string, cwd: string): string {
  if (path === '' || ABSOLUTE.test(path) || cwd === '') return path
  return cwd.replace(/[\\/]+$/, '') + '/' + path.replace(/^\.[\\/]/, '')
}

export type ContextInput = {
  root: string
  /** Radice come la risolve l'host (link seguiti), se diversa. */
  realRoot?: string
  cwd: string
  home: string
  extraRoots: readonly string[]
  tempDirs: readonly string[]
  pluginRoot: string
  rulesFile: string | null
  /** Radici aggiuntive scritte nel file regole. */
  fileRoots?: readonly string[]
  maxArgChars?: number
}

export function buildContext(input: ContextInput): EvalContext {
  const platform: Platform = detectPlatform(input.cwd !== '' ? input.cwd : input.root)
  const roots = [...input.extraRoots, ...(input.fileRoots ?? []), ...input.tempDirs, ...(input.realRoot !== undefined && input.realRoot !== input.root ? [input.realRoot] : [])]
  const unique = [...new Set(roots.filter(r => r !== ''))]
  const self = [input.pluginRoot, input.rulesFile === null ? '' : absolutize(input.rulesFile, input.cwd)].filter(p => p !== '')
  return {
    root: input.root,
    cwd: input.cwd,
    home: input.home,
    platform,
    extraRoots: unique,
    selfPaths: self,
    maxArgChars: input.maxArgChars ?? DEFAULT_MAX_ARG_CHARS,
  }
}

export type BuiltRules = {
  set: CompiledRuleSet
  /** `file` solo se il testo e' stato letto e compilato senza errori. */
  source: 'defaults' | 'file'
  errors: string[]
  warnings: string[]
}

/** Compila il testo del file regole (o solo le incorporate). Mai un'eccezione: errori e avvisi nel risultato. */
export function buildRuleSet(text: string | null): BuiltRules {
  const builtin = builtinRules()
  if (text === null) return { set: composeRuleSet(builtin, null), source: 'defaults', errors: [], warnings: [] }
  const parsed = parseRulesText(text)
  if (!parsed.ok) return { set: composeRuleSet(builtin, null), source: 'defaults', errors: [parsed.error], warnings: [] }
  const user = compileRulesDoc(parsed.doc, 'file', lockedBuiltinIds())
  if (user.problems.errors.length > 0) {
    return { set: composeRuleSet(builtin, null), source: 'defaults', errors: user.problems.errors, warnings: user.problems.warnings }
  }
  const set = composeRuleSet(builtin, user)
  return { set, source: 'file', errors: [], warnings: set.warnings }
}
