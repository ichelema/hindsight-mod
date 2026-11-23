// Tutti i testi che policy-guard produce, in un posto solo e senza `$`:
//   - per il MODELLO: il motivo di un deny (deve dire cosa fare, non solo "no");
//   - per l'UTENTE: la domanda di conferma e le risposte ai comandi /policy.
// Tenere i testi qui rende il comportamento verificabile con test puri e le
// parole coerenti tra deny, `/policy why` e dialog.

import type { Decision } from './engine'
import { clip, oneLine } from './redact'
import type { CompiledRule, CompiledRuleSet } from './rules'
import type { AskOutcome, Counters, Ledger, LedgerEntry, Mode, RulesInfo, SessionInfo } from './types'
import { ASK_DENY, ASK_ONCE, ASK_SESSION } from './outcome'

export const PLUGIN_NAME = 'policy-guard'

const ASK_TEXT: Record<AskOutcome, string> = {
  allowed: 'consentita una volta dall\'utente',
  'allowed-session': 'consentita per la sessione dall\'utente',
  denied: 'l\'utente ha negato',
  timeout: 'nessuna risposta entro il tempo limite',
  headless: 'nessun utente a cui chiedere (esecuzione senza interfaccia): negata per policy',
  'headless-allowed': 'nessun utente a cui chiedere: consentita da headlessPolicy=allow',
  closed: 'il dialog e\' stato chiuso senza una risposta',
  aborted: 'il turno e\' stato interrotto mentre si attendeva la risposta',
  unsupported: 'la chiamata viene da un\'altra mod: nessun dialog possibile, negata per policy',
}

export const askOutcomeText = (outcome: AskOutcome): string => ASK_TEXT[outcome]

const FALLBACK_REASON: Record<string, string> = {
  deny: 'La regola vieta questa azione.',
  ask: 'La regola chiede conferma all\'utente per questa azione.',
}

// ---------------------------------------------------------------------------
// Per il modello

/** Il testo che il modello riceve quando la chiamata e' negata. Spiega, e dice come proseguire. */
export function denyMessage(decision: Decision, ask: AskOutcome | null, timeoutSeconds: number): string {
  const lines: string[] = [`${PLUGIN_NAME}: chiamata negata.`]
  if (decision.rule !== null) {
    const lock = decision.locked ? ' (regola bloccata)' : ''
    lines.push(`Regola: ${decision.rule}${lock}${decision.ruleDescription === '' ? '' : ` - ${decision.ruleDescription}`}`)
  } else {
    lines.push('Nessuna regola copre questa chiamata e la politica di default e\' negare.')
  }
  const custom = decision.ruleReason
  if (custom !== null && custom !== '') lines.push(`Perche': ${custom}`)
  else if (decision.rule !== null && ask === null) lines.push(`Perche': ${FALLBACK_REASON.deny ?? ''}`)
  if (decision.evidence !== '') lines.push(`Prova: ${decision.evidence}`)
  if (ask !== null) {
    const extra = ask === 'timeout' ? ` (${timeoutSeconds} s)` : ''
    lines.push(`Esito della conferma: ${ASK_TEXT[ask]}${extra}.`)
  }
  if (ask === 'denied') lines.push('L\'utente ha detto di no: non riprovare la stessa azione, proponi un\'alternativa.')
  else if (ask === 'timeout' || ask === 'closed' || ask === 'aborted') lines.push('Puoi riprovare piu\' tardi o chiedere all\'utente di confermare nel testo.')
  else if (decision.locked) lines.push('Questa regola non si aggira: scegli un\'altra strada.')
  else lines.push('Scegli un\'alternativa che rispetti la regola, oppure spiega all\'utente cosa ti serve (puo\' vedere i dettagli con /policy why).')
  return lines.join('\n')
}

/** Guardia fallita: nessuna regola ha potuto decidere, quindi si nega per prudenza. */
export function failClosedMessage(why: string): string {
  return `${PLUGIN_NAME}: chiamata negata per prudenza, la guardia non e' riuscita a valutarla (${clip(oneLine(why), 120)}). Riprova; se succede ancora l'utente puo' controllare /policy status.`
}

/** Nota per il modello quando la chiamata e' stata riscritta: deve sapere che cio' che gira non e' cio' che ha scritto. */
export function rewriteContext(decision: Decision): string {
  return `${PLUGIN_NAME}: la chiamata e' stata modificata prima dell'esecuzione. ${decision.rewrites.join(' ')} Il comando eseguito non e' identico a quello che avevi scritto.`
}

// ---------------------------------------------------------------------------
// Per l'utente

export function askPrompt(decision: Decision, timeoutSeconds: number): { question: string; options: string[]; header: string } {
  const parts: string[] = []
  parts.push(`${PLUGIN_NAME}: ${decision.ruleDescription === '' ? 'questa azione richiede conferma' : decision.ruleDescription}`)
  if (decision.summary !== '') parts.push(`Chiamata: ${clip(decision.summary, 160)}`)
  if (decision.evidence !== '') parts.push(`Prova: ${clip(decision.evidence, 200)}`)
  if (decision.rewrites.length > 0) parts.push(`Verra' anche modificata: ${decision.rewrites.join(' ')}`)
  parts.push(`Regola ${decision.rule ?? 'unmatched'}. Senza risposta entro ${timeoutSeconds} s viene negata.`)
  let question = parts.join('\n')
  question = clip(question, 900).replace(/[.?!:\s]+$/, '') + '. Consentire?'
  return { question, options: [ASK_ONCE, ASK_SESSION, ASK_DENY], header: 'Policy' }
}

const pad = (n: number): string => String(n).padStart(2, '0')

export function formatTime(ms: number): string {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return '?'
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC`
}

/** Compatta un nome di file per l'export: 20261010-120001 */
export function stamp(ms: number): string {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return 'unknown'
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`
}

export function statusLineText(counters: Counters, mode: Mode): string {
  const head = mode === 'audit' ? 'policy (audit)' : 'policy'
  if (mode === 'audit') return `${head}: ${counters.total} chiamate, ${counters.wouldDeny} negherei, ${counters.wouldAsk} chiederei`
  return `${head}: ${counters.allowed} ok, ${counters.denied} negate${counters.asked > 0 ? `, ${counters.asked} chieste` : ''}${counters.rewritten > 0 ? `, ${counters.rewritten} riscritte` : ''}`
}

export function toastText(decision: Decision, final: 'allow' | 'deny', ask: AskOutcome | null, mode: Mode): string {
  const what = clip(decision.summary === '' ? 'chiamata' : decision.summary, 80)
  const rule = decision.rule ?? 'default'
  if (mode === 'audit') return `audit: in enforce sarebbe ${decision.effect === 'deny' ? 'negata' : 'sottoposta a conferma'} (${rule}): ${what}`
  if (final === 'deny') return `negato (${rule}): ${what}${ask === 'timeout' ? ' [timeout]' : ''}`
  return `consentito dopo conferma (${rule}): ${what}`
}

export function findRule(set: CompiledRuleSet, id: string): CompiledRule | null {
  return [...set.locked, ...set.ordered].find(rule => rule.id === id) ?? null
}

/** `/policy why`: la storia completa di una voce del ledger. */
export function explainEntry(entry: LedgerEntry, set: CompiledRuleSet | null): string {
  const rule = entry.rule === null || set === null ? null : findRule(set, entry.rule)
  const lines: string[] = []
  lines.push(`Chiamata #${entry.n} (${entry.tool}${entry.via === null ? '' : ` da ${entry.via}`}) - ${formatTime(entry.t)} - sessione ${entry.sid}`)
  lines.push(`  cosa:       ${entry.summary === '' ? '(vuoto)' : entry.summary}`)
  const verdict = entry.decision === 'deny' ? 'NEGATA' : 'consentita'
  const audit = entry.mode === 'audit' && entry.would !== 'allow' ? ` (audit: in enforce sarebbe stata ${entry.would === 'deny' ? 'negata' : 'sottoposta a conferma'})` : ''
  lines.push(`  decisione:  ${verdict}${audit}`)
  if (entry.would !== entry.decision && !(entry.mode === 'audit')) lines.push(`  la policy voleva: ${entry.would}`)
  if (entry.ask !== null) lines.push(`  conferma:   ${ASK_TEXT[entry.ask]}`)
  if (entry.rule !== null) {
    const description = rule === null ? '(regola non piu\' presente)' : rule.description
    lines.push(`  regola:     ${entry.rule}${rule !== null && rule.locked ? ' [bloccata]' : ''}${description === '' ? '' : ` - ${description}`}`)
  } else if (entry.would !== 'allow') {
    lines.push('  regola:     nessuna (politica di default "unmatched")')
  }
  if (entry.evidence !== '') lines.push(`  prova:      ${entry.evidence}`)
  if (entry.reason !== '') lines.push(`  motivo:     ${entry.reason}`)
  if (entry.matched.length > 0) lines.push(`  scattate:   ${entry.matched.join(', ')}`)
  for (const note of entry.rewrote) lines.push(`  riscritta:  ${note}`)
  if (entry.flags.length > 0) lines.push(`  marcatori:  ${entry.flags.join(', ')}`)
  lines.push(`  modalita':  ${entry.mode}`)
  if (entry.decision === 'deny' && !(rule !== null && rule.locked)) lines.push('Per cambiare l\'esito aggiungi una regola al file regole e lancia /policy reload.')
  return lines.join('\n')
}

export function renderRules(set: CompiledRuleSet, info: RulesInfo, filter: string | null): string {
  const all: Array<{ rule: CompiledRule; pass: string }> = [
    ...set.locked.map(rule => ({ rule, pass: 'bloccate' })),
    ...set.ordered.map(rule => ({ rule, pass: 'ordine' })),
  ]
  const wanted = filter === null ? all : all.filter(({ rule }) => rule.id === filter || rule.effect === filter || rule.origin === filter)
  const lines: string[] = []
  lines.push(`Regole attive: ${set.ruleCount} (${info.source === 'file' ? `file ${info.path ?? ''}` : 'solo incorporate'}), revisione ${info.revision}, unmatched=${set.unmatched}`)
  if (wanted.length === 0) lines.push(filter === null ? '(nessuna regola)' : `Nessuna regola con id, effetto o origine "${filter}".`)
  for (const { rule, pass } of wanted) {
    const tags = [rule.effect, pass === 'bloccate' ? 'BLOCCATA' : rule.origin === 'file' ? 'file' : 'incorporata'].join(' | ')
    lines.push(`- ${rule.id} [${tags}]${rule.description === '' ? '' : ` ${rule.description}`}`)
    if (filter === rule.id) {
      if (rule.reason !== null) lines.push(`    motivo: ${rule.reason}`)
      lines.push(`    condizioni: ${describeWhen(rule)}`)
    }
  }
  if (info.warnings.length > 0) lines.push(`Avvisi: ${info.warnings.slice(0, 5).join(' | ')}`)
  if (info.error !== null) lines.push(`Ultimo errore di caricamento (set precedente ancora attivo): ${info.error}`)
  return lines.join('\n')
}

function describeWhen(rule: CompiledRule): string {
  const when = rule.when
  const parts: string[] = []
  if (when.source !== 'any') parts.push(`source=${when.source}`)
  if (when.tools !== null) parts.push(`tools=${when.tools.map(re => re.source).join('|')}`)
  if (when.via !== null) parts.push(`via=${[...when.via].join(',')}`)
  if (when.commands !== null) parts.push(`commands=${[...when.commands].join(',')}`)
  if (when.commandNames !== null) parts.push(`commandNames=${[...when.commandNames].join(',')}`)
  if (when.commandRegex !== null) parts.push(`commandRegex=/${when.commandRegex.source}/${when.commandRegex.flags}`)
  for (const arg of when.args) parts.push(`args.${arg.field}${arg.not ? ' NOT' : ''}`)
  if (when.paths !== null) {
    const p = when.paths
    const bits: string[] = []
    if (p.classes !== null) bits.push(`classi ${[...p.classes].join('/')}`)
    if (p.scope !== null) bits.push(p.scope)
    if (p.globs !== null) bits.push(`glob ${p.globs.map(g => g.source).join(', ')}`)
    bits.push(`accesso ${p.access}`)
    parts.push(`paths(${bits.join('; ')})`)
  }
  if (when.truncated !== null) parts.push(`truncated=${String(when.truncated)}`)
  if (rule.rewrite !== null) parts.push(`rewrite=${rule.rewrite.kind}`)
  return parts.length === 0 ? '(sempre)' : parts.join(' ; ')
}

export function renderAudit(entries: readonly LedgerEntry[], limit: number, totalInLedger: number): string {
  if (entries.length === 0) return `Il ledger non ha voci che corrispondono (${totalInLedger} totali).`
  const shown = entries.slice(-limit)
  const lines = shown.map(entry => {
    const verdict = entry.decision === 'deny' ? 'NO ' : 'ok '
    const ask = entry.ask === null ? '' : ` ask:${entry.ask}`
    const audit = entry.mode === 'audit' && entry.would !== 'allow' ? ` (audit: ${entry.would})` : ''
    return `${entry.sid}#${entry.n} ${formatTime(entry.t).slice(11, 19)} ${verdict}${entry.tool}${entry.via === null ? '' : `<${entry.via}`} ${entry.rule ?? '-'}${ask}${audit} ${clip(entry.summary, 70)}`
  })
  return [`Ultime ${shown.length} di ${entries.length} voci (${totalInLedger} nel ledger):`, ...lines].join('\n')
}

export function renderStatus(input: {
  config: { mode: Mode; askTimeoutSeconds: number; ledgerSize: number; headlessPolicy: string; rulesFile: string | null }
  session: SessionInfo | undefined
  counters: Counters
  rules: RulesInfo | undefined
  ledger: Ledger
  set: CompiledRuleSet | null
  approvals: readonly string[]
}): string {
  const { config, session, counters, rules, ledger, set, approvals } = input
  const lines: string[] = []
  lines.push(`policy-guard - modalita': ${config.mode}${config.mode === 'audit' ? ' (registra, non blocca)' : ''}`)
  if (session !== undefined) lines.push(`Sessione ${session.sid.slice(0, 8)}: ${session.isInteractive ? 'interattiva' : 'senza interfaccia (-p/SDK)'}, ${session.platform}, cwd ${session.cwd}`)
  if (rules !== undefined) {
    lines.push(`Regole: ${rules.ruleCount} da ${rules.source === 'file' ? rules.path ?? 'file' : 'solo incorporate'} (revisione ${rules.revision}${set === null ? '' : `, ${set.locked.length} bloccate, unmatched=${set.unmatched}`})`)
    if (config.rulesFile !== null && rules.source === 'defaults') lines.push(`  attenzione: rulesFile "${config.rulesFile}" non caricato${rules.error === null ? '' : `: ${rules.error}`}`)
    if (rules.error !== null && rules.source === 'file') lines.push(`  ultimo reload fallito (set precedente attivo): ${rules.error}`)
    for (const warning of rules.warnings.slice(0, 5)) lines.push(`  avviso: ${warning}`)
  }
  lines.push(
    `Conteggi: ${counters.total} chiamate - ${counters.allowed} consentite, ${counters.denied} negate, ${counters.asked} con domanda (${counters.askAllowed} si', ${counters.askDenied} no), ${counters.rewritten} riscritte, ${counters.logged} registrate`,
  )
  if (counters.wouldDeny + counters.wouldAsk > 0) lines.push(`Audit: ${counters.wouldDeny} sarebbero state negate, ${counters.wouldAsk} avrebbero chiesto conferma`)
  if (counters.failClosed + counters.errors > 0) lines.push(`Guasti assorbiti: ${counters.failClosed} decise dal .catch (fail-closed), ${counters.errors} errori interni`)
  lines.push(`Ledger: ${ledger.entries.length}/${config.ledgerSize} voci (schema ${ledger.schema}). Approvazioni di sessione: ${approvals.length === 0 ? 'nessuna' : approvals.join(', ')}`)
  lines.push(`Domande: timeout ${config.askTimeoutSeconds} s, senza utente: ${config.headlessPolicy}`)
  return lines.join('\n')
}

export const HELP_TEXT = [
  'Uso: /policy <sottocomando>',
  '  status               modalita\', regole attive, contatori',
  '  rules [id|effetto]   elenco delle regole (o i dettagli di una)',
  '  why [n]              perche\' la chiamata #n (default: l\'ultima negata o chiesta)',
  '  audit [N] [deny|allow|ask|would|rewrite] [tool=X] [rule=ID]   ultime voci del ledger',
  '  export [percorso]    scrive il ledger in JSON Lines',
  '  reload               rilegge il file regole',
].join('\n')
