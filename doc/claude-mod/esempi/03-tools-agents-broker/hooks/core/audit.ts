// Registro di audit di ogni chiamata ai tool del broker. Una chiave per voce
// (`a:<tempo><contatore><hash>`, ordinabile): nessuna scrittura condivisa da
// riscrivere, quindi nessuna corsa. Ogni testo passa da redactForLog PRIMA di
// essere scritto, e non si registra mai il contenuto intero: solo un'anteprima.

import { LIMITS } from './config'
import { redactForLog } from './redact'
import { KEY, keysWith } from './storage'
import type { Storage } from './storage'
import { base36, fnv1a, isoDay, isoTime, oneLine } from './text'

export type AuditOutcome = 'ok' | 'denied' | 'invalid' | 'error'
export type AuditActor = 'main' | 'agent' | 'user'

export type AuditEntry = {
  at: number
  /** Nome breve del tool (project_memory_save) o del comando (broker.forget). */
  tool: string
  access: string
  outcome: AuditOutcome
  actor: AuditActor
  /** Anteprima gia ripulita e redatta, una riga. */
  summary: string
  /** Perche e stata negata o e fallita; vuota se ok. */
  why: string
}

export type AuditInput = {
  at: number
  tool: string
  access: string
  outcome: AuditOutcome
  actor: AuditActor
  summary: string
  why?: string
}

/** Costruisce la voce: redige, taglia e riduce a una riga. Non si fida di nessun campo. */
export function buildAudit(input: AuditInput): AuditEntry {
  return {
    at: input.at,
    tool: oneLine(input.tool, 48),
    access: oneLine(input.access, 16),
    outcome: input.outcome,
    actor: input.actor,
    summary: oneLine(redactForLog(oneLine(input.summary, 400)).text, 120),
    why: oneLine(redactForLog(oneLine(input.why ?? '', 400)).text, 160),
  }
}

/** Chiave ordinabile per tempo; contatore di sessione e hash evitano collisioni nello stesso millisecondo. */
export function auditKey(entry: AuditEntry, seq: number): string {
  return `${KEY.auditPrefix}${base36(entry.at, 9)}${base36(seq, 3)}${base36(fnv1a(`${entry.tool}|${entry.summary}`), 4)}`
}

export async function writeAudit(storage: Storage, entry: AuditEntry, seq: number): Promise<void> {
  await storage.set(auditKey(entry, seq), entry)
}

function readEntry(raw: unknown): AuditEntry | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const r = raw as Record<string, unknown>
  const outcome = r.outcome === 'ok' || r.outcome === 'denied' || r.outcome === 'invalid' || r.outcome === 'error' ? r.outcome : undefined
  const actor = r.actor === 'agent' || r.actor === 'user' ? r.actor : 'main'
  if (typeof r.at !== 'number' || typeof r.tool !== 'string' || outcome === undefined) return undefined
  return {
    at: r.at,
    tool: r.tool,
    access: typeof r.access === 'string' ? r.access : '',
    outcome,
    actor,
    summary: typeof r.summary === 'string' ? r.summary : '',
    why: typeof r.why === 'string' ? r.why : '',
  }
}

/** Le ultime `count` voci, dalla piu recente. */
export async function recentAudit(storage: Storage, count: number): Promise<AuditEntry[]> {
  const keys = (await keysWith(storage, KEY.auditPrefix)).sort().reverse().slice(0, count)
  const entries: AuditEntry[] = []
  for (const key of keys) {
    const entry = readEntry(await storage.get(key))
    if (entry !== undefined) entries.push(entry)
  }
  return entries
}

export async function countAudit(storage: Storage): Promise<number> {
  return (await keysWith(storage, KEY.auditPrefix)).length
}

/** Tiene solo le `keep` voci piu recenti. Restituisce quante ne ha tolte. */
export async function trimAudit(storage: Storage, keep: number = LIMITS.auditEntries): Promise<number> {
  const keys = (await keysWith(storage, KEY.auditPrefix)).sort()
  const excess = keys.length - keep
  if (excess <= 0) return 0
  for (const key of keys.slice(0, excess)) await storage.delete(key)
  return excess
}

/** La potatura costa una `keys()`: si fa ogni tanto, non a ogni scrittura. */
export function isTrimDue(seq: number): boolean {
  return seq > 0 && seq % LIMITS.auditTrimEvery === 0
}

/** Riga leggibile (per /broker status). */
export function auditLine(entry: AuditEntry): string {
  const who = entry.actor === 'main' ? '' : ` [${entry.actor}]`
  const why = entry.why.length > 0 ? ` (${entry.why})` : ''
  return `${isoDay(entry.at)} ${isoTime(entry.at)} ${entry.outcome.padEnd(7)} ${entry.tool}${who} ${entry.summary}${why}`.trimEnd()
}
