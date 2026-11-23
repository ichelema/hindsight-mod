// tools-agents-broker: adapter sottile fra il motore (`$`) e il core puro.
//
// Questo e l'UNICO file che tocca `$`. Tutto il resto (hooks/core/*.ts) e logica pura
// che riceve le dipendenze come argomenti: lo impone il validatore statico (`$` si
// passa solo a funzioni di primo livello dello stesso file) e lo rende testabile
// senza motore. Qui ci sono tre mestieri:
//   1. costruire le `Ports` del core sopra `$` (store, stato di sessione, dialogo, orologio);
//   2. registrare cio che il modello vede: tool, tipo di subagent, comando;
//   3. i mestieri "con modello" (etichette, riassunti, reviewer) con scadenza e tetto.
//
// Riferimenti: i tool serviti con `tool.call` restano vivi solo se ri-registrati a ogni
// `session.start` (che dopo un hot reload scatta di nuovo): `announce` e idempotente.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { BrokerAuditCounter, BrokerGrants, BrokerJob, BrokerRegistry, BrokerTurn, BrokerUsage } from '../types/index'
import { asTopic, canSpend, clampSummary, fallbackSummary, labelInput, SUMMARY_MAX_TOKENS, SUMMARY_SYSTEM, summaryPrompt, TOPICS } from './core/ai'
import { buildAudit, countAudit, isTrimDue, recentAudit, trimAudit, writeAudit } from './core/audit'
import type { AuditEntry, AuditOutcome } from './core/audit'
import { loadAllChecklists } from './core/checklist'
import { parseConfig } from './core/config'
import type { BrokerConfig } from './core/config'
import { raceDeadline } from './core/deadline'
import { handleToolCall } from './core/handler'
import type { Ports } from './core/handler'
import { ensureSchema, forgetNote, forgetWhere, loadNotes, saveNote, schemaLabel, setTopic } from './core/notes'
import type { Note } from './core/notes'
import { bumpTurn, checkVerdict } from './core/policy'
import { redactSecrets } from './core/redact'
import { exportMarkdown, exportPathProblem, helpText, parseBrokerArgs, statusReport, toolsReport } from './core/report'
import { bindAgent, countLiveReviewers, failJob, findForCompletion, isOffered, newToken, reviewerDefinition, reviewersBusy, reviewerTask, settleJob, startJob } from './core/reviewer'
import { ID_PATTERN, PLUGIN_NAME, REVIEWER_TYPE, TOOLS, toolFullName, toolsForLevel } from './core/specs'
import type { ToolId } from './core/specs'
import { KEY, keysWith } from './core/storage'
import type { Storage } from './core/storage'
import { clip, errorText, oneLine } from './core/text'
import { argumentsOf } from './core/validate'

type Dollar = EngineInterface

// --- Stato di sessione ($.state): i riferimenti devono essere letterali ------------------
// Vive qui solo cio che serve alla sessione e deve reggere un hot reload. Il contratto
// dei tipi e in types/index.d.ts (plugin.json: "types").

const TURN = atom({ plugin: 'tools-agents-broker', key: 'turn' } as const, { id: '', calls: 0, writes: 0 } satisfies BrokerTurn)
const USAGE = atom({ plugin: 'tools-agents-broker', key: 'usage' } as const, { modelCalls: 0, modelFailures: 0, inputTokens: 0, outputTokens: 0 } satisfies BrokerUsage)
const GRANTS = atom({ plugin: 'tools-agents-broker', key: 'grants' } as const, { writes: false } satisfies BrokerGrants)
const REGISTRY = atom({ plugin: 'tools-agents-broker', key: 'registry' } as const, { tools: [], failed: [], agent: null, command: false, interactive: true, at: 0 } satisfies BrokerRegistry)
const JOBS = atom({ plugin: 'tools-agents-broker', key: 'jobs' } as const, [] as BrokerJob[])
const AUDIT = atom({ plugin: 'tools-agents-broker', key: 'audit' } as const, { written: 0 } satisfies BrokerAuditCounter)

/** Dopo quanto un `announce` fallito si riprova (al turn.start successivo). */
const RETRY_REGISTRATION_MS = 30_000
/** Ritardo dell'etichetta in background: il risultato del tool parte prima. */
const LABEL_DELAY_MS = 25

const ID = new RegExp(ID_PATTERN)

// --- Ponti verso $ -------------------------------------------------------------------

function storageOf($: Dollar): Storage {
  return {
    get: key => $.store.get(key),
    set: (key, value) => $.store.set(key, value),
    delete: key => $.store.delete(key),
    keys: () => $.store.keys(),
  }
}

async function recordAudit($: Dollar, entry: AuditEntry): Promise<void> {
  // Il contatore e di SESSIONE (in $.state) e serve solo a rendere uniche le chiavi e a
  // scaglionare la potatura: niente contatore condiviso nello store, che e senza CAS.
  const counter = await update($, AUDIT, c => ({ written: c.written + 1 }))
  const storage = storageOf($)
  await writeAudit(storage, entry, counter.written)
  if (isTrimDue(counter.written)) await trimAudit(storage)
}

async function auditCommand($: Dollar, sub: string, access: string, outcome: AuditOutcome, summary: string, why = ''): Promise<void> {
  try {
    await recordAudit($, buildAudit({ at: await $.clock.now(), tool: `broker.${sub}`, access, outcome, actor: 'user', summary, why }))
  } catch {
    // L'audit e un servizio: non deve far fallire il comando.
  }
}

function portsFor($: Dollar, config: BrokerConfig, now: number): Ports {
  return {
    storage: storageOf($),
    now: () => now,
    bump: access => update($, TURN, turn => bumpTurn(turn, access)),
    grants: () => read($, GRANTS),
    grantWrites: async () => {
      await update($, GRANTS, () => ({ writes: true }))
    },
    // $.ui.ask rifiuta se la persona chiude il dialogo e in `-p` (nessuno a cui chiedere):
    // il core lo tratta come "no", mai come "si".
    ask: (question, options) => $.ui.ask(question, options),
    audit: entry => recordAudit($, entry),
    afterSave: note => scheduleLabel($, config, note),
  }
}

// --- Chiamate al modello con scadenza ---------------------------------------------------

async function modelAllowed($: Dollar, config: BrokerConfig): Promise<'ok' | 'headless' | 'budget'> {
  const registry = await read($, REGISTRY)
  if (!registry.interactive) return 'headless'
  return canSpend(config, await read($, USAGE)) ? 'ok' : 'budget'
}

async function countModelCall($: Dollar): Promise<void> {
  await update($, USAGE, usage => ({ ...usage, modelCalls: usage.modelCalls + 1 }))
}

async function countModelFailure($: Dollar): Promise<void> {
  await update($, USAGE, usage => ({ ...usage, modelFailures: usage.modelFailures + 1 }))
}

/** Pianifica l'etichetta di una nota nuova. Parte fuori dalla chiamata del tool: il modello non aspetta. */
function scheduleLabel($: Dollar, config: BrokerConfig, note: Note): void {
  if (!config.autoLabel || config.modelBudget === 0) return
  $.clock.after(LABEL_DELAY_MS, () => {
    labelNote($, config, note).catch(() => undefined)
  })
}

async function labelNote($: Dollar, config: BrokerConfig, note: Note): Promise<void> {
  if ((await modelAllowed($, config)) !== 'ok') return
  await countModelCall($)
  const raced = await raceDeadline($.model.classify(labelInput(note), TOPICS), fire => $.clock.after(config.modelDeadlineMs, fire))
  if (raced.kind !== 'done') {
    await countModelFailure($)
    return
  }
  const topic = asTopic(raced.value)
  if (topic !== undefined) await setTopic(storageOf($), note.id, topic)
}

/** Riassunto delle ultime note: modello se si puo, altrimenti la versione deterministica. Mai un errore. */
async function summarize($: Dollar, config: BrokerConfig, rest: string): Promise<string> {
  const asked = Number.parseInt(rest, 10)
  const count = Number.isFinite(asked) ? Math.min(40, Math.max(1, asked)) : 20
  const { notes } = await loadNotes(storageOf($))
  const recent = [...notes].sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1)).slice(0, count)
  const plain = fallbackSummary(recent)
  if (recent.length === 0) return plain

  const allowed = await modelAllowed($, config)
  if (allowed !== 'ok') {
    return `${plain}\n(riassunto deterministico: ${allowed === 'headless' ? 'sessione senza interfaccia' : 'budget del modello esaurito o spento'})`
  }

  await countModelCall($)
  const work = $.model.complete({ model: 'haiku', system: SUMMARY_SYSTEM, prompt: summaryPrompt(recent), maxTokens: SUMMARY_MAX_TOKENS, effort: 'low', timeoutMs: config.modelDeadlineMs })
  // Due cinture: `timeoutMs` ferma la richiesta, la gara ferma l'attesa anche se il motore non risponde.
  const raced = await raceDeadline(work, fire => $.clock.after(config.modelDeadlineMs, fire))
  if (raced.kind === 'late') {
    await countModelFailure($)
    return `${plain}\n(riassunto deterministico: il modello non ha risposto entro ${Math.round(config.modelDeadlineMs / 1000)} s)`
  }
  if (raced.kind === 'failed') {
    await countModelFailure($)
    return `${plain}\n(riassunto deterministico: richiesta rifiutata: ${errorText(raced.error)})`
  }
  const reply = raced.value
  if (!reply.isAnswered) {
    await countModelFailure($)
    return `${plain}\n(riassunto deterministico: il modello non ha risposto: ${reply.reason})`
  }
  await update($, USAGE, usage => ({ ...usage, inputTokens: usage.inputTokens + reply.usage.input_tokens, outputTokens: usage.outputTokens + reply.usage.output_tokens }))
  const text = clampSummary(reply.text)
  return text.length === 0 ? `${plain}\n(riassunto deterministico: risposta vuota)` : `Riassunto di ${recent.length} note (modello):\n${text}`
}

// --- Registrazione di cio che il modello vede ------------------------------------------

/**
 * Registra tool, tipo di subagent e comando. Idempotente: registrare di nuovo lo stesso
 * nome lo sostituisce. Va rifatto a ogni `session.start` perche un hot reload ritira i tool
 * non ri-registrati. Non lancia mai: l'esito sta in `registry` e `/broker status` lo mostra.
 */
async function announce($: Dollar, config: BrokerConfig, isInteractive: boolean): Promise<void> {
  const registered: string[] = []
  const failed: string[] = []
  for (const def of toolsForLevel(config.level)) {
    try {
      await $.tool.register({ name: def.id, description: def.description, inputSchema: def.inputSchema, isDeferred: def.isDeferred })
      registered.push(def.id)
    } catch {
      failed.push(def.id)
    }
  }
  let agent: string | null = null
  try {
    agent = (await $.agent.register(reviewerDefinition(config))).agent
  } catch {
    agent = null
  }
  let command = false
  try {
    await $.command.register({ name: 'broker', description: 'Memoria di progetto, tool del modello e reviewer: stato, esportazione, pulizia', argumentHint: '[status|tools|summarize|spawn|forget|export]' })
    command = true
  } catch {
    command = false
  }
  const at = await $.clock.now()
  await update($, REGISTRY, () => ({ tools: registered, failed, agent, command, interactive: isInteractive, at }))
}

/** Se la registrazione e fallita (o non e mai avvenuta) la si ritenta, senza martellare il motore. */
async function healRegistration($: Dollar, config: BrokerConfig): Promise<void> {
  const registry = await read($, REGISTRY)
  const now = await $.clock.now()
  const isMissing = registry.at === 0 || registry.failed.length > 0 || !registry.command
  if (isMissing && (registry.at === 0 || now - registry.at >= RETRY_REGISTRATION_MS)) await announce($, config, registry.interactive)
}

/** Porta lo store alla versione corrente all'avvio (migrazione). Se e di una versione piu nuova lo dice e non lo tocca. */
async function prepareStore($: Dollar): Promise<void> {
  try {
    const state = await ensureSchema(storageOf($), await $.clock.now())
    if (!state.ok) $.ui.log(`tools-agents-broker: ${state.reason}`)
  } catch {
    // Si riprova alla prima chiamata di un tool: lo store non deve impedire l'avvio.
  }
}

// --- Servire i tool ----------------------------------------------------------------------

type ToolEvent = Readonly<Record<string, unknown>> & { readonly agentId?: string | undefined }

async function serve($: Dollar, config: BrokerConfig, id: ToolId, e: ToolEvent): Promise<{ result: string } | { deny: string }> {
  const now = await $.clock.now()
  const outcome = await handleToolCall(config, { tool: id, raw: argumentsOf(e), actor: e.agentId === undefined ? 'main' : 'agent' }, portsFor($, config, now))
  return outcome.kind === 'result' ? { result: outcome.text } : { deny: outcome.text }
}

async function verdictFor($: Dollar, config: BrokerConfig, id: ToolId): Promise<{ decision: 'allow' | 'ask' | 'deny'; reason: string }> {
  const def = TOOLS.find(tool => tool.id === id)
  if (def === undefined) return { decision: 'deny', reason: 'unknown tool' }
  return checkVerdict(config, def.access, await read($, GRANTS))
}

// --- Il reviewer ---------------------------------------------------------------------------

/** Reviewer vivi secondo il motore (anche quelli avviati dal modello). Se l'elenco non risponde, si conta quel che sappiamo. */
async function liveReviewers($: Dollar): Promise<number> {
  try {
    return countLiveReviewers(await $.agent.list())
  } catch {
    return 0
  }
}

async function offered($: Dollar, config: BrokerConfig): Promise<boolean> {
  const jobs = await read($, JOBS)
  const now = await $.clock.now()
  // Domanda a basso costo prima: se per scelta o per livello non si offre, l'elenco degli agenti non serve.
  if (!isOffered(config, jobs, now)) return false
  return isOffered(config, jobs, now, await liveReviewers($))
}

async function spawnReviewer($: Dollar, config: BrokerConfig, rest: string): Promise<string> {
  if (rest.length < 5) return 'Uso: /broker spawn <cosa far rivedere>, per esempio: /broker spawn controlla le modifiche non committate in src/'
  const now = await $.clock.now()
  const task = reviewerTask(redactSecrets(rest).text)
  const token = newToken(now, rest, (await read($, JOBS)).length)
  // Prenotazione con CAS: due /broker spawn ravvicinati non possono superare maxReviewers.
  const live = await liveReviewers($)
  const booked = await update($, JOBS, jobs => (reviewersBusy(jobs, now, live) >= config.maxReviewers ? jobs : startJob(jobs, token, rest, now)))
  if (!booked.some(job => job.token === token)) {
    await auditCommand($, 'spawn', 'agent', 'denied', rest, 'too many reviewers')
    return `Ci sono gia ${reviewersBusy(booked, now, live)} reviewer attivi (massimo ${config.maxReviewers}). Aspetta che finiscano: /broker status.`
  }
  try {
    const spawned = await $.agent.spawn({ subagentType: REVIEWER_TYPE, prompt: task, description: 'broker review' })
    if (spawned.deny !== undefined) {
      await update($, JOBS, jobs => failJob(jobs, token, `spawn refused: ${spawned.deny}`, now))
      await auditCommand($, 'spawn', 'agent', 'denied', rest, spawned.deny)
      return `Avvio rifiutato da un altro plugin: ${oneLine(spawned.deny, 160)}`
    }
    const agentId = spawned.agentId
    await auditCommand($, 'spawn', 'agent', 'ok', rest)
    // `spawn` risolve quando il subagent e PARTITO: se l'id manca (il motore non sempre lo da) il lavoro resta
    // `starting` e il suo turn.complete verra associato per adozione (vedi settleReviewer), non annullato.
    if (agentId === undefined) {
      return `Reviewer avviato in background (lavoro ${token}, modello ${spawned.model}; id non ancora noto). Quando finisce la sua risposta diventa una nota di tipo review: /broker status, oppure project_memory_search.`
    }
    await update($, JOBS, jobs => bindAgent(jobs, token, agentId))
    return `Reviewer avviato in background (lavoro ${token}, agent ${agentId}, modello ${spawned.model}). Quando finisce la sua risposta diventa una nota di tipo review: /broker status, oppure project_memory_search.`
  } catch (error) {
    await update($, JOBS, jobs => failJob(jobs, token, errorText(error), now))
    await auditCommand($, 'spawn', 'agent', 'error', rest, errorText(error))
    return `Avvio non riuscito: ${errorText(error)}`
  }
}

type SubagentTurn = { readonly agentId: string; readonly answer: string; readonly reason: string }

/**
 * Il `turn.complete` di un subagent: se appartiene a un nostro reviewer chiude il lavoro e
 * conserva la risposta come nota. Altri subagent (del modello, di altri plugin) si ignorano.
 */
async function settleReviewer($: Dollar, config: BrokerConfig, e: SubagentTurn): Promise<void> {
  const now = await $.clock.now()
  const found = findForCompletion(await read($, JOBS), e.agentId)
  if (found === undefined) return
  if (!found.isAdoption && (found.job.status === 'done' || found.job.status === 'failed')) return
  if (found.isAdoption) {
    // Il completamento e arrivato prima che spawn ci desse l'id: prima di adottare il lavoro in
    // partenza si verifica, con l'elenco degli agenti del motore, che sia un NOSTRO reviewer.
    const listed = await $.agent.list().catch((): never[] => [])
    const row = listed.find(agent => agent.id === e.agentId)
    if (row === undefined || row.spawnedBy !== PLUGIN_NAME || row.type !== REVIEWER_TYPE) return
  }
  const isGood = e.reason === 'answer' && e.answer.trim().length > 0
  const token = found.job.token
  const summary = isGood ? oneLine(redactSecrets(e.answer).text, 160) : `the reviewer ended without an answer (${e.reason})`
  await update($, JOBS, jobs => settleJob(jobs, token, e.agentId, isGood ? 'done' : 'failed', summary, now))
  if (!isGood) {
    $.ui.toast(`Reviewer ${token}: terminato senza risposta (${e.reason})`)
    return
  }
  const body = clip(redactSecrets(e.answer).text, 1900)
  const saved = await saveNote(storageOf($), { text: `Review ${token}:\n${body}`, kind: 'review', tags: ['review'], pinned: false }, { now, maxNotes: config.maxNotes, by: 'broker' })
  $.ui.toast(saved.kind === 'created' || saved.kind === 'refreshed' ? `Reviewer ${token} finito: nota [${saved.note.id}]` : `Reviewer ${token} finito, ma la nota non e stata salvata`)
}

// --- Comandi /broker -------------------------------------------------------------------------

async function cmdStatus($: Dollar, config: BrokerConfig): Promise<string> {
  const storage = storageOf($)
  const [registry, turn, usage, grants, jobs, now, loaded, lists, auditCount, schema, audit] = await Promise.all([
    read($, REGISTRY),
    read($, TURN),
    read($, USAGE),
    read($, GRANTS),
    read($, JOBS),
    $.clock.now(),
    loadNotes(storage),
    keysWith(storage, KEY.listPrefix),
    countAudit(storage),
    schemaLabel(storage),
    recentAudit(storage, 5),
  ])
  return statusReport({
    config,
    registry,
    turn,
    usage,
    grants,
    jobs,
    now,
    notes: { total: loaded.notes.length + loaded.corruptKeys.length, pinned: loaded.notes.filter(note => note.pinned).length, corrupt: loaded.corruptKeys.length },
    listCount: lists.length,
    auditCount,
    schema,
    audit,
  })
}

async function cmdTools($: Dollar, config: BrokerConfig): Promise<string> {
  let engineNames: Set<string> | undefined
  try {
    engineNames = new Set((await $.tool.list()).map(tool => tool.name))
  } catch {
    engineNames = undefined
  }
  return toolsReport({ config, registry: await read($, REGISTRY), engineNames })
}

async function cmdForget($: Dollar, rest: string): Promise<string> {
  const storage = storageOf($)
  const words = rest.split(/\s+/).filter(word => word.length > 0)
  const target = words[0]
  if (target === undefined) return 'Uso: /broker forget <id>  oppure  /broker forget all --yes (le note fissate restano)'
  if (target === 'all') {
    if (!words.includes('--yes')) return "Cancellerebbe tutte le note non fissate. Se e quello che vuoi: /broker forget all --yes"
    const removed = await forgetWhere(storage, note => note.pinned)
    await auditCommand($, 'forget', 'destructive', 'ok', `all unpinned (${removed})`)
    return `Cancellate ${removed} note (le fissate sono rimaste).`
  }
  if (!ID.test(target)) return `'${oneLine(target, 20)}' non e un id di nota. /broker export li mostra tutti.`
  const gone = await forgetNote(storage, target)
  if (gone === undefined) return `Nessuna nota con id '${target}'.`
  await auditCommand($, 'forget', 'destructive', 'ok', `id=${target}`)
  return `Cancellata [${gone.id}] (${gone.kind}): ${oneLine(gone.text, 70)}`
}

async function cmdExport($: Dollar, rest: string): Promise<string> {
  const storage = storageOf($)
  const path = rest.trim()
  if (path.length > 0) {
    const problem = exportPathProblem(path)
    if (problem !== undefined) return `Export rifiutato: ${problem}.`
  }
  const [{ notes }, lists, now] = await Promise.all([loadNotes(storage), loadAllChecklists(storage), $.clock.now()])
  const markdown = exportMarkdown(notes, lists, now)
  if (path.length === 0) {
    await auditCommand($, 'export', 'read', 'ok', `${notes.length} notes to screen`)
    return markdown
  }
  await $.fs.write(path, `${markdown}\n`)
  await auditCommand($, 'export', 'read', 'ok', `${notes.length} notes to ${path}`)
  return `Esportate ${notes.length} note e ${lists.length} checklist (redatte) in ${path}.`
}

async function runBroker($: Dollar, config: BrokerConfig, args: string): Promise<string> {
  const command = parseBrokerArgs(args)
  switch (command.sub) {
    case 'status':
      return cmdStatus($, config)
    case 'tools':
      return cmdTools($, config)
    case 'summarize':
      return summarize($, config, command.rest)
    case 'spawn':
      return spawnReviewer($, config, command.rest)
    case 'forget':
      return cmdForget($, command.rest)
    case 'export':
      return cmdExport($, command.rest)
    case 'help':
      return helpText()
    case 'unknown':
      return `Comando sconosciuto: '${command.word}'.\n${helpText()}`
  }
}

// --- Il modulo -------------------------------------------------------------------------------------

export const register: Register = (on, options) => {
  const config = parseConfig(options)

  // Un solo posto dove (ri)registrare tutto. Scatta all'avvio e dopo ogni hot reload.
  on('session.start', async ($, e, next) => {
    await prepareStore($)
    await announce($, config, e.isInteractive)
    return next(e)
  })

  // Il turno principale azzera i contatori dei tetti; qui si riprova anche una registrazione fallita.
  on('turn.start', async ($, e, next) => {
    try {
      await update($, TURN, () => ({ id: e.turnId, calls: 0, writes: 0 }))
      await healRegistration($, config)
    } catch {
      // La contabilita non deve mai fermare un turno.
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    try {
      if (e.agentId === undefined) await update($, TURN, () => ({ id: e.turnId, calls: 0, writes: 0 }))
      else await settleReviewer($, config, { agentId: e.agentId, answer: e.answer, reason: e.reason })
    } catch {
      // Un errore qui perde una nota, non il turno.
    }
    return next(e)
  })

  // Il reviewer e nascosto al modello salvo scelta esplicita; il /broker spawn della persona funziona sempre.
  on('agent.offer', { agent: 'tools-agents-broker:reviewer' }, async $ => ({ isOffered: await offered($, config) })).catch(() => ({ isOffered: false }))

  on('command.run', { command: 'broker' }, async ($, e) => ({ text: await runBroker($, config, e.args) })).catch(() => ({ text: 'broker: errore interno, riprova (dettagli nel log di debug).' }))

  // Un hook per tool, filtrato per nome: nessun altro tool passa di qui. Ogni hook e fail-closed:
  // se lancia o sfora il tempo, la chiamata e RIFIUTATA (un guardiano che fallisce, altrimenti, lascerebbe passare).
  for (const def of TOOLS) {
    on('tool.call', { tool: toolFullName(def.id) }, ($, e) => serve($, config, def.id, e)).catch(($, e, next) => (next.called ? next(e) : { deny: 'tools-agents-broker: internal error, the call was refused and nothing was changed' }))
    // Il verdetto "a secco" per chi interroga con $.tool.check; la politica vera sta in `serve`.
    on('tool.check', { tool: toolFullName(def.id) }, async $ => verdictFor($, config, def.id)).catch(() => ({ decision: 'deny' as const, reason: 'tools-agents-broker: check failed' }))
  }
}
