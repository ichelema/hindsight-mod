// Schema persistito e migrazioni. Nessuna lettura di `$.store` qui: il core riceve il JSON grezzo
// e restituisce un documento valido (o dice perché non può toccarlo).
//
// Storia dello schema:
//   1  primo rilascio: { schema: 1, items: { [chiave]: { value, expires } } }, `expires` in SECONDI.
//   2  attuale: array di voci con versione, costo e scadenza in ms; configurazione e contatori per namespace.
// Un documento con schema più nuovo (scritto da un provider più recente dopo un downgrade) non si
// riscrive mai: il provider lo segnala come `unsupported-schema` invece di sovrascriverlo.
import type { VaultLimits } from '../../types'
import { ENTRY_OVERHEAD, SCHEMA_VERSION } from './constants'
import { clampConfig, defaultConfig } from './limits'
import { assertKey, utf8Length } from './names'
import type { CountersDoc, EntryDoc, Loaded, NamespaceDoc } from './types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

const noCounters = (): CountersDoc => ({ sets: 0, deletes: 0, evictions: 0, expirations: 0 })

export function emptyDoc(name: string, now: number, limits: VaultLimits): NamespaceDoc {
  return {
    schema: SCHEMA_VERSION,
    name,
    rev: 0,
    seq: 0,
    createdAt: now,
    config: defaultConfig(limits),
    counters: noCounters(),
    entries: [],
  }
}

/** `rev` di un documento grezzo (0 se assente o di schema vecchio): serve al confronto prima della scrittura. */
export function revOf(raw: unknown): number {
  return isRecord(raw) && isCount(raw.rev) ? raw.rev : 0
}

/** Costo di una voce: quello che viene sommato nelle quote. */
export function entryCost(key: string, json: string): number {
  return utf8Length(key) + utf8Length(json) + ENTRY_OVERHEAD
}

function migrateV1(raw: Record<string, unknown>, name: string, now: number, limits: VaultLimits) {
  const doc = emptyDoc(name, now, limits)
  const items = isRecord(raw.items) ? raw.items : {}
  const latest = now + limits.maxTtlSeconds * 1000
  let dropped = 0

  for (const [key, item] of Object.entries(items)) {
    // Si porta dietro solo ciò che è ancora valido: la scadenza del v1 è in secondi.
    const expiresAt = isRecord(item) && typeof item.expires === 'number' ? item.expires * 1000 : NaN
    if (!isRecord(item) || !('value' in item) || !Number.isFinite(expiresAt) || expiresAt <= now) {
      dropped += 1
      continue
    }
    try {
      assertKey(key)
    } catch {
      dropped += 1
      continue
    }
    const json = JSON.stringify(item.value)
    if (typeof json !== 'string') {
      dropped += 1
      continue
    }
    doc.seq += 1
    doc.entries.push({
      k: key,
      v: JSON.parse(json),
      ver: doc.seq,
      at: now,
      exp: Math.min(expiresAt, latest),
      cost: entryCost(key, json),
    })
  }
  return { doc, dropped }
}

function sanitizeEntry(raw: unknown): EntryDoc | undefined {
  if (!isRecord(raw) || typeof raw.k !== 'string' || raw.k.length === 0 || !('v' in raw)) {
    return undefined
  }
  const { ver, at, exp, cost } = raw
  if (typeof ver !== 'number' || !Number.isInteger(ver) || ver < 1) return undefined
  if (typeof at !== 'number' || !Number.isFinite(at)) return undefined
  if (typeof exp !== 'number' || !Number.isFinite(exp)) return undefined
  if (!isCount(cost)) return undefined
  return { k: raw.k, v: raw.v, ver, at, exp, cost }
}

function readV2(raw: Record<string, unknown>, name: string, now: number, limits: VaultLimits) {
  const base = emptyDoc(name, now, limits)
  const rawConfig = isRecord(raw.config) ? raw.config : {}
  const stored = {
    maxEntries: isCount(rawConfig.maxEntries) ? rawConfig.maxEntries : base.config.maxEntries,
    maxBytes: isCount(rawConfig.maxBytes) ? rawConfig.maxBytes : base.config.maxBytes,
    maxValueBytes: isCount(rawConfig.maxValueBytes)
      ? rawConfig.maxValueBytes
      : base.config.maxValueBytes,
    defaultTtlSeconds: isCount(rawConfig.defaultTtlSeconds)
      ? rawConfig.defaultTtlSeconds
      : base.config.defaultTtlSeconds,
    onFull: rawConfig.onFull === 'evict' || rawConfig.onFull === 'reject' ? rawConfig.onFull : base.config.onFull,
  }
  const rawCounters = isRecord(raw.counters) ? raw.counters : {}
  const counters: CountersDoc = {
    sets: isCount(rawCounters.sets) ? rawCounters.sets : 0,
    deletes: isCount(rawCounters.deletes) ? rawCounters.deletes : 0,
    evictions: isCount(rawCounters.evictions) ? rawCounters.evictions : 0,
    expirations: isCount(rawCounters.expirations) ? rawCounters.expirations : 0,
  }

  const kept = new Map<string, EntryDoc>()
  let dropped = 0
  for (const candidate of Array.isArray(raw.entries) ? raw.entries : []) {
    const entry = sanitizeEntry(candidate)
    if (entry === undefined) dropped += 1
    else kept.set(entry.k, entry) // una chiave doppia: vale l'ultima scritta
  }
  const entries = [...kept.values()]
  const highest = entries.reduce((max, entry) => Math.max(max, entry.ver), 0)

  const doc: NamespaceDoc = {
    schema: SCHEMA_VERSION,
    name,
    rev: isCount(raw.rev) ? raw.rev : 0,
    seq: Math.max(isCount(raw.seq) ? raw.seq : 0, highest),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    // Se l'utente ha abbassato i tetti, la configurazione salvata si adegua senza far fallire nulla.
    config: clampConfig(stored, limits).config,
    counters,
    entries,
  }
  return { doc, dropped }
}

/**
 * Trasforma il JSON letto da `$.store` in un documento dello schema corrente.
 * Non scrive niente: la scrittura la decide chi ha chiamato, solo se la mutazione cambia davvero qualcosa.
 */
export function loadDoc(raw: unknown, name: string, now: number, limits: VaultLimits): Loaded {
  if (raw === undefined || raw === null) {
    return { status: 'new', doc: emptyDoc(name, now, limits), rawRev: 0 }
  }
  if (!isRecord(raw) || typeof raw.schema !== 'number') {
    return {
      status: 'recovered',
      reason: 'documento illeggibile, riparto da uno vuoto',
      doc: emptyDoc(name, now, limits),
      rawRev: revOf(raw),
    }
  }
  if (raw.schema > SCHEMA_VERSION) return { status: 'unsupported', schema: raw.schema }

  if (raw.schema === 1) {
    const { doc, dropped } = migrateV1(raw, name, now, limits)
    return { status: 'migrated', from: 1, dropped, doc, rawRev: 0 }
  }

  if (raw.schema === SCHEMA_VERSION) {
    const { doc, dropped } = readV2(raw, name, now, limits)
    if (dropped > 0) {
      return {
        status: 'recovered',
        reason: `scartate ${dropped} voci non valide`,
        doc,
        rawRev: doc.rev,
      }
    }
    return { status: 'ok', doc, rawRev: doc.rev }
  }

  return {
    status: 'recovered',
    reason: `schema ${raw.schema} sconosciuto, riparto da un documento vuoto`,
    doc: emptyDoc(name, now, limits),
    rawRev: revOf(raw),
  }
}
