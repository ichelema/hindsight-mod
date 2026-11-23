// Aggregati: percentili, tasso di errore, throughput, conteggi per strumento.
//
// `aggregate` è una funzione pura da (voci, finestra, "adesso") a numeri. Viene
// chiamata dentro un `derive(...)`: il motore la riesegue solo quando cambia la
// versione di una sorgente, quindi un pannello fermo non ricalcola nulla.

import type { FlightEntry } from './model'

export type ToolStat = {
  name: string
  count: number
  errors: number
  totalMs: number
  p50: number
  p95: number
}

export type Bucket = { total: number; errors: number }

export type Aggregate = {
  /** Voci considerate (dopo filtro e finestra). */
  count: number
  errors: number
  denied: number
  /** errori / voci considerate, tra 0 e 1. Le voci negate non contano come errori. */
  errorRate: number
  p50: number
  p95: number
  max: number
  /** Chiamate al minuto, sulla parte di finestra realmente coperta dai dati. */
  perMinute: number
  perName: ToolStat[]
  buckets: Bucket[]
  bucketMs: number
}

export type AggregateOptions = {
  now: number
  /** Ampiezza della finestra in ms; 0 = dalla voce più vecchia ad adesso. */
  windowMs: number
  /** Quanti intervalli per il grafico. */
  buckets: number
  /** Quanti strumenti elencare (i più usati). */
  topN: number
}

/**
 * Percentile "nearest-rank" su una lista GIÀ ordinata in modo crescente.
 * Con n = 0 vale 0; con q fuori da [0, 1] si satura. Niente interpolazione: i
 * valori restituiti sono sempre durate realmente osservate.
 */
export function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0
  const clamped = Math.min(1, Math.max(0, q))
  const rank = Math.max(1, Math.ceil(clamped * sorted.length))
  return sorted[rank - 1] ?? 0
}

/** Tratto minimo su cui ha senso esprimere un tasso al minuto. */
export const MIN_RATE_SPAN_MS = 10_000

const byNumber = (a: number, b: number) => a - b

/** Durate misurabili (> 0) in ordine crescente. Una durata 0 significa "non misurata". */
function durations(entries: readonly FlightEntry[]): number[] {
  return entries.filter(one => one.ms > 0).map(one => one.ms).sort(byNumber)
}

/** Voci la cui partenza cade dentro la finestra che termina ad `now`. */
export function inWindow(entries: readonly FlightEntry[], now: number, windowMs: number): FlightEntry[] {
  if (windowMs <= 0) return entries.slice()
  const from = now - windowMs
  return entries.filter(one => one.at >= from && one.at <= now + 1000)
}

/** Dimensione effettiva della finestra: con 0 ("tutto") copre il buffer, minimo un secondo. */
export function effectiveWindowMs(entries: readonly FlightEntry[], now: number, windowMs: number): number {
  if (windowMs > 0) return windowMs
  return entries.length === 0 ? 1000 : Math.max(1000, now - oldestAt(entries))
}

/**
 * La voce più vecchia per INIZIO, non per posizione: il buffer è in ordine di
 * conclusione, e una chiamata lunga parte prima di altre che finiscono prima.
 */
function oldestAt(entries: readonly FlightEntry[]): number {
  return entries.reduce((min, one) => Math.min(min, one.at), Number.POSITIVE_INFINITY)
}

export function aggregate(entries: readonly FlightEntry[], options: AggregateOptions): Aggregate {
  const windowMs = effectiveWindowMs(entries, options.now, options.windowMs)
  const inside = inWindow(entries, options.now, options.windowMs)
  const nBuckets = Math.max(1, Math.floor(options.buckets))
  const bucketMs = Math.max(1, Math.ceil(windowMs / nBuckets))

  const buckets: Bucket[] = Array.from({ length: nBuckets }, () => ({ total: 0, errors: 0 }))
  const names = new Map<string, FlightEntry[]>()
  let errors = 0
  let denied = 0

  for (const one of inside) {
    if (one.outcome === 'error') errors += 1
    if (one.outcome === 'denied') denied += 1
    // Intervallo 0 = il più vecchio. Una voce nel futuro (orologio che torna
    // indietro) o prima della finestra viene saturata ai bordi, non scartata.
    const slot = Math.min(nBuckets - 1, Math.max(0, Math.floor((one.at - (options.now - windowMs)) / bucketMs)))
    const bucket = buckets[slot]
    if (bucket !== undefined) {
      bucket.total += 1
      if (one.outcome === 'error') bucket.errors += 1
    }
    const list = names.get(one.name)
    if (list === undefined) names.set(one.name, [one])
    else list.push(one)
  }

  const all = durations(inside)
  const perName: ToolStat[] = [...names.entries()]
    .map(([name, list]) => {
      const sorted = durations(list)
      return {
        name,
        count: list.length,
        errors: list.filter(one => one.outcome === 'error').length,
        totalMs: sorted.reduce((sum, ms) => sum + ms, 0),
        p50: percentile(sorted, 0.5),
        p95: percentile(sorted, 0.95),
      }
    })
    // Ordine totale e deterministico: più usati prima, a parità il nome.
    .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, Math.max(0, options.topN))

  // Il tasso al minuto si calcola sul tratto coperto dai dati: dopo 20 secondi di
  // sessione 10 chiamate sono 30/min, non 10/5min. Sotto i 10 secondi di dati il
  // tasso è rumore (3 chiamate in un secondo "sono" 180/min): si fissa un minimo.
  const span = inside.length === 0 ? windowMs : Math.min(windowMs, Math.max(MIN_RATE_SPAN_MS, options.now - oldestAt(inside)))

  return {
    count: inside.length,
    errors,
    denied,
    errorRate: inside.length === 0 ? 0 : errors / inside.length,
    p50: percentile(all, 0.5),
    p95: percentile(all, 0.95),
    max: all.at(-1) ?? 0,
    perMinute: inside.length === 0 ? 0 : (inside.length * 60_000) / span,
    perName,
    buckets,
    bucketMs,
  }
}
