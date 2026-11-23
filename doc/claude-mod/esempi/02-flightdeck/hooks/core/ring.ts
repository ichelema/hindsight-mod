// Buffer ad anello e righe "in corso": trasformazioni pure dello stato.
//
// Ogni funzione prende il valore letto e ne restituisce uno nuovo: sono pensate
// per essere passate a `update($, atom, fn)`, che le può rieseguire più volte
// (ifVersion + nuovo tentativo). Per questo NON hanno effetti collaterali e
// l'id della voce si calcola dentro la funzione, dal valore che si sta
// sostituendo, mai fuori: due eventi concorrenti non possono avere lo stesso id.

import {
  EMPTY_TOTALS,
  LIMITS,
  type Draft,
  type FlightEntry,
  type FlightLive,
  type FlightRing,
  type FlightTotals,
} from './model'

/** Aggiorna i contatori complessivi con una voce appena conclusa. */
export function bumpTotals(totals: FlightTotals, entry: Draft): FlightTotals {
  switch (entry.kind) {
    case 'tool':
      return {
        ...totals,
        tools: totals.tools + 1,
        toolErrors: totals.toolErrors + (entry.outcome === 'error' ? 1 : 0),
        toolDenied: totals.toolDenied + (entry.outcome === 'denied' ? 1 : 0),
      }
    case 'turn':
      return { ...totals, turns: totals.turns + 1 }
    case 'agent':
      return { ...totals, agents: totals.agents + 1 }
    case 'step':
      return { ...totals, steps: totals.steps + 1 }
  }
}

/**
 * Inserisce una voce in coda. Se supera `capacity` escono le più vecchie e il
 * conteggio `dropped` cresce: si sa sempre quanta storia è andata persa.
 */
export function appendEntry(ring: FlightRing, draft: Draft, capacity: number): FlightRing {
  const cap = Math.max(1, Math.floor(capacity))
  const id = ring.seq + 1
  const entry: FlightEntry = { id, ...draft }
  const merged = [...ring.items, entry]
  const overflow = Math.max(0, merged.length - cap)
  return {
    seq: id,
    dropped: ring.dropped + overflow,
    totals: bumpTotals(ring.totals ?? EMPTY_TOTALS, draft),
    items: overflow > 0 ? merged.slice(overflow) : merged,
  }
}

/** Svuota la storia ma tiene `seq`: un id vecchio non può tornare a indicare una voce nuova. */
export function clearRing(ring: FlightRing): FlightRing {
  return { seq: ring.seq, dropped: 0, totals: EMPTY_TOTALS, items: [] }
}

/** Aggiunge una riga in corso; una chiave già presente viene sostituita (ripetizione dell'evento). */
export function startLive(live: FlightLive[], row: FlightLive): FlightLive[] {
  const others = live.filter(one => one.key !== row.key)
  return [...others, row].slice(-LIMITS.liveMax)
}

/** Toglie la riga. Restituisce lo STESSO array se non c'era: chi scrive può saltare il write. */
export function endLive(live: FlightLive[], key: string): FlightLive[] {
  return live.some(one => one.key === key) ? live.filter(one => one.key !== key) : live
}

/**
 * Elimina le righe orfane: un reload del plugin a metà chiamata cancella
 * l'`await next(e)` che le avrebbe chiuse, e nessuno le chiuderebbe più.
 * Restituisce lo stesso array quando non c'è nulla da togliere.
 */
export function pruneLive(live: FlightLive[], now: number): FlightLive[] {
  const fresh = live.filter(one => now - one.at <= LIMITS.liveMaxAgeMs)
  return fresh.length === live.length ? live : fresh
}

/** Ultimo id presente (0 se il buffer è vuoto): serve a "fermare" l'elenco in pausa. */
export function lastId(ring: FlightRing): number {
  return ring.items.at(-1)?.id ?? 0
}
