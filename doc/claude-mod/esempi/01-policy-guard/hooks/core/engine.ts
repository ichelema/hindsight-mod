// Il motore di valutazione: dalle regole compilate e da una chiamata a una
// decisione. Puro e deterministico (stessi input, stessa decisione): tutto cio'
// che dipende dall'ambiente (home, radice, link risolti) entra da `EvalContext`
// e `ResolvedPaths`, tutto cio' che dipende dall'utente (risposte a `ask`,
// approvazioni di sessione) entra da `EvalOptions`.
//
// Ordine, in sintesi:
//   0. `rewrite`: le regole di riscrittura che scattano trasformano la chiamata
//      (se le riscritture sono attive; in audit si calcolano ma non si applicano);
//   1. regole `locked` (deny/ask) sulla chiamata da giudicare: nessun allow le batte;
//   2. regole del file, poi incorporate: `log` registra e prosegue, la prima tra
//      allow/deny/ask decide;
//   3. nessuna regola: `unmatched` (solo per gli strumenti; le chiamate `$` passano).

import { buildFacts, homeSegmentsOf } from './facts'
import type { Facts, PathFact, ResolvedPaths } from './facts'
import { matchGlob } from './glob'
import { normalizePath } from './paths'
import { summarizeCall, clip } from './redact'
import { planRewrite } from './rewrite'
import { testSafeRegex } from './rules'
import type { CompiledArg, CompiledPathSpec, CompiledRule, CompiledRuleSet, CompiledWhen, RuleOrigin } from './rules'
import type { Finding } from './shell'
import type { CallInput, EvalContext, FinalEffect } from './types'

export type EvalOptions = {
  /** Id delle regole `ask` che l'utente ha approvato "per la sessione". */
  approvals: readonly string[]
  /** Percorsi reali (link seguiti) gia' risolti dall'adapter. */
  resolved?: ResolvedPaths
  /** false = audit: le riscritture si calcolano ma non si applicano. */
  rewrite: boolean
}

export type Decision = {
  effect: FinalEffect
  /** Regola decisiva; null = nessuna regola (vale `unmatched`). */
  rule: string | null
  ruleOrigin: RuleOrigin | null
  ruleDescription: string
  ruleReason: string | null
  locked: boolean
  /** Tutte le regole scattate, nell'ordine (anche log e rewrite). */
  matched: string[]
  /** Prova leggibile della regola decisiva. */
  evidence: string
  /** Campi dell'input da cambiare (vuoto = nessuna riscrittura applicata). */
  changes: Record<string, unknown>
  /** Descrizione delle riscritture (applicate, o possibili in audit). */
  rewrites: string[]
  wouldRewrite: boolean
  /** Una `ask` gia' approvata per la sessione. */
  approved: boolean
  flags: string[]
  summary: string
}

// ---------------------------------------------------------------------------
// Test delle singole condizioni

const ACCESS_IT: Record<string, string> = { read: 'lettura', write: 'scrittura', unknown: 'accesso incerto' }

function testArg(arg: CompiledArg, facts: Facts, ctx: EvalContext): boolean {
  const value = facts.args[arg.field]
  let ok = false
  if (value !== undefined) {
    ok = true
    if (arg.equals !== null && !arg.equals.includes(value)) ok = false
    if (ok && arg.contains !== null) {
      const lowered = value.toLowerCase()
      if (!arg.contains.some(needle => lowered.includes(needle.toLowerCase()))) ok = false
    }
    if (ok && arg.regex !== null && !testSafeRegex(arg.regex, value)) ok = false
    if (ok && arg.globs !== null) {
      const path = normalizePath(value, { platform: ctx.platform, cwd: ctx.cwd, home: ctx.home })
      const home = homeSegmentsOf(ctx)
      if (!path.ok || !arg.globs.some(glob => matchGlob(glob, path, home))) ok = false
    }
  }
  return arg.not ? !ok : ok
}

function testPath(spec: CompiledPathSpec, fact: PathFact, ctx: EvalContext): boolean {
  if (spec.access === 'write' && fact.access === 'read') return false
  if (spec.access === 'read' && fact.access === 'write') return false
  const classes = spec.classes
  if (classes !== null && !fact.classes.some(tag => classes.has(tag))) return false
  if (spec.scope === 'project' && fact.scope !== 'project') return false
  if (spec.scope === 'outside-project' && fact.scope === 'project') return false
  if (spec.globs !== null) {
    const home = homeSegmentsOf(ctx)
    const globs = spec.globs
    const hit = globs.some(glob => matchGlob(glob, fact.path, home) || (fact.real !== null && matchGlob(glob, fact.real, home)))
    if (!hit) return false
  }
  return true
}

const findingText = (finding: Finding): string => `comando ${finding.cls}: ${clip(finding.text, 100)}`

function pathText(fact: PathFact): string {
  const tags = fact.classes.length > 0 ? ` [${fact.classes.join(', ')}]` : ''
  const where = fact.scope === 'project' ? '' : fact.scope === 'unplaceable' ? ', non collocabile' : ', fuori dal progetto'
  const link = fact.real !== null && fact.real.abs !== fact.path.abs ? ` -> ${fact.real.abs}` : ''
  return `percorso ${clip(fact.shown, 120)}${link}${tags} (${ACCESS_IT[fact.access] ?? fact.access}${where})`
}

/** Valuta `when` sui fatti. Ritorna la prova (testo) se la regola scatta, altrimenti null. */
export function matchWhen(when: CompiledWhen, facts: Facts, ctx: EvalContext): string | null {
  if (when.source !== 'any' && when.source !== facts.source) return null
  const tools = when.tools
  if (tools !== null && !tools.some(re => re.test(facts.tool))) return null
  if (when.via !== null && (facts.via === null || !when.via.has(facts.via))) return null
  if (when.truncated !== null && facts.truncated !== when.truncated) return null
  const evidence: string[] = []

  let matchedFindings: Finding[] = []
  if (when.commands !== null) {
    const wanted = when.commands
    matchedFindings = facts.findings.filter(f => wanted.has(f.cls))
    if (matchedFindings.length === 0) return null
    const first = matchedFindings[0]
    if (first !== undefined) evidence.push(findingText(first))
  }
  if (when.commandNames !== null) {
    const wanted = when.commandNames
    const name = facts.commandNames.find(n => wanted.has(n))
    if (name === undefined) return null
    evidence.push(`comando ${name}`)
  }
  if (when.commandRegex !== null) {
    if (facts.command === null || !testSafeRegex(when.commandRegex, facts.command)) return null
    evidence.push(`il comando corrisponde a /${clip(when.commandRegex.source, 60)}/`)
  }
  for (const arg of when.args) {
    if (!testArg(arg, facts, ctx)) return null
    const value = facts.args[arg.field]
    evidence.push(`argomento ${arg.field}${value === undefined ? ' assente' : `=${clip(value.replace(/\s+/g, ' '), 80)}`}`)
  }
  if (when.paths !== null) {
    // Con `commands` e `paths` insieme conta solo cio' che quei comandi toccano:
    // `rm -rf build && cat /etc/hosts` non e' "rm -rf fuori dal progetto".
    const targets = new Set(matchedFindings.flatMap(f => f.targets))
    const scoped = targets.size > 0 ? facts.paths.filter(p => targets.has(p.raw)) : facts.paths
    const spec = when.paths
    const hit = scoped.find(p => testPath(spec, p, ctx))
    if (hit === undefined) return null
    evidence.push(pathText(hit))
  }
  if (when.truncated === true) evidence.push('input troppo grande o complesso per essere analizzato per intero')
  if (evidence.length === 0) evidence.push(`strumento ${facts.tool}`)
  return evidence.slice(0, 3).join('; ')
}

// ---------------------------------------------------------------------------
// Valutazione

function flagsOf(facts: Facts): string[] {
  const flags: string[] = []
  if (facts.truncated) flags.push('truncated')
  if (facts.oversize) flags.push('oversize')
  if (facts.paths.some(p => p.scope === 'unplaceable')) flags.push('unplaceable')
  if (facts.paths.some(p => p.real !== null && p.real.abs !== p.path.abs)) flags.push('symlink')
  return flags
}

export function evaluate(call: CallInput, ctx: EvalContext, set: CompiledRuleSet, options: EvalOptions): Decision {
  const original = buildFacts(call, ctx, options.resolved)
  let current = call
  let facts = original
  const matched: string[] = []
  const changes: Record<string, unknown> = {}
  const notes: string[] = []

  // 0. Riscritture, in ordine; ognuna vede il risultato della precedente.
  for (const rule of set.ordered) {
    if (rule.effect !== 'rewrite' || rule.rewrite === null || notes.length >= 8) continue
    if (matchWhen(rule.when, facts, ctx) === null) continue
    const plan = planRewrite(rule.rewrite, current, facts)
    if (plan === null) continue
    Object.assign(changes, plan.changes)
    current = { ...current, input: { ...current.input, ...plan.changes } }
    facts = buildFacts(current, ctx, options.resolved)
    notes.push(`${plan.note} [${rule.id}]`)
    matched.push(rule.id)
  }
  const applied = options.rewrite && notes.length > 0
  const judged = applied ? facts : original

  const done = (rule: CompiledRule | null, effect: FinalEffect, evidence: string): Decision => {
    const approved = effect === 'ask' && rule !== null && options.approvals.includes(rule.id)
    const flags = flagsOf(judged)
    if (rule !== null && rule.locked) flags.push('locked')
    if (approved) flags.push('approved')
    return {
      effect: approved ? 'allow' : effect,
      rule: rule === null ? null : rule.id,
      ruleOrigin: rule === null ? null : rule.origin,
      ruleDescription: rule === null ? '' : rule.description,
      ruleReason: rule === null ? null : rule.reason,
      locked: rule !== null && rule.locked,
      matched,
      evidence,
      // Una decisione che non lascia passare la chiamata non riscrive nulla.
      changes: applied && (effect === 'allow' || approved || effect === 'ask') ? changes : {},
      rewrites: notes,
      wouldRewrite: !options.rewrite && notes.length > 0,
      approved,
      flags,
      summary: summarizeCall(call),
    }
  }

  // 1. Regole bloccate.
  for (const rule of set.locked) {
    const hit = matchWhen(rule.when, judged, ctx)
    if (hit === null) continue
    matched.push(rule.id)
    return done(rule, rule.effect === 'ask' ? 'ask' : 'deny', hit)
  }
  // 2. Regole ordinarie.
  for (const rule of set.ordered) {
    if (rule.effect === 'rewrite') continue
    const hit = matchWhen(rule.when, judged, ctx)
    if (hit === null) continue
    matched.push(rule.id)
    if (rule.effect === 'log') continue
    return done(rule, rule.effect as FinalEffect, hit)
  }
  // 3. Nessuna regola decide.
  const fallback: FinalEffect = call.source === 'tool' ? set.unmatched : 'allow'
  return done(null, fallback, fallback === 'allow' ? '' : `nessuna regola copre ${call.tool} e unmatched=${set.unmatched}`)
}
