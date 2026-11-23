// Snapshot JSON della sessione, per `/flightdeck export`.
//
// Il formato è versionato (`schema`) perché lo leggeranno altri strumenti. Il
// contenuto è quello che il buffer ha già ridotto secondo `detail`: lo
// snapshot non può rivelare più di quanto la timeline abbia registrato.

import { isoOf, windowLabel } from './format'
import type { FlightLive, FlightRing, FlightView } from './model'
import type { Aggregate } from './stats'

export const SNAPSHOT_SCHEMA = 'flightdeck/1'

/** Oltre questa dimensione un file esistente non può essere un nostro snapshot (il tetto di serializeSnapshot è 1 MB). */
export const MAX_OWN_SNAPSHOT_BYTES = 8 * 1024 * 1024

/**
 * Riconosce un file scritto da flightdeck guardando l'inizio: così `export`
 * può rinnovare il proprio snapshot ma non sovrascrive mai un file altrui
 * (un `package.json` indicato per errore come percorso).
 */
export const isOwnSnapshot = (text: string): boolean => /^\s*\{\s*"schema"\s*:\s*"flightdeck\//.test(text.slice(0, 200))

export type SnapshotInput = {
  now: number
  startedAt: number
  surface: string
  view: FlightView
  ring: FlightRing
  live: readonly FlightLive[]
  stats: Aggregate
}

export function buildSnapshot(input: SnapshotInput) {
  const { ring, stats, view } = input
  return {
    schema: SNAPSHOT_SCHEMA,
    exportedAt: isoOf(input.now),
    startedAt: input.startedAt > 0 ? isoOf(input.startedAt) : null,
    uptimeMs: input.startedAt > 0 ? Math.max(0, input.now - input.startedAt) : 0,
    surface: input.surface,
    window: { minutes: view.windowMin, label: windowLabel(view.windowMin) },
    totals: ring.totals,
    dropped: ring.dropped,
    aggregate: {
      count: stats.count,
      errors: stats.errors,
      denied: stats.denied,
      errorRate: Number(stats.errorRate.toFixed(4)),
      p50Ms: stats.p50,
      p95Ms: stats.p95,
      maxMs: stats.max,
      perMinute: Number(stats.perMinute.toFixed(2)),
      perName: stats.perName,
    },
    live: input.live.map(one => ({ ...one, startedAt: isoOf(one.at), runningMs: Math.max(0, input.now - one.at) })),
    entries: ring.items.map(one => ({ ...one, startedAt: isoOf(one.at) })),
    truncated: 0,
  }
}

export type Snapshot = ReturnType<typeof buildSnapshot>

/**
 * Testo JSON con un tetto di dimensione. Se lo snapshot lo supera si tolgono le
 * voci più vecchie (metà alla volta) e `truncated` dice quante: un file
 * troncato in silenzio sembrerebbe una sessione breve.
 */
export function serializeSnapshot(snapshot: Snapshot, maxChars = 1_000_000): string {
  let entries = snapshot.entries
  let text = JSON.stringify({ ...snapshot, entries }, null, 2)
  while (text.length > maxChars && entries.length > 0) {
    entries = entries.slice(Math.ceil(entries.length / 2))
    text = JSON.stringify({ ...snapshot, entries, truncated: snapshot.entries.length - entries.length }, null, 2)
  }
  return `${text}\n`
}
