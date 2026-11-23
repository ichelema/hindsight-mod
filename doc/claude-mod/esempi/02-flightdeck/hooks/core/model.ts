// Modello condiviso del nucleo puro.
//
// Il nucleo (hooks/core/*) non vede mai `$`: sono funzioni da dati a dati. Così
// si testano senza motore (tests/core.test.ts) e il validatore statico non ha
// nulla da obiettare, perché `$` si può passare solo a funzioni di primo
// livello dello STESSO file (quello dell'adattatore, register.tsx).
//
// I tipi di dominio vivono in types/index.d.ts (il contratto dello stato); qui
// si re-importano come `import type`, cancellato in compilazione.

import type {
  FlightEntry,
  FlightKind,
  FlightLive,
  FlightMeta,
  FlightOutcome,
  FlightRing,
  FlightTotals,
  FlightView,
} from '../../types'

export type { FlightEntry, FlightKind, FlightLive, FlightMeta, FlightOutcome, FlightRing, FlightTotals, FlightView }

/** Una voce prima che il buffer le dia un id. */
export type Draft = Omit<FlightEntry, 'id'>

/** Finestre selezionabili, in minuti; 0 = tutto il buffer. L'ordine è quello del ciclo. */
export const WINDOWS_MIN: readonly number[] = [1, 5, 15, 60, 0]

export const KINDS: readonly FlightKind[] = ['tool', 'turn', 'agent', 'step']
export const OUTCOMES: readonly FlightOutcome[] = ['ok', 'error', 'denied', 'aborted']

/** Un valore iniziale per ogni atomo: la lettura non è mai `undefined`. */
export const EMPTY_TOTALS: FlightTotals = { tools: 0, toolErrors: 0, toolDenied: 0, turns: 0, agents: 0, steps: 0 }
export const EMPTY_RING: FlightRing = { seq: 0, dropped: 0, totals: EMPTY_TOTALS, items: [] }
export const EMPTY_LIVE: FlightLive[] = []
export const DEFAULT_VIEW: FlightView = {
  kind: 'all',
  outcome: 'all',
  text: '',
  windowMin: 5,
  selectedId: null,
  freezeId: null,
}
export const DEFAULT_META: FlightMeta = { now: 0, startedAt: 0, beats: 0, armedClearAt: 0 }

/** Limiti dichiarati una volta sola, usati da più parti. */
export const LIMITS = {
  /** Lunghezza massima del dettaglio di una voce. */
  note: 80,
  /** Lunghezza massima del nome mostrato in tabella. */
  name: 24,
  /** Una chiamata "in corso" oltre questa età è considerata orfana (reload a metà chiamata). */
  liveMaxAgeMs: 10 * 60 * 1000,
  /** Massimo di righe in corso conservate. */
  liveMax: 32,
  /** Massimo di righe di tabella disegnate, qualunque sia l'altezza del pannello. */
  tableRows: 200,
  /** Finestra in cui la seconda pressione di "svuota" conferma. */
  clearConfirmMs: 5000,
  /** Budget di caratteri per il disegno: il motore taglia a 100.000, restiamo ben sotto. */
  treeChars: 60_000,
} as const
