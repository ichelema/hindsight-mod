// Transizioni pure di un documento di namespace. Ogni funzione riceve il documento e l'istante
// `now` e restituisce un documento NUOVO (mai mutato) più l'esito: nessuna lettura di store,
// nessun orologio, nessun `$`. È la parte che i test esercitano con scadenze e quote esatte.
import type {
  VaultDeleteResult,
  VaultGetResult,
  VaultKeysResult,
  VaultLimits,
  VaultNamespaceHealth,
  VaultNamespaceStats,
  VaultSetResult,
} from '../../types'
import type { EntryDoc, NamespaceDoc, SessionCounters } from './types'

/** Una voce è viva finché `now` è PRIMA della scadenza: all'istante `exp` è già scaduta. */
export function isLive(entry: EntryDoc, now: number): boolean {
  return entry.exp > now
}

const sumCost = (entries: readonly EntryDoc[]): number =>
  entries.reduce((total, entry) => total + entry.cost, 0)

/** Toglie le voci scadute e le conta tra le `expirations`. */
export function sweep(doc: NamespaceDoc, now: number): { doc: NamespaceDoc; removed: number } {
  const live = doc.entries.filter(entry => isLive(entry, now))
  const removed = doc.entries.length - live.length
  if (removed === 0) return { doc, removed }
  const counters = { ...doc.counters, expirations: doc.counters.expirations + removed }
  return { doc: { ...doc, entries: live, counters }, removed }
}

export function usage(doc: NamespaceDoc, now: number): { entries: number; bytes: number } {
  const live = doc.entries.filter(entry => isLive(entry, now))
  return { entries: live.length, bytes: sumCost(live) }
}

export function lookup(doc: NamespaceDoc, key: string, now: number): EntryDoc | undefined {
  return doc.entries.find(entry => entry.k === key && isLive(entry, now))
}

/** Lettura: una voce scaduta è assente e ha versione 0, così `ifVersion: 0` la ricrea senza ambiguità. */
export function read(doc: NamespaceDoc, key: string, now: number): VaultGetResult {
  const entry = lookup(doc, key, now)
  if (entry === undefined) return { isFound: false, version: 0 }
  return { isFound: true, value: entry.v, version: entry.ver, expiresAt: entry.exp }
}

export type WritePlan = {
  key: string
  /** Valore già normalizzato (`JSON.parse(JSON.stringify(...))`). */
  value: unknown
  valueBytes: number
  cost: number
  ttlSeconds?: number
  ifVersion?: number
}

export type Outcome<R> = {
  doc: NamespaceDoc
  result: R
  /** Vero se il documento va riscritto nello store. */
  persist: boolean
}

function refused(
  doc: NamespaceDoc,
  swept: number,
  reason: Extract<VaultSetResult, { isSet: false }>['reason'],
  version: number,
  message: string,
): Outcome<VaultSetResult> {
  // Anche un rifiuto riscrive il documento se nel frattempo ha liberato voci scadute.
  return { doc, result: { isSet: false, reason, version, message }, persist: swept > 0 }
}

/**
 * Scrittura con compare-and-swap, quote ed espulsione.
 * Ordine dei controlli: conflitto di versione, dimensione del valore, quota.
 */
export function write(
  input: NamespaceDoc,
  plan: WritePlan,
  now: number,
  limits: VaultLimits,
): Outcome<VaultSetResult> {
  const { doc, removed: swept } = sweep(input, now)
  const { config } = doc
  const current = lookup(doc, plan.key, now)
  const currentVersion = current?.ver ?? 0

  if (plan.ifVersion !== undefined && plan.ifVersion !== currentVersion) {
    return refused(
      doc,
      swept,
      'conflict',
      currentVersion,
      `versione attesa ${plan.ifVersion}, versione viva ${currentVersion}`,
    )
  }
  if (plan.valueBytes > config.maxValueBytes || plan.cost > config.maxBytes) {
    return refused(
      doc,
      swept,
      'too-large',
      currentVersion,
      `valore da ${plan.valueBytes} byte (costo ${plan.cost}) oltre i limiti del namespace`,
    )
  }

  // La voce sostituita libera il proprio posto prima del controllo di quota.
  const others = doc.entries.filter(entry => entry.k !== plan.key)
  const fits = (count: number, bytes: number): boolean =>
    count + 1 <= config.maxEntries && bytes + plan.cost <= config.maxBytes

  let first = 0
  let bytes = sumCost(others)
  if (!fits(others.length, bytes)) {
    if (config.onFull === 'reject') {
      return refused(doc, swept, 'quota', currentVersion, 'namespace pieno (entries o bytes)')
    }
    // `entries` è in ordine di scrittura: le prime sono le più vecchie.
    while (first < others.length && !fits(others.length - first, bytes)) {
      bytes -= others[first]?.cost ?? 0
      first += 1
    }
  }

  const ttl = Math.min(plan.ttlSeconds ?? config.defaultTtlSeconds, limits.maxTtlSeconds)
  const version = doc.seq + 1
  const entry: EntryDoc = {
    k: plan.key,
    v: plan.value,
    ver: version,
    at: now,
    exp: now + ttl * 1000,
    cost: plan.cost,
  }
  const next: NamespaceDoc = {
    ...doc,
    seq: version,
    entries: [...others.slice(first), entry],
    counters: {
      ...doc.counters,
      sets: doc.counters.sets + 1,
      evictions: doc.counters.evictions + first,
    },
  }
  return {
    doc: next,
    result: { isSet: true, version, expiresAt: entry.exp, evicted: first },
    persist: true,
  }
}

export type DeleteTarget =
  | { key: string; ifVersion?: number }
  | { prefix: string }

export function erase(
  input: NamespaceDoc,
  target: DeleteTarget,
  now: number,
): Outcome<VaultDeleteResult> {
  const { doc, removed: swept } = sweep(input, now)

  if ('prefix' in target) {
    const entries = doc.entries.filter(entry => !entry.k.startsWith(target.prefix))
    const removed = doc.entries.length - entries.length
    if (removed === 0) return { doc, result: { removed: 0 }, persist: swept > 0 }
    const counters = { ...doc.counters, deletes: doc.counters.deletes + removed }
    return { doc: { ...doc, entries, counters }, result: { removed }, persist: true }
  }

  const current = lookup(doc, target.key, now)
  const currentVersion = current?.ver ?? 0
  if (target.ifVersion !== undefined && target.ifVersion !== currentVersion) {
    return {
      doc,
      result: { removed: 0, reason: 'conflict', version: currentVersion },
      persist: swept > 0,
    }
  }
  if (current === undefined) return { doc, result: { removed: 0 }, persist: swept > 0 }

  const counters = { ...doc.counters, deletes: doc.counters.deletes + 1 }
  const entries = doc.entries.filter(entry => entry !== current)
  return { doc: { ...doc, entries, counters }, result: { removed: 1 }, persist: true }
}

/** Chiavi vive in ordine alfabetico (UTF-16), filtrate per prefisso e troncate a `limit`. */
export function listKeys(
  doc: NamespaceDoc,
  prefix: string,
  limit: number,
  now: number,
): VaultKeysResult {
  const keys = doc.entries
    .filter(entry => isLive(entry, now) && entry.k.startsWith(prefix))
    .map(entry => entry.k)
    .sort()
  return { keys: keys.slice(0, limit), isTruncated: keys.length > limit }
}

export type PurgeOutcome = {
  doc: NamespaceDoc
  removedEntries: number
  freedBytes: number
  /** Vero se il documento intero va tolto dallo store (`all`). */
  drop: boolean
}

export function purgeDoc(doc: NamespaceDoc, scope: 'expired' | 'all', now: number): PurgeOutcome {
  if (scope === 'all') {
    return { doc, removedEntries: doc.entries.length, freedBytes: sumCost(doc.entries), drop: true }
  }
  const expired = doc.entries.filter(entry => !isLive(entry, now))
  if (expired.length === 0) return { doc, removedEntries: 0, freedBytes: 0, drop: false }
  const swept = sweep(doc, now).doc
  return { doc: swept, removedEntries: expired.length, freedBytes: sumCost(expired), drop: false }
}

export function summarize(
  doc: NamespaceDoc,
  now: number,
  health: VaultNamespaceHealth,
  session: SessionCounters,
): VaultNamespaceStats {
  const live = doc.entries.filter(entry => isLive(entry, now))
  const nextExpiryAt = live.length === 0 ? null : Math.min(...live.map(entry => entry.exp))
  return {
    name: doc.name,
    health,
    entries: live.length,
    expired: doc.entries.length - live.length,
    bytes: sumCost(live),
    nextExpiryAt,
    config: doc.config,
    counters: { ...doc.counters },
    session: { ...session },
  }
}
