// Schema JSON delle regole: lettura, validazione rigorosa e compilazione.
//
// Principio guida: un file regole sbagliato NON deve indebolire la policy in
// silenzio. Quindi la validazione e' "tutto o niente": una chiave sconosciuta
// dentro `when` (un refuso come `command` al posto di `commands` renderebbe la
// regola valida per OGNI chiamata), una regex non valida o un id duplicato
// rifiutano l'intero file, e il chiamante resta con il set precedente (o con le
// regole incorporate). Gli avvisi (`warnings`) sono invece solo informativi.
//
// Modello di valutazione (vedi engine.ts):
//   - le regole `locked` (solo deny/ask) si valutano per prime e nessun `allow`
//     le puo' scavalcare;
//   - poi le regole del file nell'ordine in cui sono scritte, poi le incorporate;
//   - `allow`/`deny`/`ask` chiudono la valutazione (la prima che scatta vince),
//     `log` registra e prosegue, `rewrite` trasforma la chiamata prima del giudizio.

import { compileGlob } from './glob'
import type { CompiledGlob } from './glob'
import { PATH_CLASS_IDS } from './paths'
import { COMMAND_CLASSES } from './shell'
import type { Effect, FinalEffect, PathClassId, RuleAccess } from './types'

// ---------------------------------------------------------------------------
// Forma del JSON (come la scrive l'utente)

export type RegexSpec = string | { pattern: string; flags?: string }

export type ArgSpec = {
  equals?: string | number | boolean | ReadonlyArray<string | number | boolean>
  contains?: string | readonly string[]
  regex?: RegexSpec
  glob?: string | readonly string[]
  /** Nega l'intero test; un campo assente conta come "non corrisponde", quindi con `not` scatta. */
  not?: boolean
}

export type PathSpec = {
  classes?: readonly PathClassId[]
  scope?: 'project' | 'outside-project'
  globs?: readonly string[]
  access?: RuleAccess
}

export type RewriteKind = 'git-force-with-lease' | 'strip-no-verify' | 'clamp-arg'
export type RewriteSpec = { kind: RewriteKind; field?: string; max?: number }

export type WhenSpec = {
  tools?: string | readonly string[]
  source?: 'tool' | 'op' | 'any'
  via?: string | readonly string[]
  commands?: string | readonly string[]
  commandNames?: string | readonly string[]
  commandRegex?: RegexSpec
  args?: Readonly<Record<string, ArgSpec>>
  paths?: PathSpec
  truncated?: boolean
}

export type RuleSpec = {
  id: string
  effect: Effect
  description?: string
  reason?: string
  locked?: boolean
  enabled?: boolean
  when?: WhenSpec
  rewrite?: RewriteSpec
}

export type RulesDoc = {
  version?: number
  /** `keep` (default): le regole incorporate non bloccate seguono quelle del file. `off`: restano solo le `locked`. */
  defaults?: 'keep' | 'off'
  /** Esito per le chiamate che nessuna regola copre (solo chiamate dello strumento; le `$` di altre mod passano). */
  unmatched?: FinalEffect
  /** Radici aggiuntive considerate "dentro il progetto". */
  extraRoots?: readonly string[]
  rules?: readonly RuleSpec[]
}

// ---------------------------------------------------------------------------
// Forma compilata

/** Regex utente con i limiti di sicurezza gia' applicati. */
export type SafeRegex = { source: string; flags: string; re: RegExp }

export type CompiledArg = {
  field: string
  not: boolean
  equals: string[] | null
  contains: string[] | null
  regex: SafeRegex | null
  globs: CompiledGlob[] | null
}

export type CompiledPathSpec = {
  classes: ReadonlySet<PathClassId> | null
  scope: 'project' | 'outside-project' | null
  globs: CompiledGlob[] | null
  access: RuleAccess
}

export type CompiledWhen = {
  tools: RegExp[] | null
  source: 'tool' | 'op' | 'any'
  via: ReadonlySet<string> | null
  commands: ReadonlySet<string> | null
  commandNames: ReadonlySet<string> | null
  commandRegex: SafeRegex | null
  args: CompiledArg[]
  paths: CompiledPathSpec | null
  truncated: boolean | null
  /** Nessuna condizione: la regola vale per ogni chiamata. */
  isEmpty: boolean
}

export type RuleOrigin = 'builtin' | 'file'

export type CompiledRule = {
  id: string
  effect: Effect
  description: string
  reason: string | null
  locked: boolean
  origin: RuleOrigin
  when: CompiledWhen
  rewrite: RewriteSpec | null
}

export type Problems = { errors: string[]; warnings: string[] }

export type CompiledDoc = {
  rules: CompiledRule[]
  defaults: 'keep' | 'off'
  unmatched: FinalEffect
  extraRoots: string[]
  problems: Problems
}

export type CompiledRuleSet = {
  /** Passata 1: regole bloccate (deny/ask), nessun allow le scavalca. */
  locked: CompiledRule[]
  /** Passata 2: regole del file poi incorporate; qui stanno anche `log` e `rewrite`. */
  ordered: CompiledRule[]
  unmatched: FinalEffect
  extraRoots: string[]
  warnings: string[]
  ruleCount: number
}

// ---------------------------------------------------------------------------
// Limiti

export const MAX_RULES_TEXT_CHARS = 1_000_000
const MAX_RULES = 500
const MAX_LIST = 200
const MAX_REGEX_CHARS = 300
/** Le regex utente vedono al piu' questi caratteri del testo: argine al ReDoS (vedi README). */
export const REGEX_INPUT_CAP = 8_000
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/
/** Quantificatore su un gruppo che ne contiene uno: `(a+)+`, `(.*)*`, `(\d{1,})+`. */
const NESTED_QUANTIFIER = /\((?:[^()\\]|\\.)*(?:[+*]|\{\d+,\d*\})(?:[^()\\]|\\.)*\)(?:[+*]|\{\d+,\d*\})/
const BACKREFERENCE = /\\[1-9]|\\k</

const RULE_KEYS = new Set(['id', 'effect', 'description', 'reason', 'locked', 'enabled', 'when', 'rewrite'])
const WHEN_KEYS = new Set(['tools', 'source', 'via', 'commands', 'commandNames', 'commandRegex', 'args', 'paths', 'truncated'])
const ARG_KEYS = new Set(['equals', 'contains', 'regex', 'glob', 'not'])
const PATH_KEYS = new Set(['classes', 'scope', 'globs', 'access'])
const REWRITE_KEYS = new Set(['kind', 'field', 'max'])
const DOC_KEYS = new Set(['$schema', 'version', 'description', 'defaults', 'unmatched', 'extraRoots', 'rules'])
const EFFECTS: readonly Effect[] = ['allow', 'deny', 'ask', 'log', 'rewrite']
const REWRITE_KINDS: readonly RewriteKind[] = ['git-force-with-lease', 'strip-no-verify', 'clamp-arg']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

// ---------------------------------------------------------------------------
// Lettura del testo

export type ParsedRules = { ok: true; doc: unknown } | { ok: false; error: string }

/** Parsing tollerante verso i fastidi di Windows (BOM, CRLF); mai un'eccezione. */
export function parseRulesText(text: string): ParsedRules {
  if (typeof text !== 'string') return { ok: false, error: 'il contenuto non e\' testo' }
  if (text.length > MAX_RULES_TEXT_CHARS) return { ok: false, error: `file regole oltre ${MAX_RULES_TEXT_CHARS} caratteri` }
  const clean = text.replace(/^﻿/, '').trim()
  if (clean === '') return { ok: false, error: 'file regole vuoto' }
  try {
    return { ok: true, doc: JSON.parse(clean) as unknown }
  } catch (error) {
    return { ok: false, error: `JSON non valido: ${error instanceof Error ? error.message : String(error)}` }
  }
}

// ---------------------------------------------------------------------------
// Regex sicure

/** Compila una regex utente rifiutando quelle ad alto rischio; ritorna la regex o un messaggio. */
export function compileSafeRegex(spec: unknown): SafeRegex | string {
  const pattern = typeof spec === 'string' ? spec : isRecord(spec) && typeof spec.pattern === 'string' ? spec.pattern : null
  if (pattern === null) return 'la regex deve essere una stringa o { pattern, flags }'
  const rawFlags = isRecord(spec) && typeof spec.flags === 'string' ? spec.flags : ''
  if (pattern === '') return 'regex vuota'
  if (pattern.length > MAX_REGEX_CHARS) return `regex oltre ${MAX_REGEX_CHARS} caratteri`
  if (!/^[ims]*$/.test(rawFlags)) return `flag non ammessi "${rawFlags}" (solo i, m, s)`
  if (NESTED_QUANTIFIER.test(pattern)) return 'quantificatori annidati (rischio ReDoS), riscrivila senza `(x+)+`'
  if (BACKREFERENCE.test(pattern)) return 'riferimenti all\'indietro non ammessi'
  const flags = [...new Set(rawFlags)].join('')
  try {
    return { source: pattern, flags, re: new RegExp(pattern, flags) }
  } catch (error) {
    return `regex non valida: ${error instanceof Error ? error.message : String(error)}`
  }
}

export function testSafeRegex(regex: SafeRegex, text: string): boolean {
  return regex.re.test(text.length > REGEX_INPUT_CAP ? text.slice(0, REGEX_INPUT_CAP) : text)
}

/** `Bash`, `mcp__github__*`, `fs.?rite`: solo `*` e `?`, ancorato, maiuscole significative. */
function wildcardToRegex(pattern: string): RegExp {
  const body = pattern.replace(/[\\^$.+()[\]{}|/-]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')
  return new RegExp('^' + body + '$')
}

// ---------------------------------------------------------------------------
// Compilazione

function stringList(value: unknown, label: string, problems: Problems): string[] | null {
  if (value === undefined) return null
  const list = typeof value === 'string' ? [value] : Array.isArray(value) ? (value as unknown[]) : null
  if (list === null) {
    problems.errors.push(`${label}: atteso una stringa o un elenco di stringhe`)
    return null
  }
  if (list.length === 0 || list.length > MAX_LIST) {
    problems.errors.push(`${label}: l'elenco deve avere da 1 a ${MAX_LIST} elementi`)
    return null
  }
  const out: string[] = []
  for (const item of list) {
    if (typeof item !== 'string' || item.trim() === '') {
      problems.errors.push(`${label}: elementi non validi (servono stringhe non vuote)`)
      return null
    }
    out.push(item.trim())
  }
  return out
}

function unknownKeys(value: Record<string, unknown>, allowed: ReadonlySet<string>, label: string, problems: Problems, asError: boolean): void {
  const bad = Object.keys(value).filter(key => !allowed.has(key))
  if (bad.length === 0) return
  const message = `${label}: chiavi sconosciute ${bad.map(k => `"${k}"`).join(', ')} (ammesse: ${[...allowed].join(', ')})`
  if (asError) problems.errors.push(message)
  else problems.warnings.push(message)
}

function compileArg(field: string, raw: unknown, label: string, problems: Problems): CompiledArg | null {
  if (!isRecord(raw)) {
    problems.errors.push(`${label}: serve un oggetto con equals/contains/regex/glob`)
    return null
  }
  unknownKeys(raw, ARG_KEYS, label, problems, true)
  const arg: CompiledArg = { field, not: raw.not === true, equals: null, contains: null, regex: null, globs: null }
  if (raw.not !== undefined && typeof raw.not !== 'boolean') problems.errors.push(`${label}.not: atteso true/false`)
  if (raw.equals !== undefined) {
    const items = Array.isArray(raw.equals) ? (raw.equals as unknown[]) : [raw.equals]
    if (items.length === 0 || items.length > MAX_LIST || items.some(i => typeof i !== 'string' && typeof i !== 'number' && typeof i !== 'boolean')) {
      problems.errors.push(`${label}.equals: atteso un valore semplice o un elenco`)
    } else {
      arg.equals = items.map(i => String(i))
    }
  }
  arg.contains = stringList(raw.contains, `${label}.contains`, problems)
  if (raw.regex !== undefined) {
    const compiled = compileSafeRegex(raw.regex)
    if (typeof compiled === 'string') problems.errors.push(`${label}.regex: ${compiled}`)
    else arg.regex = compiled
  }
  const globs = stringList(raw.glob, `${label}.glob`, problems)
  if (globs !== null) {
    arg.globs = []
    for (const source of globs) {
      const compiled = compileGlob(source)
      if ('error' in compiled) problems.errors.push(`${label}.glob "${source}": ${compiled.error}`)
      else arg.globs.push(compiled)
    }
  }
  if (arg.equals === null && arg.contains === null && arg.regex === null && arg.globs === null) {
    problems.errors.push(`${label}: serve almeno uno tra equals, contains, regex, glob`)
  }
  return arg
}

function compilePaths(raw: unknown, label: string, problems: Problems): CompiledPathSpec | null {
  if (!isRecord(raw)) {
    problems.errors.push(`${label}: serve un oggetto con classes/scope/globs/access`)
    return null
  }
  unknownKeys(raw, PATH_KEYS, label, problems, true)
  const spec: CompiledPathSpec = { classes: null, scope: null, globs: null, access: 'any' }
  const classes = stringList(raw.classes, `${label}.classes`, problems)
  if (classes !== null) {
    const bad = classes.filter(c => !(PATH_CLASS_IDS as readonly string[]).includes(c))
    if (bad.length > 0) problems.errors.push(`${label}.classes: classi sconosciute ${bad.join(', ')} (note: ${PATH_CLASS_IDS.join(', ')})`)
    spec.classes = new Set(classes as PathClassId[])
  }
  if (raw.scope !== undefined) {
    if (raw.scope === 'project' || raw.scope === 'outside-project') spec.scope = raw.scope
    else problems.errors.push(`${label}.scope: usa "project" o "outside-project"`)
  }
  if (raw.access !== undefined) {
    if (raw.access === 'read' || raw.access === 'write' || raw.access === 'any') spec.access = raw.access
    else problems.errors.push(`${label}.access: usa "read", "write" o "any"`)
  }
  const globs = stringList(raw.globs, `${label}.globs`, problems)
  if (globs !== null) {
    spec.globs = []
    for (const source of globs) {
      const compiled = compileGlob(source)
      if ('error' in compiled) problems.errors.push(`${label}.globs "${source}": ${compiled.error}`)
      else spec.globs.push(compiled)
    }
  }
  return spec
}

function compileWhen(raw: unknown, label: string, problems: Problems): CompiledWhen {
  const when: CompiledWhen = { tools: null, source: 'any', via: null, commands: null, commandNames: null, commandRegex: null, args: [], paths: null, truncated: null, isEmpty: true }
  if (raw === undefined) return when
  if (!isRecord(raw)) {
    problems.errors.push(`${label}: serve un oggetto`)
    return when
  }
  unknownKeys(raw, WHEN_KEYS, label, problems, true)
  const tools = stringList(raw.tools, `${label}.tools`, problems)
  if (tools !== null) when.tools = tools.map(wildcardToRegex)
  if (raw.source !== undefined) {
    if (raw.source === 'tool' || raw.source === 'op' || raw.source === 'any') when.source = raw.source
    else problems.errors.push(`${label}.source: usa "tool", "op" o "any"`)
  }
  const via = stringList(raw.via, `${label}.via`, problems)
  if (via !== null) when.via = new Set(via)
  const commands = stringList(raw.commands, `${label}.commands`, problems)
  if (commands !== null) {
    const bad = commands.filter(c => !COMMAND_CLASSES.includes(c))
    if (bad.length > 0) problems.errors.push(`${label}.commands: classi sconosciute ${bad.join(', ')} (note: ${COMMAND_CLASSES.join(', ')})`)
    when.commands = new Set(commands)
  }
  const names = stringList(raw.commandNames, `${label}.commandNames`, problems)
  if (names !== null) when.commandNames = new Set(names.map(n => n.toLowerCase()))
  if (raw.commandRegex !== undefined) {
    const compiled = compileSafeRegex(raw.commandRegex)
    if (typeof compiled === 'string') problems.errors.push(`${label}.commandRegex: ${compiled}`)
    else when.commandRegex = compiled
  }
  if (raw.args !== undefined) {
    if (!isRecord(raw.args) || Object.keys(raw.args).length === 0) {
      problems.errors.push(`${label}.args: serve un oggetto { campo: test }`)
    } else {
      for (const [field, spec] of Object.entries(raw.args)) {
        const arg = compileArg(field, spec, `${label}.args.${field}`, problems)
        if (arg !== null) when.args.push(arg)
      }
    }
  }
  if (raw.paths !== undefined) when.paths = compilePaths(raw.paths, `${label}.paths`, problems)
  if (raw.truncated !== undefined) {
    if (typeof raw.truncated === 'boolean') when.truncated = raw.truncated
    else problems.errors.push(`${label}.truncated: atteso true/false`)
  }
  when.isEmpty =
    when.tools === null && when.source === 'any' && when.via === null && when.commands === null && when.commandNames === null && when.commandRegex === null && when.args.length === 0 && when.paths === null && when.truncated === null
  return when
}

function compileRewrite(raw: unknown, label: string, problems: Problems): RewriteSpec | null {
  if (!isRecord(raw)) {
    problems.errors.push(`${label}: serve un oggetto { kind }`)
    return null
  }
  unknownKeys(raw, REWRITE_KEYS, label, problems, true)
  if (typeof raw.kind !== 'string' || !(REWRITE_KINDS as readonly string[]).includes(raw.kind)) {
    problems.errors.push(`${label}.kind: usa uno tra ${REWRITE_KINDS.join(', ')}`)
    return null
  }
  const spec: RewriteSpec = { kind: raw.kind as RewriteKind }
  if (spec.kind === 'clamp-arg') {
    if (typeof raw.field !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(raw.field)) problems.errors.push(`${label}.field: nome del campo numerico da limitare`)
    else spec.field = raw.field
    if (typeof raw.max !== 'number' || !Number.isFinite(raw.max) || raw.max <= 0) problems.errors.push(`${label}.max: numero positivo`)
    else spec.max = raw.max
  } else if (raw.field !== undefined || raw.max !== undefined) {
    problems.warnings.push(`${label}: field/max servono solo a clamp-arg`)
  }
  return spec
}

function compileRule(raw: unknown, index: number, origin: RuleOrigin, problems: Problems): CompiledRule | null {
  const where = `regola #${index + 1}`
  if (!isRecord(raw)) {
    problems.errors.push(`${where}: serve un oggetto`)
    return null
  }
  const id = typeof raw.id === 'string' ? raw.id : ''
  const label = id === '' ? where : `regola "${id}"`
  if (!ID_PATTERN.test(id)) {
    problems.errors.push(`${where}: id mancante o non valido (lettere, cifre, . _ : -, max 64)`)
    return null
  }
  unknownKeys(raw, RULE_KEYS, label, problems, true)
  if (typeof raw.effect !== 'string' || !(EFFECTS as readonly string[]).includes(raw.effect)) {
    problems.errors.push(`${label}: effect deve essere uno tra ${EFFECTS.join(', ')}`)
    return null
  }
  const effect = raw.effect as Effect
  if (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') problems.errors.push(`${label}.enabled: atteso true/false`)
  if (raw.locked !== undefined && typeof raw.locked !== 'boolean') problems.errors.push(`${label}.locked: atteso true/false`)
  if (raw.description !== undefined && typeof raw.description !== 'string') problems.errors.push(`${label}.description: attesa una stringa`)
  if (raw.reason !== undefined && typeof raw.reason !== 'string') problems.errors.push(`${label}.reason: attesa una stringa`)
  let locked = raw.locked === true
  if (locked && effect !== 'deny' && effect !== 'ask') {
    problems.warnings.push(`${label}: locked ha senso solo con deny/ask, ignorato`)
    locked = false
  }
  const when = compileWhen(raw.when, `${label}.when`, problems)
  let rewrite: RewriteSpec | null = null
  if (effect === 'rewrite') {
    if (raw.rewrite === undefined) problems.errors.push(`${label}: effect "rewrite" richiede il campo rewrite`)
    else rewrite = compileRewrite(raw.rewrite, `${label}.rewrite`, problems)
  } else if (raw.rewrite !== undefined) {
    problems.errors.push(`${label}: il campo rewrite e' ammesso solo con effect "rewrite"`)
  }
  if (when.isEmpty && (effect === 'deny' || effect === 'ask' || effect === 'allow')) {
    problems.warnings.push(`${label}: nessuna condizione, vale per ogni chiamata`)
  }
  if (raw.enabled === false) return null
  return {
    id,
    effect,
    description: typeof raw.description === 'string' ? raw.description.slice(0, 300) : '',
    reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 500) : null,
    locked,
    origin,
    when,
    rewrite,
  }
}

/**
 * Valida e compila un documento. `reservedIds`: id delle regole bloccate
 * incorporate, che un file non puo' riusare (sostituirle sarebbe aggirarle).
 */
export function compileRulesDoc(raw: unknown, origin: RuleOrigin, reservedIds: ReadonlySet<string> = new Set()): CompiledDoc {
  const problems: Problems = { errors: [], warnings: [] }
  const doc: CompiledDoc = { rules: [], defaults: 'keep', unmatched: 'allow', extraRoots: [], problems }
  if (!isRecord(raw)) {
    problems.errors.push('la radice del file deve essere un oggetto { rules: [...] }')
    return doc
  }
  unknownKeys(raw, DOC_KEYS, 'file', problems, false)
  if (raw.version !== undefined && raw.version !== 1) problems.errors.push(`version ${String(raw.version)} non supportata (qui: 1)`)
  if (raw.defaults !== undefined) {
    if (raw.defaults === 'keep' || raw.defaults === 'off') doc.defaults = raw.defaults
    else problems.errors.push('defaults: usa "keep" o "off"')
  }
  if (raw.unmatched !== undefined) {
    if (raw.unmatched === 'allow' || raw.unmatched === 'deny' || raw.unmatched === 'ask') doc.unmatched = raw.unmatched
    else problems.errors.push('unmatched: usa "allow", "ask" o "deny"')
  }
  const roots = stringList(raw.extraRoots, 'extraRoots', problems)
  if (roots !== null) doc.extraRoots = roots
  const rules = raw.rules === undefined ? [] : raw.rules
  if (!Array.isArray(rules)) {
    problems.errors.push('rules: atteso un elenco')
    return doc
  }
  if (rules.length > MAX_RULES) {
    problems.errors.push(`rules: oltre ${MAX_RULES} regole`)
    return doc
  }
  const seen = new Set<string>()
  rules.forEach((item: unknown, index: number) => {
    const rule = compileRule(item, index, origin, problems)
    const id = isRecord(item) && typeof item.id === 'string' ? item.id : null
    if (id !== null) {
      if (seen.has(id)) problems.errors.push(`regola "${id}": id duplicato`)
      seen.add(id)
      if (origin === 'file' && reservedIds.has(id)) problems.errors.push(`regola "${id}": id riservato a una regola bloccata incorporata`)
    }
    if (rule !== null) doc.rules.push(rule)
  })
  return doc
}

/** Combina regole incorporate e regole del file nelle due passate di valutazione. */
export function composeRuleSet(builtin: CompiledDoc, user: CompiledDoc | null): CompiledRuleSet {
  const userRules = user === null ? [] : user.rules
  const userIds = new Set(userRules.map(r => r.id))
  const builtinLocked = builtin.rules.filter(r => r.locked)
  const builtinFree = builtin.rules.filter(r => !r.locked)
  const userLocked = userRules.filter(r => r.locked)
  const userFree = userRules.filter(r => !r.locked)
  const keepDefaults = user === null || user.defaults === 'keep'
  const locked = [...builtinLocked, ...userLocked]
  // Una regola del file con lo stesso id di una incorporata NON bloccata la sostituisce.
  const ordered = [...userFree, ...(keepDefaults ? builtinFree.filter(r => !userIds.has(r.id)) : [])]
  const warnings = [...builtin.problems.warnings, ...(user === null ? [] : user.problems.warnings)]
  if (user !== null && user.defaults === 'off') warnings.push('defaults "off": restano attive solo le regole bloccate incorporate')
  return {
    locked,
    ordered,
    unmatched: user === null ? builtin.unmatched : user.unmatched,
    extraRoots: user === null ? builtin.extraRoots : [...builtin.extraRoots, ...user.extraRoots],
    warnings,
    ruleCount: locked.length + ordered.length,
  }
}
