// Calcoli derivati dallo stato: sono il corpo dei `derive(...)` dell'adattatore.
//
// Stanno qui, e non dentro la chiamata a derive, per due ragioni: si testano
// senza motore, e l'esportazione dello snapshot usa gli STESSI numeri che il
// pannello mostra (una sola definizione di "p95").

import { matchesView, windowMsOf } from './filter'
import type { FlightEntry, FlightMeta, FlightRing, FlightView } from './model'
import { aggregate, type Aggregate } from './stats'

/** Intervalli del grafico del throughput. */
export const BUCKETS = 24
/** Strumenti elencati nella classifica. */
export const TOP_TOOLS = 6

/**
 * "Adesso" per i calcoli. Il disegno non può chiamare il clock (sarebbe un
 * effetto), quindi usa l'ultimo valore scritto dal timer; se una voce è più
 * recente di quel valore (il timer è fermo, il pannello è chiuso) vale la voce.
 */
export function effectiveNow(metaNow: number, items: readonly FlightEntry[]): number {
  let now = metaNow
  for (const one of items) now = Math.max(now, one.at + one.ms)
  return now
}

/**
 * Le voci su cui calcolare i KPI del pannello. Con il filtro "tutti i tipi" si
 * misurano le chiamate agli strumenti: mescolare durate di turni (minuti) e di
 * strumenti (millisecondi) darebbe un p95 senza significato. Il filtro per
 * esito non vale per i KPI: filtrando "error" il tasso d'errore sarebbe 100%.
 */
export function statsEntries(items: readonly FlightEntry[], view: FlightView): FlightEntry[] {
  const kind = view.kind === 'all' ? 'tool' : view.kind
  return items.filter(one => one.kind === kind && matchesView(one, { ...view, kind: 'all', outcome: 'all' }))
}

export function paneStats(ring: FlightRing, view: FlightView, meta: FlightMeta): Aggregate {
  return aggregate(statsEntries(ring.items, view), {
    now: effectiveNow(meta.now, ring.items),
    windowMs: windowMsOf(view),
    buckets: BUCKETS,
    topN: TOP_TOOLS,
  })
}

/** La banda guarda sempre agli strumenti e ignora i filtri del pannello (solo la finestra è condivisa). */
export function bandStats(ring: FlightRing, view: FlightView, meta: FlightMeta): Aggregate {
  return aggregate(
    ring.items.filter(one => one.kind === 'tool'),
    { now: effectiveNow(meta.now, ring.items), windowMs: windowMsOf(view), buckets: BUCKETS, topN: 3 },
  )
}
