// policy-guard: adapter fra il motore di Claude Code e il core di policy.
//
// Questo e' l'UNICO file che usa `$`. Il validatore statico segue `$` solo
// dentro funzioni dichiarate in questo stesso file, quindi: la logica (regole,
// percorsi, shell, decisioni, testi) sta in hooks/core/*.ts, pura e testabile da
// sola; qui si leggono gli ingressi dall'host, si chiama il core, si applica il
// risultato (deny / domanda / riscrittura / ledger / UI).
//
// Mappa dei pattern:
//   - guardia su tool.call + .catch fail-closed con "mirror" (snapshot in memoria);
//   - guardia sulle operazioni `$` di ALTRE mod (fs.write, process.run);
//   - domanda all'utente con timeout e politica headless;
//   - stato reattivo in `$.state` (sopravvive al hot reload) e persistenza in `$.store`;
//   - comando /policy registrato in session.start e servito da command.run.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, On, PluginOptions } from 'claude-code'
import { parseCommand } from './core/commands'
import { absolutize, buildContext, buildRuleSet, makeCall } from './core/context'
import type { ContextInput } from './core/context'
import { evaluate } from './core/engine'
import type { Decision } from './core/engine'
import { askPrompt, denyMessage, explainEntry, failClosedMessage, HELP_TEXT, renderAudit, renderRules, renderStatus, rewriteContext, stamp, statusLineText, toastText } from './core/explain'
import { buildFacts, wantedRealPaths } from './core/facts'
import type { ResolvedPaths } from './core/facts'
import { appendEntry, bumpCounters, emptyCounters, emptyLedger, filterEntries, LEDGER_SCHEMA, LEDGER_SHAPE, mergeEntries, migrateLedger, toJsonl } from './core/ledger'
import type { EntryDraft } from './core/ledger'
import { parseOptions } from './core/options'
import type { Config } from './core/options'
import { askRoute, parseAskAnswer, settle } from './core/outcome'
import type { Settled } from './core/outcome'
import type { CompiledRuleSet } from './core/rules'
import type { AskOutcome, CallInput, EvalContext, RulesInfo, SessionInfo } from './core/types'

const PLUGIN = 'policy-guard'

// ---------------------------------------------------------------------------
// Stato dichiarato nel contratto (types/index.d.ts). `plugin` e `key` sono
// letterali: `claude plugin validate` li elenca e li confronta col contratto.

const NO_SESSION: SessionInfo = { sid: '', startedAt: 0, isInteractive: false, cwd: '', home: '', platform: 'posix', pluginRoot: '', ready: false }
const NO_RULES: RulesInfo = { revision: 0, source: 'defaults', path: null, text: null, ruleCount: 0, warnings: [], error: null, loadedAt: 0 }

const counters = atom({ plugin: 'policy-guard', key: 'counters' } as const, emptyCounters())
const session = atom({ plugin: 'policy-guard', key: 'session' } as const, NO_SESSION)
// `shape`: se un domani cambia la forma del ledger, il codice nuovo rifiuta il valore vecchio.
const ledger = atom({ plugin: 'policy-guard', key: 'ledger' } as const, emptyLedger(), { shape: LEDGER_SHAPE })
const approvals = atom({ plugin: 'policy-guard', key: 'approvals' } as const, [] as string[])
const rulesState = atom({ plugin: 'policy-guard', key: 'rules' } as const, NO_RULES)

// ---------------------------------------------------------------------------
// Il "mirror": copia in memoria di tutto cio' che serve a decidere SENZA `$`.
//
// Il `.catch` di una guardia gira con 1 s di budget e, nel caso `re-entry`, con
// le chiamate `$` che rifiutano. Per decidere comunque con le stesse regole
// (non "nega tutto") serve uno snapshot gia' pronto. Vive in una variabile di
// modulo, quindi un hot reload lo azzera: `ensureReady` lo ricostruisce dallo
// stato dell'host alla prima chiamata, senza ripartire da zero.

type Mirror = {
  sid: string
  revision: number
  set: CompiledRuleSet
  ctx: EvalContext
  ctxInput: ContextInput
  approvals: string[]
  isInteractive: boolean
}

let mirror: Mirror | null = null
/** Due chiamate in parallelo alla prima valutazione condividono la stessa inizializzazione. */
let booting: Promise<Mirror> | null = null

/** Avvisi sulle opzioni, in attesa del primo `session.start` (al caricamento non c'e' `$`). */
let pendingWarnings: string[] = []

type Verdict = { kind: 'pass'; changes: Record<string, unknown> | null; note: string | null } | { kind: 'deny'; text: string }

type StartHints = { cwd?: string; isInteractive?: boolean }

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 200)

// ---------------------------------------------------------------------------
// Inizializzazione e rilettura dello stato

async function ensureReady($: EngineInterface, config: Config, hints?: StartHints): Promise<Mirror> {
  const sid = await $.session.id()
  if (mirror !== null && mirror.sid === sid && hints === undefined) return mirror
  if (booting === null) {
    booting = initialize($, config, sid, hints).finally(() => {
      booting = null
    })
  }
  return booting
}

async function readHome($: EngineInterface, windows: boolean): Promise<string> {
  // Nomi letterali: il validatore elenca le variabili d'ambiente che il modulo legge.
  const profile = await $.env.get('USERPROFILE').catch(() => undefined)
  const home = await $.env.get('HOME').catch(() => undefined)
  return (windows ? (profile ?? home) : (home ?? profile)) ?? ''
}

async function readTempDirs($: EngineInterface, windows: boolean): Promise<string[]> {
  const temp = await $.env.get('TEMP').catch(() => undefined)
  const tmp = await $.env.get('TMP').catch(() => undefined)
  const tmpdir = await $.env.get('TMPDIR').catch(() => undefined)
  const dirs = [temp, tmp, tmpdir].filter((d): d is string => typeof d === 'string' && d !== '')
  if (!windows) dirs.push('/tmp')
  return dirs
}

async function realPathFor($: EngineInterface, abs: string): Promise<string | undefined> {
  const own = await $.fs.stat(abs, { resolve: true }).catch(() => undefined)
  if (own?.realPath !== undefined) return own.realPath
  // Il file non c'e' ancora (una Write lo crea): risolvo la cartella e riattacco il nome.
  const cut = Math.max(abs.lastIndexOf('/'), abs.lastIndexOf('\\'))
  if (cut <= 0) return undefined
  const folder = await $.fs.stat(abs.slice(0, cut + 1), { resolve: true }).catch(() => undefined)
  if (folder?.realPath === undefined) return undefined
  const sep = folder.realPath.includes('\\') ? '\\' : '/'
  return folder.realPath.replace(/[\\/]$/, '') + sep + abs.slice(cut + 1)
}

/** Dove atterrano davvero i percorsi (link seguiti). Un fallimento qui non ferma la valutazione: resta il lessicale. */
async function resolveReal($: EngineInterface, wanted: readonly string[]): Promise<ResolvedPaths> {
  const out: Record<string, string> = {}
  for (const abs of wanted) {
    const real = await realPathFor($, abs).catch(() => undefined)
    if (real !== undefined) out[abs] = real
  }
  return out
}

async function loadRules($: EngineInterface, rulesPath: string | null, previous: RulesInfo): Promise<{ info: RulesInfo; set: CompiledRuleSet }> {
  const now = await $.clock.now()
  let text: string | null = null
  let readError: string | null = null
  if (rulesPath !== null) {
    try {
      text = await $.fs.read(rulesPath)
    } catch (error) {
      readError = `impossibile leggere ${rulesPath}: ${messageOf(error)}`
    }
  }
  const built = buildRuleSet(readError === null ? text : null)
  const errors = readError === null ? built.errors : [readError]
  if (errors.length > 0 && previous.source === 'file' && previous.text !== null && previous.path === rulesPath) {
    // Un reload fallito non deve mai indebolire la policy: resta il set precedente.
    return { set: buildRuleSet(previous.text).set, info: { ...previous, error: errors.slice(0, 3).join(' | ').slice(0, 400), loadedAt: now } }
  }
  const info: RulesInfo = {
    revision: previous.revision + 1,
    source: built.source,
    path: rulesPath,
    text: built.source === 'file' ? text : null,
    ruleCount: built.set.ruleCount,
    warnings: built.warnings.slice(0, 20),
    error: errors.length === 0 ? null : errors.slice(0, 3).join(' | ').slice(0, 400),
    loadedAt: now,
  }
  return { info, set: built.set }
}

async function initialize($: EngineInterface, config: Config, sid: string, hints: StartHints | undefined): Promise<Mirror> {
  const prior = await read($, session)
  const sameSession = prior.ready && prior.sid === sid
  const now = await $.clock.now()
  const cwd = hints?.cwd ?? (await $.session.cwd().catch(() => ''))
  const root = await $.session.root().catch(() => '')
  const realRoot = root === '' ? undefined : (await $.fs.stat(root, { resolve: true }).catch(() => undefined))?.realPath
  const windows = /^[A-Za-z]:[\\/]/.test(cwd !== '' ? cwd : root) || /^\\\\/.test(cwd)
  const home = await readHome($, windows)
  const tempDirs = await readTempDirs($, windows)
  const surfaces = await $.session.surfaces().catch(() => [])
  const isInteractive = hints?.isInteractive ?? (sameSession ? prior.isInteractive : surfaces.length > 0)
  const rulesPath = config.rulesFile === null ? null : absolutize(config.rulesFile, cwd)

  // Hot reload (stessa sessione): le regole si ricompilano dal testo gia' nello stato, niente I/O.
  const priorRules = await read($, rulesState)
  const reuse = sameSession && priorRules.revision > 0 && priorRules.path === rulesPath && (rulesPath === null || priorRules.source === 'file')
  const loaded = reuse ? { info: priorRules, set: buildRuleSet(priorRules.text).set } : await loadRules($, rulesPath, priorRules)

  const ctxInput: ContextInput = {
    root,
    ...(realRoot === undefined ? {} : { realRoot }),
    cwd,
    home,
    extraRoots: config.extraRoots,
    fileRoots: loaded.set.extraRoots,
    tempDirs,
    pluginRoot: $.plugin.root,
    rulesFile: rulesPath,
    maxArgChars: config.maxArgChars,
  }
  const ctx = buildContext(ctxInput)
  const info: SessionInfo = { sid, startedAt: sameSession ? prior.startedAt : now, isInteractive, cwd, home, platform: ctx.platform, pluginRoot: $.plugin.root, ready: true }

  await update($, rulesState, () => loaded.info)
  let current: string[] = []
  if (sameSession) {
    current = await read($, approvals)
  } else {
    // Sessione nuova (avvio, /clear, /resume, /branch): contatori e approvazioni ripartono,
    // il ledger si arricchisce con lo storico dello store.
    const stored = migrateLedger(await $.store.get('ledger').catch(() => undefined))
    await update($, counters, () => emptyCounters())
    await update($, approvals, () => [])
    await update($, ledger, own => ({ schema: LEDGER_SCHEMA, seq: 0, entries: mergeEntries(own.entries, stored.ledger.entries, config.ledgerSize) }))
    if (stored.from !== null || stored.dropped > 0 || stored.tooNew) {
      const why = stored.tooNew ? `scritto da una versione piu' nuova (schema ${stored.from ?? '?'}): lo lascio intatto` : `migrato dallo schema ${stored.from ?? 'sconosciuto'}, ${stored.dropped} righe scartate`
      $.ui.log(`${PLUGIN}: ledger ${why}`, { to: 'debug' })
    }
  }
  await update($, session, () => info)

  mirror = { sid, revision: loaded.info.revision, set: loaded.set, ctx, ctxInput, approvals: current, isInteractive }
  // Il comando si registra a ogni inizializzazione: registrare di nuovo lo stesso nome lo sostituisce.
  await $.command.register({ name: 'policy', description: 'policy-guard: stato, regole, audit del ledger', argumentHint: 'status|rules|why|audit|export|reload' })
  if (!sameSession) announce($, config, mirror, loaded.info)
  await refreshStatus($, config, mirror)
  return mirror
}

function announce($: EngineInterface, config: Config, m: Mirror, rules: RulesInfo): void {
  if (!m.isInteractive) return
  const parts = [`${PLUGIN}: ${config.mode}, ${rules.ruleCount} regole (${rules.source === 'file' ? 'file regole' : 'incorporate'})`]
  if (rules.error !== null) parts.push(`ATTENZIONE: ${rules.error}`)
  else if (rules.warnings.length > 0) parts.push(`${rules.warnings.length} avvisi (vedi /policy status)`)
  $.ui.log(parts.join(' - '))
}

async function refreshStatus($: EngineInterface, config: Config, m: Mirror): Promise<void> {
  if (!config.statusLine || !m.isInteractive) return
  const c = await read($, counters)
  $.ui.status(statusLineText(c, config.mode))
}

// ---------------------------------------------------------------------------
// La domanda all'utente

/**
 * Chiede conferma con un tempo limite. Il dialog di `$.ui.ask` non si puo'
 * annullare da qui: allo scadere si nega e il dialog resta visibile finche'
 * l'utente non lo chiude (la risposta tardiva viene ignorata). Il timer e' un
 * `$.clock.after`, non un `sleep`: un `sleep` conta nel budget di 10 s dell'hook,
 * un timer che risolve una promessa no.
 */
function askUser($: EngineInterface, config: Config, decision: Decision, signal: AbortSignal): Promise<AskOutcome> {
  const prompt = askPrompt(decision, config.askTimeoutSeconds)
  return new Promise<AskOutcome>(resolve => {
    let done = false
    let stop: () => void = () => undefined
    const finish = (outcome: AskOutcome): void => {
      if (done) return
      done = true
      stop()
      resolve(outcome)
    }
    if (signal.aborted) {
      finish('aborted')
      return
    }
    const timer = $.clock.after(config.askTimeoutSeconds * 1000, () => finish('timeout'))
    const onAbort = (): void => finish('aborted')
    signal.addEventListener('abort', onAbort, { once: true })
    stop = () => {
      timer.cancel()
      signal.removeEventListener('abort', onAbort)
    }
    $.ui.ask(prompt.question, { options: prompt.options, header: prompt.header }).then(
      answer => finish(parseAskAnswer(answer)),
      () => finish('closed'),
    )
  })
}

// ---------------------------------------------------------------------------
// Giudizio e registrazione

const loggedCount = (d: Decision): number => Math.max(0, d.matched.length - d.rewrites.length - (d.rule === null ? 0 : 1))

function reasonOf(d: Decision, settled: Settled): string {
  if (settled.final === 'allow') return d.approved ? 'ask gia\' approvata per la sessione' : ''
  return d.ruleReason ?? d.ruleDescription
}

async function judge($: EngineInterface, config: Config, call: CallInput, signal: AbortSignal): Promise<Verdict> {
  const m = await ensureReady($, config)
  const wanted = wantedRealPaths(buildFacts(call, m.ctx))
  const resolved = wanted.length === 0 ? undefined : await resolveReal($, wanted)
  const decision = evaluate(call, m.ctx, m.set, { approvals: m.approvals, ...(resolved === undefined ? {} : { resolved }), rewrite: config.mode === 'enforce' })

  let ask: AskOutcome | null = null
  if (config.mode === 'enforce' && decision.effect === 'ask') {
    const route = askRoute({ source: call.source, isInteractive: m.isInteractive, headlessPolicy: config.headlessPolicy })
    ask = route === 'dialog' ? await askUser($, config, decision, signal) : route
  }
  const settled = settle({ decision, mode: config.mode, ask })
  await bookkeeping($, config, m, call, decision, settled)

  if (settled.final === 'deny') return { kind: 'deny', text: denyMessage(decision, settled.ask, config.askTimeoutSeconds) }
  const changes = settled.applyChanges && Object.keys(decision.changes).length > 0 ? decision.changes : null
  return { kind: 'pass', changes, note: changes === null ? null : rewriteContext(decision) }
}

/**
 * Contatori, ledger, approvazioni, UI. Un guasto qui NON cambia il verdetto
 * (che e' gia' stato deciso): si conta come errore e si va avanti.
 */
async function bookkeeping($: EngineInterface, config: Config, m: Mirror, call: CallInput, decision: Decision, settled: Settled): Promise<void> {
  try {
    const t = await $.clock.now()
    const failClosed = decision.flags.includes('fail-closed')
    await update($, counters, c =>
      bumpCounters(c, { final: settled.final, would: settled.would, ask: settled.ask, rewritten: settled.applyChanges && Object.keys(decision.changes).length > 0, logged: loggedCount(decision) > 0, failClosed, mode: config.mode }),
    )
    const significant =
      settled.final === 'deny' || settled.would !== 'allow' || decision.matched.length > 0 || decision.rewrites.length > 0 || decision.flags.some(f => f === 'truncated' || f === 'unplaceable' || f === 'symlink')
    if (settled.rememberApproval && decision.rule !== null) {
      const id = decision.rule
      await update($, approvals, list => (list.includes(id) ? list : [...list, id]))
      if (!m.approvals.includes(id)) m.approvals = [...m.approvals, id]
    }
    if (significant) {
      const flags = [...decision.flags]
      if (config.mode === 'audit') flags.push('audit')
      if (decision.wouldRewrite) flags.push('would-rewrite')
      const draft: EntryDraft = {
        t,
        tool: call.tool,
        via: call.via ?? null,
        decision: settled.final,
        would: settled.would,
        ask: settled.ask,
        rule: decision.rule,
        matched: decision.matched,
        rewrote: settled.applyChanges ? decision.rewrites : [],
        mode: config.mode,
        summary: decision.summary,
        reason: reasonOf(decision, settled),
        evidence: decision.evidence,
        flags,
      }
      const written = await update($, ledger, l => appendEntry(l, m.sid, draft, config.ledgerSize).ledger)
      // Le decisioni che contano si salvano subito; le altre ogni 25 voci e a fine sessione.
      if (settled.final === 'deny' || settled.ask !== null || written.seq % 25 === 0) await persistLedger($, config)
    }
    if (config.toasts && m.isInteractive && (settled.final === 'deny' || (config.mode === 'audit' && settled.would !== 'allow') || (settled.ask !== null && settled.final === 'allow'))) {
      $.ui.toast(toastText(decision, settled.final, settled.ask, config.mode), { timeoutMs: 6000 })
    }
    await refreshStatus($, config, m)
  } catch (error) {
    await countError($, error)
  }
}

async function countError($: EngineInterface, error: unknown): Promise<void> {
  try {
    await update($, counters, c => ({ ...c, errors: c.errors + 1 }))
    $.ui.log(`${PLUGIN}: errore interno assorbito: ${messageOf(error)}`, { to: 'debug' })
  } catch {
    // Neanche il conteggio e' riuscito: non c'e' altro da fare, il verdetto resta valido.
  }
}

/** Unisce il ledger della sessione con quello dello store e lo riscrive. Mai sopra uno schema piu' nuovo. */
async function persistLedger($: EngineInterface, config: Config): Promise<void> {
  const mine = await read($, ledger)
  const stored = migrateLedger(await $.store.get('ledger').catch(() => undefined))
  if (stored.tooNew) return
  const entries = mergeEntries(stored.ledger.entries, mine.entries, config.ledgerSize)
  await $.store.set('ledger', { schema: LEDGER_SCHEMA, seq: 0, entries })
}

// ---------------------------------------------------------------------------
// Fail-closed: il verdetto del `.catch`, senza `$`

/**
 * Quando la guardia fallisce (eccezione, timeout) o la chiamata arriva in
 * re-entry non c'e' un hook che giudichi: il `.catch` ricalcola il verdetto con
 * lo stesso core sullo snapshot. Se anche questo fallisce, o lo snapshot non
 * c'e', nega. In `audit` non blocca mai.
 */
function failClosedVerdict(config: Config, call: CallInput, why: string): { verdict: Verdict; decision: Decision | null } {
  if (config.mode === 'audit') return { verdict: { kind: 'pass', changes: null, note: null }, decision: null }
  const m = mirror
  if (m === null) return { verdict: { kind: 'deny', text: failClosedMessage(`guardia non ancora inizializzata (${why})`) }, decision: null }
  try {
    const decision = evaluate(call, m.ctx, m.set, { approvals: m.approvals, rewrite: false })
    decision.flags.push('fail-closed')
    if (decision.effect === 'allow') return { verdict: { kind: 'pass', changes: null, note: null }, decision }
    if (decision.effect === 'deny') return { verdict: { kind: 'deny', text: `${denyMessage(decision, null, config.askTimeoutSeconds)}\n(decisione presa dal .catch con lo snapshot delle regole: ${why})` }, decision }
    const detail = decision.rule === null ? '' : ` La regola ${decision.rule} avrebbe chiesto conferma all'utente.`
    return { verdict: { kind: 'deny', text: failClosedMessage(`non posso chiedere conferma (${why})`) + detail }, decision }
  } catch (error) {
    return { verdict: { kind: 'deny', text: failClosedMessage(messageOf(error)) }, decision: null }
  }
}

/** Nel `.catch` (non re-entry) `$` funziona ed e' gratis: si lascia traccia, senza mai cambiare il verdetto. */
async function noteFailClosed($: EngineInterface, config: Config, call: CallInput, decision: Decision | null, verdict: Verdict): Promise<void> {
  try {
    const m = mirror
    if (m === null) {
      await update($, counters, c => ({ ...c, failClosed: c.failClosed + 1, denied: c.denied + (verdict.kind === 'deny' ? 1 : 0), total: c.total + 1 }))
      return
    }
    const fallback: Decision =
      decision ?? { effect: 'deny', rule: null, ruleOrigin: null, ruleDescription: '', ruleReason: null, locked: false, matched: [], evidence: '', changes: {}, rewrites: [], wouldRewrite: false, approved: false, flags: ['fail-closed'], summary: call.tool }
    const settled: Settled = { final: verdict.kind === 'deny' ? 'deny' : 'allow', would: fallback.effect, ask: null, applyChanges: false, rememberApproval: false }
    await bookkeeping($, config, m, call, fallback, settled)
  } catch (error) {
    await countError($, error)
  }
}

// ---------------------------------------------------------------------------
// /policy

async function servePolicyCommand($: EngineInterface, config: Config, args: string): Promise<string> {
  const command = parseCommand(args)
  if (command.kind === 'help') return `${command.error === null ? '' : `Errore: ${command.error}\n`}${HELP_TEXT}`
  const m = await ensureReady($, config)
  switch (command.kind) {
    case 'status': {
      return renderStatus({
        config,
        session: await read($, session),
        counters: await read($, counters),
        rules: await read($, rulesState),
        ledger: await read($, ledger),
        set: m.set,
        approvals: m.approvals,
      })
    }
    case 'rules':
      return renderRules(m.set, await read($, rulesState), command.filter)
    case 'why': {
      const l = await read($, ledger)
      const mine = l.entries.filter(e => e.sid === m.sid.slice(0, 8))
      const entry = command.n === null ? [...mine].reverse().find(e => e.decision === 'deny' || e.would !== 'allow') : mine.find(e => e.n === command.n)
      if (entry === undefined) return command.n === null ? 'Nessuna chiamata negata o sottoposta a conferma in questa sessione.' : `Nessuna voce #${command.n} nel ledger di questa sessione (le chiamate banali non vengono registrate).`
      return explainEntry(entry, m.set)
    }
    case 'audit': {
      const l = await read($, ledger)
      return renderAudit(filterEntries(l.entries, command.filter), command.limit, l.entries.length)
    }
    case 'reload':
      return reloadRules($, config, m)
    case 'export':
      return exportLedger($, config, m, command.path)
  }
}

async function reloadRules($: EngineInterface, config: Config, m: Mirror): Promise<string> {
  if (config.rulesFile === null) return 'Nessun rulesFile configurato: sono attive solo le regole incorporate (opzione rulesFile del plugin).'
  const rulesPath = absolutize(config.rulesFile, m.ctxInput.cwd)
  const before = await read($, rulesState)
  const loaded = await loadRules($, rulesPath, before)
  await update($, rulesState, () => loaded.info)
  const ctxInput: ContextInput = { ...m.ctxInput, fileRoots: loaded.set.extraRoots, rulesFile: rulesPath }
  mirror = { ...m, revision: loaded.info.revision, set: loaded.set, ctxInput, ctx: buildContext(ctxInput) }
  if (loaded.info.revision === before.revision) {
    return `Reload fallito, resta il set precedente (${loaded.info.ruleCount} regole): ${loaded.info.error ?? 'errore sconosciuto'}`
  }
  if (loaded.info.error !== null) return `Il file non e' valido, uso solo le regole incorporate (${loaded.info.ruleCount}): ${loaded.info.error}`
  const warn = loaded.info.warnings.length === 0 ? '' : ` Avvisi: ${loaded.info.warnings.slice(0, 3).join(' | ')}`
  return `Regole ricaricate da ${rulesPath}: ${loaded.info.ruleCount} attive (revisione ${loaded.info.revision}).${warn}`
}

const MAX_EXPORT_CHARS = 3_500_000

async function exportLedger($: EngineInterface, config: Config, m: Mirror, requested: string | null): Promise<string> {
  const now = await $.clock.now()
  const base = m.ctx.root !== '' ? m.ctx.root : m.ctx.cwd
  const wanted = requested ?? `${base.replace(/[\\/]+$/, '')}/.policy-guard/audit-${stamp(now)}.jsonl`
  const named = /\.(jsonl|ndjson|json|log|txt)$/i.test(wanted) ? wanted : `${wanted}.jsonl`
  const target = absolutize(named, m.ctx.cwd)
  // Il percorso di destinazione passa dalla stessa policy delle scritture di una mod.
  const probe = makeCall('op', 'fs.write', { path: target, text: '' })
  const resolved = await resolveReal($, wantedRealPaths(buildFacts(probe, m.ctx)))
  const verdict = evaluate(probe, m.ctx, m.set, { approvals: [], resolved, rewrite: false })
  if (verdict.effect === 'deny') return `Export rifiutato dalla policy (${verdict.rule ?? 'default'}): ${verdict.evidence}`
  if (await $.fs.exists(target).catch(() => false)) return `Export annullato: ${target} esiste gia'. Scegli un altro nome.`
  const mine = await read($, ledger)
  const stored = migrateLedger(await $.store.get('ledger').catch(() => undefined))
  let entries = mergeEntries(stored.ledger.entries, mine.entries, config.ledgerSize)
  let body = toJsonl(entries)
  while (body.length > MAX_EXPORT_CHARS && entries.length > 1) {
    entries = entries.slice(Math.ceil(entries.length / 4))
    body = toJsonl(entries)
  }
  await $.fs.write(target, body)
  return `Ledger esportato: ${entries.length} voci (JSON Lines) in ${target}`
}

// ---------------------------------------------------------------------------
// Registrazione degli hook

export function register(on: On, options: PluginOptions): void {
  const { config, warnings } = parseOptions(options)
  if (warnings.length > 0) {
    // Nessun `$` al caricamento: gli avvisi sulle opzioni escono al primo `session.start`.
    pendingWarnings = warnings
  }

  // Avvio, reload e (via classic.SessionStart) /clear, /resume, /branch: stato e comando.
  on('session.start', async ($, e, next) => {
    try {
      await ensureReady($, config, { cwd: e.cwd, isInteractive: e.isInteractive })
      if (pendingWarnings.length > 0) {
        $.ui.log(`${PLUGIN}: ${pendingWarnings.join('; ')}`)
        pendingWarnings = []
      }
    } catch (error) {
      await countError($, error)
    }
    return next(e)
  })

  on('classic.SessionStart', { source: ['clear', 'resume', 'fork'] }, async ($, e, next) => {
    try {
      await ensureReady($, config, { cwd: e.cwd })
    } catch (error) {
      await countError($, error)
    }
    return next(e)
  })

  on('command.run', { command: 'policy' }, async ($, e) => ({ text: await servePolicyCommand($, config, e.args) })).catch(() => ({
    text: `${PLUGIN}: errore interno nel comando (riprova, o guarda il log di debug).`,
  }))

  // La guardia principale: ogni chiamata a uno strumento passa da qui.
  on('tool.call', async ($, e, next) => {
    if (String(e.tool) === 'AskUserQuestion') return next(e) // la domanda della guardia stessa e quella del modello: nessun rischio
    const origin = next.origin.plugin
    const verdict = await judge($, config, makeCall('tool', String(e.tool), e, origin === 'engine' ? undefined : origin), next.signal)
    if (verdict.kind === 'deny') return { deny: verdict.text }
    if (verdict.changes === null) return next(e)
    const ran = await next({ ...e, ...verdict.changes } as unknown as typeof e)
    // Il modello deve sapere che cio' che e' girato non e' cio' che ha scritto.
    if (ran.deny !== undefined || verdict.note === null) return ran
    return { ...ran, context: [...(ran.context ?? []), verdict.note] }
  }).catch(async ($, e, next) => {
    if (next.called) return next(e)
    // La nostra stessa domanda (`$.ui.ask`) rientra qui come AskUserQuestion: deve passare.
    if (next.error.kind === 're-entry' && next.origin.plugin === PLUGIN) return next(e)
    const origin = next.origin.plugin
    const call = makeCall('tool', String(e.tool), e, origin === 'engine' ? undefined : origin)
    const { verdict, decision } = failClosedVerdict(config, call, next.error.kind)
    if (next.error.kind !== 're-entry') await noteFailClosed($, config, call, decision, verdict)
    return verdict.kind === 'deny' ? { deny: verdict.text } : next(e)
  })

  // Interposizione sulle operazioni `$` di ALTRE mod. Le nostre (origin = policy-guard)
  // e quelle del motore passano: la policy riguarda cio' che fanno gli altri.
  on('fs.write', async ($, e, next) => {
    if (isTrusted(next.origin.plugin)) return next(e)
    const verdict = await judge($, config, makeCall('op', 'fs.write', e, next.origin.plugin), next.signal)
    return verdict.kind === 'deny' ? { deny: verdict.text } : next(e)
  }).catch(async ($, e, next) => {
    if (next.called || isTrusted(next.origin.plugin)) return next(e)
    const call = makeCall('op', 'fs.write', e, next.origin.plugin)
    const { verdict, decision } = failClosedVerdict(config, call, next.error.kind)
    if (next.error.kind !== 're-entry') await noteFailClosed($, config, call, decision, verdict)
    return verdict.kind === 'deny' ? { deny: verdict.text } : next(e)
  })

  on('process.run', async ($, e, next) => {
    if (isTrusted(next.origin.plugin)) return next(e)
    const verdict = await judge($, config, makeCall('op', 'process.run', e, next.origin.plugin), next.signal)
    return verdict.kind === 'deny' ? { deny: verdict.text } : next(e)
  }).catch(async ($, e, next) => {
    if (next.called || isTrusted(next.origin.plugin)) return next(e)
    const call = makeCall('op', 'process.run', e, next.origin.plugin)
    const { verdict, decision } = failClosedVerdict(config, call, next.error.kind)
    if (next.error.kind !== 're-entry') await noteFailClosed($, config, call, decision, verdict)
    return verdict.kind === 'deny' ? { deny: verdict.text } : next(e)
  })

  // Fine sessione: il budget e' 1,5 s per tutta la catena, quindi solo il salvataggio.
  on('session.end', async ($, e, next) => {
    try {
      await persistLedger($, config)
      $.ui.status(undefined)
    } catch (error) {
      await countError($, error)
    }
    return next(e)
  })
}

const isTrusted = (plugin: string): boolean => plugin === PLUGIN || plugin === 'engine'
