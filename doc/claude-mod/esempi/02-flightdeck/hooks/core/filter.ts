// Filtri, finestra temporale e selezione: tutto puro.

import {
  DEFAULT_VIEW,
  KINDS,
  LIMITS,
  OUTCOMES,
  WINDOWS_MIN,
  type FlightEntry,
  type FlightKind,
  type FlightOutcome,
  type FlightView,
} from './model'

export const isKind = (value: unknown): value is FlightKind => KINDS.some(one => one === value)
export const isOutcome = (value: unknown): value is FlightOutcome => OUTCOMES.some(one => one === value)

/**
 * Ricostruisce un FlightView da un valore sconosciuto (quello letto da
 * $.store, che può venire da una versione precedente, da un file editato a
 * mano o da un altro processo). Campo per campo: un campo sbagliato torna al
 * predefinito, mai un'eccezione. Selezione e pausa non si ripristinano mai:
 * indicano id di una sessione che non esiste più.
 */
export function sanitizeView(raw: unknown): FlightView {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_VIEW
  const one = raw as Record<string, unknown>
  const windowMin = typeof one.windowMin === 'number' && WINDOWS_MIN.includes(one.windowMin) ? one.windowMin : DEFAULT_VIEW.windowMin
  return {
    kind: one.kind === 'all' || isKind(one.kind) ? one.kind : DEFAULT_VIEW.kind,
    outcome: one.outcome === 'all' || isOutcome(one.outcome) ? one.outcome : DEFAULT_VIEW.outcome,
    text: typeof one.text === 'string' ? one.text.slice(0, 40) : '',
    windowMin,
    selectedId: null,
    freezeId: null,
  }
}

/** La parte del FlightView che vale la pena ricordare tra una sessione e l'altra. */
export function preferencesOf(view: FlightView): Pick<FlightView, 'kind' | 'outcome' | 'text' | 'windowMin'> {
  return { kind: view.kind, outcome: view.outcome, text: view.text, windowMin: view.windowMin }
}

/** Ampiezza della finestra in ms; 0 = tutto il buffer. */
export const windowMsOf = (view: FlightView): number => view.windowMin * 60_000

/** Elemento successivo di una lista circolare; se `current` non c'è, il primo. */
export function cycle<T>(list: readonly T[], current: T): T {
  const at = list.indexOf(current)
  const next = list[(at + 1) % list.length]
  // Una lista vuota non può succedere (le costanti sono fisse), ma il tipo lo chiede.
  return next ?? current
}

export const nextWindow = (current: number): number => cycle(WINDOWS_MIN, current)

export function matchesView(entry: FlightEntry, view: FlightView): boolean {
  if (view.kind !== 'all' && entry.kind !== view.kind) return false
  if (view.outcome !== 'all' && entry.outcome !== view.outcome) return false
  const needle = view.text.trim().toLowerCase()
  if (needle === '') return true
  return entry.name.toLowerCase().includes(needle) || entry.note.toLowerCase().includes(needle)
}

/** Voci che passano i filtri, nell'ordine del buffer (la più vecchia per prima). */
export function filterEntries(items: readonly FlightEntry[], view: FlightView): FlightEntry[] {
  return items.filter(one => matchesView(one, view))
}

/** Voci che passano i filtri e, in pausa, non più recenti dell'id di pausa. */
export function visibleEntries(items: readonly FlightEntry[], view: FlightView): FlightEntry[] {
  const upTo = view.freezeId
  return filterEntries(items, view).filter(one => upTo === null || one.id <= upTo)
}

/**
 * Le righe della tabella: le ultime `maxRows` delle voci visibili. La tabella
 * cresce SOLO in coda: una riga già disegnata non cambia posto quando ne
 * arriva una nuova (in pausa non ne arrivano affatto), così chi sta
 * selezionando una riga non se la vede scappare.
 */
export function tableRows(items: readonly FlightEntry[], view: FlightView, maxRows: number): FlightEntry[] {
  const limit = Math.max(0, Math.min(Math.floor(maxRows), LIMITS.tableRows))
  return limit === 0 ? [] : visibleEntries(items, view).slice(-limit)
}

export const findEntry = (items: readonly FlightEntry[], id: number | null): FlightEntry | undefined =>
  id === null ? undefined : items.find(one => one.id === id)

/** Premere la riga già selezionata la deseleziona. */
export const toggleSelected = (current: number | null, id: number): number | null => (current === id ? null : id)
