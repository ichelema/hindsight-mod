// Il ledger di audit: un buffer circolare di decisioni, con versione di schema,
// migrazione dai formati precedenti, unione tra sessioni ed esportazione JSONL.
//
// Dove vive: in `$.state` per la sessione (sopravvive al hot reload, e' reattivo)
// e in `$.store` per le sessioni future. Lo store e' condiviso tra sessioni
// concorrenti e non e' atomico (get poi set): per non perdere righe altrui si
// scrive sempre "leggi, UNISCI per chiave, tronca, scrivi" (`mergeLedgers`);
// l'ultima scrittura puo' ancora perdere righe nate nello stesso istante, ed e'
// un limite dichiarato nel README.

import { clip, oneLine, redact } from './redact'
import type { AskOutcome, Counters, Ledger, LedgerEntry, Mode } from './types'

/** Versione corrente dello schema persistito. */
export const LEDGER_SCHEMA = 2
/** Tag di `atom({ shape })`: se cambia, il codice nuovo rifiuta il valore vecchio in `$.state`. */
export const LEDGER_SHAPE = 'policy-guard.ledger.v2'
export const MIN_LEDGER_SIZE = 20
export const MAX_LEDGER_SIZE = 2000
export const DEFAULT_LEDGER_SIZE = 200

export function emptyLedger(): Ledger {
  return { schema: LEDGER_SCHEMA, seq: 0, entries: [] }
}

export function emptyCounters(): Counters {
  return { total: 0, allowed: 0, denied: 0, asked: 0, askAllowed: 0, askDenied: 0, rewritten: 0, logged: 0, wouldDeny: 0, wouldAsk: 0, failClosed: 0, errors: 0 }
}

export const entryKey = (entry: Pick<LedgerEntry, 'sid' | 'n'>): string => `${entry.sid}:${entry.n}`

export type EntryDraft = Omit<LedgerEntry, 'sid' | 'n'>

/** Taglia e redige ogni testo: il ledger non deve crescere ne' trapelare. */
function sanitize(entry: LedgerEntry): LedgerEntry {
  return {
    ...entry,
    sid: clip(entry.sid, 16),
    tool: clip(entry.tool, 80),
    via: entry.via === null ? null : clip(entry.via, 80),
    rule: entry.rule === null ? null : clip(entry.rule, 64),
    matched: entry.matched.slice(0, 12).map(id => clip(id, 64)),
    rewrote: entry.rewrote.slice(0, 4).map(note => clip(oneLine(redact(note)), 200)),
    summary: clip(oneLine(redact(entry.summary)), 240),
    reason: clip(oneLine(redact(entry.reason)), 400),
    evidence: clip(oneLine(redact(entry.evidence)), 300),
    flags: entry.flags.slice(0, 8).map(flag => clip(flag, 24)),
  }
}

/** Aggiunge una riga: `n` e' il prossimo della sessione, il buffer scarta le piu' vecchie. */
export function appendEntry(ledger: Ledger, sid: string, draft: EntryDraft, maxSize: number): { ledger: Ledger; entry: LedgerEntry } {
  const max = Math.min(MAX_LEDGER_SIZE, Math.max(MIN_LEDGER_SIZE, Math.floor(maxSize)))
  const entry = sanitize({ ...draft, sid: sid.slice(0, 8), n: ledger.seq + 1 })
  const entries = [...ledger.entries, entry]
  return { ledger: { schema: LEDGER_SCHEMA, seq: entry.n, entries: entries.length > max ? entries.slice(entries.length - max) : entries }, entry }
}

// ---------------------------------------------------------------------------
// Lettura difensiva e migrazione

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback)
const finiteNumber = (value: unknown, fallback = 0): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)
const stringList = (value: unknown): string[] => (Array.isArray(value) ? (value as unknown[]).filter((v): v is string => typeof v === 'string') : [])
const DECISIONS: readonly string[] = ['allow', 'deny']
const WOULD: readonly string[] = ['allow', 'deny', 'ask']
const ASKS: readonly string[] = ['allowed', 'allowed-session', 'denied', 'timeout', 'headless', 'headless-allowed', 'closed', 'aborted', 'unsupported']

/** Una riga di schema 2, controllata campo per campo; null se non e' recuperabile. */
function readEntry(raw: unknown): LedgerEntry | null {
  if (!isRecord(raw)) return null
  const t = finiteNumber(raw.t, -1)
  if (t < 0 || typeof raw.tool !== 'string') return null
  const decision = DECISIONS.includes(text(raw.decision)) ? (raw.decision as 'allow' | 'deny') : null
  if (decision === null) return null
  const would = WOULD.includes(text(raw.would)) ? (raw.would as LedgerEntry['would']) : decision
  const ask = ASKS.includes(text(raw.ask)) ? (raw.ask as AskOutcome) : null
  const mode: Mode = raw.mode === 'audit' ? 'audit' : 'enforce'
  return sanitize({
    sid: text(raw.sid, 'unknown'),
    n: Math.max(0, Math.floor(finiteNumber(raw.n))),
    t,
    tool: raw.tool,
    via: typeof raw.via === 'string' ? raw.via : null,
    decision,
    would,
    ask,
    rule: typeof raw.rule === 'string' ? raw.rule : null,
    matched: stringList(raw.matched),
    rewrote: stringList(raw.rewrote),
    mode,
    summary: text(raw.summary),
    reason: text(raw.reason),
    evidence: text(raw.evidence),
    flags: stringList(raw.flags),
  })
}

/** Schema 1 (mai uscito: serve a mostrare come si scrive una migrazione): { t, tool, decision, rule, summary }. */
function readEntryV1(raw: unknown, index: number): LedgerEntry | null {
  if (!isRecord(raw)) return null
  const t = finiteNumber(raw.t, -1)
  const decision = raw.decision === 'allow' || raw.decision === 'deny' ? raw.decision : null
  if (t < 0 || typeof raw.tool !== 'string' || decision === null) return null
  const rule = typeof raw.rule === 'string' ? raw.rule : null
  return sanitize({
    sid: 'legacy',
    n: index + 1,
    t,
    tool: raw.tool,
    via: null,
    decision,
    would: decision,
    ask: null,
    rule,
    matched: rule === null ? [] : [rule],
    rewrote: [],
    mode: 'enforce',
    summary: text(raw.summary),
    reason: '',
    evidence: '',
    flags: ['migrated'],
  })
}

export type MigrationResult = {
  ledger: Ledger
  /** Versione da cui si e' migrati (0 = elenco nudo); null = gia' corrente o vuoto. */
  from: number | null
  /** Righe scartate perche' illeggibili. */
  dropped: number
  /** Scritto da una versione piu' nuova: NON sovrascrivere lo store con una nostra versione. */
  tooNew: boolean
}

/** Porta qualunque valore letto da `$.store` allo schema corrente, senza mai lanciare. */
export function migrateLedger(raw: unknown): MigrationResult {
  if (raw === undefined || raw === null) return { ledger: emptyLedger(), from: null, dropped: 0, tooNew: false }
  let version = 0
  let rows: unknown[] = []
  let seq = 0
  if (Array.isArray(raw)) {
    rows = raw as unknown[]
  } else if (isRecord(raw)) {
    version = Math.floor(finiteNumber(raw.schema, -1))
    if (version > LEDGER_SCHEMA) return { ledger: emptyLedger(), from: version, dropped: 0, tooNew: true }
    if (version < 0 || !Array.isArray(raw.entries)) return { ledger: emptyLedger(), from: null, dropped: 1, tooNew: false }
    rows = raw.entries as unknown[]
    seq = Math.max(0, Math.floor(finiteNumber(raw.seq)))
  } else {
    return { ledger: emptyLedger(), from: null, dropped: 1, tooNew: false }
  }
  const entries: LedgerEntry[] = []
  let dropped = 0
  rows.slice(-MAX_LEDGER_SIZE).forEach((row, index) => {
    const entry = version >= 2 ? readEntry(row) : readEntryV1(row, index)
    if (entry === null) dropped += 1
    else entries.push(entry)
  })
  const highest = entries.reduce((max, e) => Math.max(max, e.n), 0)
  return { ledger: { schema: LEDGER_SCHEMA, seq: Math.max(seq, highest), entries }, from: version >= LEDGER_SCHEMA ? null : version, dropped, tooNew: false }
}

// ---------------------------------------------------------------------------
// Unione, filtri, esportazione

/** Unisce due elenchi senza duplicati (chiave sid:n), in ordine di tempo, tenendo le piu' recenti. */
export function mergeEntries(a: readonly LedgerEntry[], b: readonly LedgerEntry[], maxSize: number): LedgerEntry[] {
  const max = Math.min(MAX_LEDGER_SIZE, Math.max(MIN_LEDGER_SIZE, Math.floor(maxSize)))
  const byKey = new Map<string, LedgerEntry>()
  for (const entry of [...a, ...b]) byKey.set(entryKey(entry), entry)
  const merged = [...byKey.values()].sort((x, y) => x.t - y.t || x.sid.localeCompare(y.sid) || x.n - y.n)
  return merged.length > max ? merged.slice(merged.length - max) : merged
}

export type EntryFilter = {
  /** `deny`/`allow` = decisione finale; `ask` = passata da una domanda; `would` = audit che avrebbe negato. */
  kind?: 'deny' | 'allow' | 'ask' | 'would' | 'rewrite'
  tool?: string
  rule?: string
  sid?: string
}

export function filterEntries(entries: readonly LedgerEntry[], filter: EntryFilter): LedgerEntry[] {
  return entries.filter(entry => {
    if (filter.tool !== undefined && !entry.tool.toLowerCase().includes(filter.tool.toLowerCase())) return false
    if (filter.rule !== undefined && !entry.matched.includes(filter.rule) && entry.rule !== filter.rule) return false
    if (filter.sid !== undefined && entry.sid !== filter.sid) return false
    switch (filter.kind) {
      case 'deny':
        return entry.decision === 'deny'
      case 'allow':
        return entry.decision === 'allow'
      case 'ask':
        return entry.ask !== null || entry.would === 'ask'
      case 'would':
        return entry.mode === 'audit' && entry.would !== 'allow'
      case 'rewrite':
        return entry.rewrote.length > 0 || entry.flags.includes('would-rewrite')
      default:
        return true
    }
  })
}

/** Una riga JSON per voce (JSON Lines): si legge con jq, con grep, con qualunque strumento di log. */
export function toJsonl(entries: readonly LedgerEntry[]): string {
  return entries.map(entry => JSON.stringify(entry)).join('\n') + (entries.length > 0 ? '\n' : '')
}

// ---------------------------------------------------------------------------
// Contatori

export type CountInput = {
  final: 'allow' | 'deny'
  would: 'allow' | 'deny' | 'ask'
  ask: AskOutcome | null
  rewritten: boolean
  logged: boolean
  failClosed: boolean
  mode: Mode
}

export function bumpCounters(counters: Counters, input: CountInput): Counters {
  const next: Counters = { ...counters, total: counters.total + 1 }
  if (input.final === 'allow') next.allowed += 1
  else next.denied += 1
  if (input.ask !== null) {
    next.asked += 1
    if (input.final === 'allow') next.askAllowed += 1
    else next.askDenied += 1
  }
  if (input.rewritten) next.rewritten += 1
  if (input.logged) next.logged += 1
  if (input.failClosed) next.failClosed += 1
  if (input.mode === 'audit') {
    if (input.would === 'deny') next.wouldDeny += 1
    else if (input.would === 'ask') next.wouldAsk += 1
  }
  return next
}
