// Testi per la PERSONA (i comandi /broker). Italiano, compatti. Pura: riceve i dati gia
// letti dall'adapter e li impagina. Nessun contenuto non redatto esce da qui.

import type { BrokerGrants, BrokerJob, BrokerRegistry, BrokerTurn, BrokerUsage } from '../../types/index'
import { auditLine } from './audit'
import type { AuditEntry } from './audit'
import type { Checklist } from './checklist'
import type { BrokerConfig } from './config'
import type { Note } from './notes'
import { redactForLog } from './redact'
import { TOOLS, toolFullName } from './specs'
import { levelAllows } from './policy'
import { clip, isoDay, isoTime, oneLine } from './text'
import { activeCount } from './reviewer'

export const SUBCOMMANDS = ['status', 'tools', 'forget', 'export', 'spawn', 'summarize', 'help'] as const
export type Subcommand = (typeof SUBCOMMANDS)[number]

export type ParsedCommand = { sub: Subcommand | 'unknown'; rest: string; word: string }

/** `/broker <sub> <resto>`; senza argomenti vale `status`. */
export function parseBrokerArgs(args: string): ParsedCommand {
  const trimmed = args.trim()
  if (trimmed.length === 0) return { sub: 'status', rest: '', word: 'status' }
  const space = trimmed.search(/\s/)
  const word = (space < 0 ? trimmed : trimmed.slice(0, space)).toLowerCase()
  const rest = space < 0 ? '' : trimmed.slice(space + 1).trim()
  const sub = SUBCOMMANDS.find(candidate => candidate === word)
  return { sub: sub ?? 'unknown', rest, word: oneLine(word, 24) }
}

export function helpText(): string {
  return [
    'Uso: /broker <comando>',
    '  status              stato: livello, tool, memoria, budget, ultime righe di audit',
    '  tools               i tool offerti al modello e se il motore li vede',
    '  summarize [n]       riassume le ultime n note (con il modello, o in modo deterministico)',
    '  spawn <richiesta>   avvia il reviewer (subagent in sola lettura) in background',
    '  forget <id>         cancella una nota',
    '  forget all --yes    cancella tutte le note NON fissate',
    '  export [file.md]    esporta note e checklist redatte (a video, o in un file sotto la cartella di lavoro)',
  ].join('\n')
}

export type StatusData = {
  config: BrokerConfig
  registry: BrokerRegistry
  turn: BrokerTurn
  usage: BrokerUsage
  grants: BrokerGrants
  jobs: readonly BrokerJob[]
  now: number
  notes: { total: number; pinned: number; corrupt: number }
  listCount: number
  auditCount: number
  schema: string
  audit: readonly AuditEntry[]
}

export function statusReport(data: StatusData): string {
  const { config, registry, usage } = data
  const registered = registry.tools.length
  const expected = TOOLS.filter(tool => levelAllows(config.level, tool.access)).length
  const failed = registry.failed.length > 0 ? ` · falliti: ${registry.failed.join(', ')}` : ''
  const lines = [
    `Livello: ${config.level} · conferma: ${config.confirm} · segreti: ${config.redaction}`,
    `Tetti per turno: ${config.maxCallsPerTurn} chiamate, ${config.maxWritesPerTurn} scritture (turno corrente: ${data.turn.calls} / ${data.turn.writes})`,
    `Tool registrati: ${registered}/${expected}${failed}`,
    `Reviewer: ${registry.agent ?? 'non registrato'} · offerto al modello: ${config.reviewerOffer === 'model' && config.level !== 'off' ? 'si' : 'no'} · attivi ${activeCount(data.jobs, data.now)}/${config.maxReviewers}`,
    `Memoria: ${data.notes.total} note (${data.notes.pinned} fissate${data.notes.corrupt > 0 ? `, ${data.notes.corrupt} illeggibili` : ''}, tetto ${config.maxNotes}) · ${data.listCount} checklist · schema ${data.schema}`,
    `Modello: ${usage.modelCalls}/${config.modelBudget} chiamate (${usage.modelFailures} senza risposta) · etichette automatiche: ${config.autoLabel ? 'si' : 'no'}`,
    `Permesso di sessione per le scritture: ${data.grants.writes ? 'concesso' : 'no'}`,
  ]
  if (!registry.interactive) lines.push('Sessione senza interfaccia: conferme impossibili (azioni da confermare negate), niente etichette automatiche.')
  const jobs = data.jobs.slice(-3)
  if (jobs.length > 0) {
    lines.push('Ultimi lavori del reviewer:')
    for (const job of jobs) lines.push(`  ${job.token} ${job.status.padEnd(8)} ${job.description}`)
  }
  lines.push(data.audit.length === 0 ? `Audit: nessuna voce (${data.auditCount} in archivio).` : `Audit (ultime ${data.audit.length} di ${data.auditCount}):`)
  for (const entry of data.audit) lines.push(`  ${auditLine(entry)}`)
  return lines.join('\n')
}

export type ToolsData = {
  config: BrokerConfig
  registry: BrokerRegistry
  /** I nomi che `$.tool.list()` mostra davvero, o undefined se non si e potuto chiedere. */
  engineNames: ReadonlySet<string> | undefined
}

export function toolsReport(data: ToolsData): string {
  const rows = TOOLS.map(tool => {
    const full = toolFullName(tool.id)
    const allowed = levelAllows(data.config.level, tool.access)
    const registered = data.registry.tools.includes(tool.id)
    const seen = data.engineNames === undefined ? 'n/d' : data.engineNames.has(full) ? 'si' : 'no'
    const state = !allowed ? 'spento dal livello' : registered ? 'registrato' : 'NON registrato'
    return `  ${tool.id.padEnd(22)} ${tool.access.padEnd(11)} ${(tool.isDeferred ? 'ToolSearch' : 'nel prompt').padEnd(11)} ${state.padEnd(19)} visto dal motore: ${seen}`
  })
  return [`Tool del broker (prefisso mcp__tools-agents-broker__), livello ${data.config.level}:`, ...rows].join('\n')
}

/** Nome di file ammesso per l'export: relativo, senza `..`, senza unita o percorsi di rete, estensione .md/.txt. */
export function exportPathProblem(path: string): string | undefined {
  if (path.length === 0 || path.length > 120) return 'percorso vuoto o troppo lungo (max 120 caratteri)'
  if (!/^[A-Za-z0-9._\\/ -]+$/.test(path)) return 'il percorso contiene caratteri non ammessi (solo lettere, cifre, . _ - spazio e separatori)'
  if (/^[\\/]/.test(path) || /^[A-Za-z]:/.test(path)) return 'serve un percorso RELATIVO alla cartella di lavoro (niente radice, niente lettera di unita)'
  if (path.split(/[\\/]/).some(part => part === '..' || part === '')) return "il percorso non puo contenere '..' o segmenti vuoti"
  if (!/\.(md|txt)$/i.test(path)) return 'il file deve finire in .md o .txt'
  return undefined
}

const EXPORT_MAX_CHARS = 40_000

/** Markdown delle note e delle checklist, redatto (segreti, email, nomi utente nei percorsi). */
export function exportMarkdown(notes: readonly Note[], lists: readonly Checklist[], now: number): string {
  const safe = (text: string): string => redactForLog(text).text
  const out: string[] = [`# Memoria di progetto (esportata il ${isoDay(now)} ${isoTime(now)} UTC)`, '', `${notes.length} note, ${lists.length} checklist. Segreti, email e nomi utente nei percorsi sono mascherati.`]
  if (notes.length > 0) {
    out.push('', '## Note')
    for (const note of [...notes].sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1))) {
      const meta = [note.kind, isoDay(note.updatedAt), ...(note.topic !== null ? [`topic: ${note.topic}`] : []), ...(note.tags.length > 0 ? [`tag: ${note.tags.join(', ')}`] : []), ...(note.pinned ? ['fissata'] : [])]
      out.push('', `### [${note.id}] ${meta.join(' · ')}`, '', safe(note.text))
    }
  }
  for (const list of lists) {
    out.push('', `## Checklist ${list.name}`, '')
    for (const item of list.items) out.push(`- [${item.done ? 'x' : ' '}] ${item.id} ${safe(oneLine(item.text, 200))}`)
  }
  const text = out.join('\n')
  return text.length > EXPORT_MAX_CHARS ? `${clip(text, EXPORT_MAX_CHARS)}\n\n_(troncato a ${EXPORT_MAX_CHARS} caratteri)_` : text
}
