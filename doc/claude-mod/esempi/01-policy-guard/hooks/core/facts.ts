// Dalla chiamata ai "fatti": cio' che le regole possono interrogare.
//
// Una chiamata (strumento del modello o `$` di un'altra mod) diventa:
//   - il testo del comando e i risultati dell'analisi shell (classi, nomi);
//   - l'elenco dei percorsi toccati, ciascuno normalizzato, classificato
//     (segreto, dotfile, config di Claude...) e collocato (dentro/fuori progetto);
//   - gli argomenti scalari come stringhe, per i test equals/contains/regex.
// Nessun I/O: se l'adapter ha risolto i link simbolici (`$.fs.stat` con
// `resolve`), passa la mappa `resolved` e ogni percorso ha un secondo candidato
// (`real`); classi e collocazione sono il PEGGIORE dei due.

import { classifyLoose, classifyPath, isInside, normalizePath } from './paths'
import type { ClassifyEnv, NormalizedPath, PathEnv } from './paths'
import { analyzeArgv, analyzeShellText } from './shell'
import type { Finding, PathRef } from './shell'
import type { Access, CallInput, CallSource, EvalContext, PathClassId } from './types'

export type PathScope = 'project' | 'outside' | 'unplaceable'

export type PathFact = {
  raw: string
  /** Campo dell'input da cui viene (strumenti a file), altrimenti null. */
  field: string | null
  access: Access
  origin: 'field' | 'arg' | 'redirect'
  /** Comando shell o strumento che lo tocca (per i messaggi). */
  command: string
  path: NormalizedPath
  /** Dove atterra davvero (link seguiti), se l'adapter l'ha risolto. */
  real: NormalizedPath | null
  classes: PathClassId[]
  scope: PathScope
  /** Testo da mostrare all'utente. */
  shown: string
}

export type Facts = {
  tool: string
  source: CallSource
  via: string | null
  isShell: boolean
  /** Testo del comando shell, o argv ricomposto. */
  command: string | null
  findings: Finding[]
  commandNames: string[]
  paths: PathFact[]
  args: Record<string, string>
  /** L'analisi si e' fermata ai limiti: il comando va trattato come non del tutto visto. */
  truncated: boolean
  /** Qualche argomento stringa oltre `maxArgChars` e' stato troncato. */
  oversize: boolean
}

/** `abs` normalizzato -> percorso reale restituito dall'host. */
export type ResolvedPaths = Readonly<Record<string, string>>

export const RESERVED_INPUT_KEYS: ReadonlySet<string> = new Set(['tool', 'tool_use_id', 'agentId', 'consent', 'requestMeta'])
export const SHELL_TOOLS: ReadonlySet<string> = new Set(['Bash', 'PowerShell', 'Monitor'])
/** Operazioni `$` con argv invece di una riga di shell. */
export const ARGV_OPS: ReadonlySet<string> = new Set(['process.run', 'process.spawn'])

const TOOL_PATHS: Readonly<Record<string, { fields: readonly string[]; access: Access }>> = {
  Read: { fields: ['file_path'], access: 'read' },
  Write: { fields: ['file_path'], access: 'write' },
  Edit: { fields: ['file_path'], access: 'write' },
  MultiEdit: { fields: ['file_path'], access: 'write' },
  NotebookEdit: { fields: ['notebook_path'], access: 'write' },
  NotebookRead: { fields: ['notebook_path'], access: 'read' },
  Glob: { fields: ['path'], access: 'read' },
  Grep: { fields: ['path'], access: 'read' },
  LS: { fields: ['path'], access: 'read' },
  LSP: { fields: ['filePath'], access: 'read' },
  'fs.read': { fields: ['path'], access: 'read' },
  'fs.write': { fields: ['path'], access: 'write' },
  'fs.list': { fields: ['path'], access: 'read' },
  'fs.stat': { fields: ['path'], access: 'read' },
  'fs.exists': { fields: ['path'], access: 'read' },
}

/** Campi che, in uno strumento che non conosciamo (MCP...), sembrano percorsi. */
const GENERIC_PATH_KEYS: ReadonlySet<string> = new Set([
  'path', 'file_path', 'filepath', 'filename', 'file', 'dir', 'directory', 'folder', 'cwd', 'target',
  'destination', 'dest', 'source', 'src', 'output', 'output_path', 'input_path', 'notebook_path', 'paths', 'files',
])
const WRITE_VERBS = /(write|edit|create|delete|remove|move|rename|update|save|put|upload|append|patch|mkdir|copy|set|replace|insert)/i
const READ_VERBS = /(read|get|list|view|open|cat|fetch|search|find|stat|show|download)/i

const MAX_PATH_FIELDS = 24
const MAX_ARG_VALUES = 64

// ---------------------------------------------------------------------------
// Contesto preparato (cache per ctx)

type Prepared = {
  env: PathEnv
  roots: NormalizedPath[]
  classify: ClassifyEnv
  homeSegments: readonly string[] | null
}

const preparedCache = new WeakMap<EvalContext, Prepared>()

export function prepare(ctx: EvalContext): Prepared {
  const cached = preparedCache.get(ctx)
  if (cached !== undefined) return cached
  const env: PathEnv = { platform: ctx.platform, cwd: ctx.cwd, home: ctx.home }
  const norm = (raw: string): NormalizedPath => normalizePath(raw, env, null)
  const roots = [ctx.root, ...ctx.extraRoots].filter(r => r !== '').map(norm).filter(p => p.ok)
  const home = ctx.home === '' ? null : norm(ctx.home)
  const classify: ClassifyEnv = { home: home !== null && home.ok ? home : null, self: ctx.selfPaths.filter(p => p !== '').map(norm).filter(p => p.ok) }
  const prepared: Prepared = { env, roots, classify, homeSegments: classify.home === null ? null : classify.home.segments }
  preparedCache.set(ctx, prepared)
  return prepared
}

export function homeSegmentsOf(ctx: EvalContext): readonly string[] | null {
  return prepare(ctx).homeSegments
}

const scopeRank: Record<PathScope, number> = { project: 0, outside: 1, unplaceable: 2 }

function scopeOf(path: NormalizedPath, roots: readonly NormalizedPath[]): PathScope {
  if (!path.ok) return 'unplaceable'
  return roots.some(root => isInside(path, root)) ? 'project' : 'outside'
}

// ---------------------------------------------------------------------------
// Percorsi

type RawRef = { raw: string; field: string | null; access: Access; origin: PathFact['origin']; command: string; cwd: string | null | undefined }

function refToFact(ref: RawRef, prepared: Prepared, resolved: ResolvedPaths | undefined): PathFact {
  const { env } = prepared
  const base = ref.cwd === undefined ? undefined : ref.cwd === null ? null : normalizePath(ref.cwd, env, undefined)
  const path = normalizePath(ref.raw, env, base)
  let real: NormalizedPath | null = null
  if (path.ok && resolved !== undefined) {
    const target = resolved[path.abs]
    if (typeof target === 'string' && target !== '') {
      const candidate = normalizePath(target, env, null)
      if (candidate.ok) real = candidate
    }
  }
  const classes = new Set<PathClassId>(classifyPath(path, prepared.classify))
  if (real !== null) for (const tag of classifyPath(real, prepared.classify)) classes.add(tag)
  if (!path.ok) for (const tag of classifyLoose(ref.raw, env.platform)) classes.add(tag)
  const lexical = scopeOf(path, prepared.roots)
  const landing = real === null ? 'project' : scopeOf(real, prepared.roots)
  const scope = scopeRank[landing] > scopeRank[lexical] ? landing : lexical
  const shown = path.ok ? path.abs : ref.raw
  return { raw: ref.raw, field: ref.field, access: ref.access, origin: ref.origin, command: ref.command, path, real, classes: [...classes], scope, shown }
}

function accessFromName(tool: string): Access {
  if (WRITE_VERBS.test(tool)) return 'write'
  if (READ_VERBS.test(tool)) return 'read'
  return 'unknown'
}

function stringValues(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return (value as unknown[]).filter((v): v is string => typeof v === 'string').slice(0, MAX_PATH_FIELDS)
  return []
}

function fieldRefs(call: CallInput): RawRef[] {
  const table = TOOL_PATHS[call.tool]
  const refs: RawRef[] = []
  if (table !== undefined) {
    for (const field of table.fields) {
      for (const raw of stringValues(call.input[field])) refs.push({ raw, field, access: table.access, origin: 'field', command: call.tool, cwd: undefined })
    }
    return refs
  }
  const access = accessFromName(call.tool)
  for (const [field, value] of Object.entries(call.input)) {
    if (RESERVED_INPUT_KEYS.has(field) || !GENERIC_PATH_KEYS.has(field)) continue
    for (const raw of stringValues(value)) refs.push({ raw, field, access, origin: 'field', command: call.tool, cwd: undefined })
    if (refs.length >= MAX_PATH_FIELDS) break
  }
  return refs
}

// ---------------------------------------------------------------------------
// Argomenti

function scalarToString(value: unknown, cap: number): string | null {
  if (typeof value === 'string') return value.length > cap ? value.slice(0, cap) : value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return null
}

function collectArgs(input: Readonly<Record<string, unknown>>, cap: number): { args: Record<string, string>; oversize: boolean } {
  const args: Record<string, string> = Object.create(null) as Record<string, string>
  let oversize = false
  for (const [key, value] of Object.entries(input)) {
    if (RESERVED_INPUT_KEYS.has(key)) continue
    const scalar = scalarToString(value, cap)
    if (scalar !== null) {
      if (typeof value === 'string' && value.length > cap) oversize = true
      args[key] = scalar
    } else if (Array.isArray(value)) {
      const parts = (value as unknown[]).slice(0, MAX_ARG_VALUES).map(v => scalarToString(v, cap)).filter((v): v is string => v !== null)
      args[key] = parts.join('\n').slice(0, cap)
    } else if (typeof value === 'object' && value !== null) {
      try {
        const json = JSON.stringify(value)
        if (json !== undefined) {
          args[key] = json.length > cap ? json.slice(0, cap) : json
          if (json.length > cap) oversize = true
        }
      } catch {
        args[key] = ''
      }
    }
  }
  return { args, oversize }
}

const quoteArg = (word: string): string => (/^[\w@%+=:,./~\\-]+$/.test(word) ? word : `'${word.replace(/'/g, "'\\''")}'`)

// ---------------------------------------------------------------------------
// API

export function buildFacts(call: CallInput, ctx: EvalContext, resolved?: ResolvedPaths): Facts {
  const prepared = prepare(ctx)
  const cap = ctx.maxArgChars
  const { args, oversize } = collectArgs(call.input, cap)
  const limits = { maxChars: cap, maxSegments: 400, maxDepth: 4 }
  const shellCtx = { env: prepared.env, limits }
  const rawRefs: RawRef[] = fieldRefs(call)
  let command: string | null = null
  let findings: Finding[] = []
  let commandNames: string[] = []
  let truncated = false
  let isShell = false

  const useShellRefs = (refs: readonly PathRef[]): void => {
    for (const ref of refs) rawRefs.push({ raw: ref.raw, field: null, access: ref.access, origin: ref.origin, command: ref.command, cwd: ref.cwd })
  }

  if (SHELL_TOOLS.has(call.tool) && typeof call.input.command === 'string') {
    isShell = true
    command = call.input.command
    const analysis = analyzeShellText(command, shellCtx)
    findings = analysis.findings
    commandNames = analysis.commandNames
    truncated = analysis.truncated || command.length > cap
    useShellRefs(analysis.refs)
  } else if (ARGV_OPS.has(call.tool) && Array.isArray(call.input.argv)) {
    isShell = true
    const argv = (call.input.argv as unknown[]).filter((v): v is string => typeof v === 'string')
    command = argv.map(quoteArg).join(' ')
    const analysis = analyzeArgv(argv, shellCtx)
    findings = analysis.findings
    commandNames = analysis.commandNames
    truncated = analysis.truncated
    useShellRefs(analysis.refs)
    if (typeof call.input.init === 'object' && call.input.init !== null) {
      const cwd = (call.input.init as Record<string, unknown>).cwd
      if (typeof cwd === 'string') rawRefs.push({ raw: cwd, field: 'init.cwd', access: 'unknown', origin: 'field', command: call.tool, cwd: undefined })
    }
  }

  // Un tetto ai percorsi analizzati: input ostile con migliaia di argomenti.
  const limited = rawRefs.slice(0, 200)
  if (rawRefs.length > limited.length) truncated = true
  const paths = limited.map(ref => refToFact(ref, prepared, resolved))
  return { tool: call.tool, source: call.source, via: call.via ?? null, isShell, command, findings, commandNames, paths, args, truncated, oversize }
}

/**
 * Percorsi (`abs`) per cui vale la pena chiedere all'host dove atterrano
 * davvero: solo quelli collocabili. `max` limita le chiamate `$.fs.stat`.
 */
export function wantedRealPaths(facts: Facts, max = 8): string[] {
  const wanted: string[] = []
  for (const fact of facts.paths) {
    if (!fact.path.ok || fact.path.stream !== null) continue
    if (!wanted.includes(fact.path.abs)) wanted.push(fact.path.abs)
    if (wanted.length >= max) break
  }
  return wanted
}
