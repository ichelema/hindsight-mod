// Contratto tra l'adattatore (register.tsx) e le viste.
//
// Le viste sono funzioni pure: ricevono i costruttori degli elementi che
// `$.ui.resolve(e)` ha dato all'adattatore e un modello di dati già calcolato.
// Non ricevono mai `$`: le azioni (premere un bottone, scegliere un filtro) sono
// funzioni già legate a `$` dall'adattatore. Così una vista si prova con
// costruttori finti e non può fare I/O per costruzione.

import type { Elements } from 'claude-code'
import type { Layout } from '../core/layout'
import type { FlightEntry, FlightLive, FlightTotals, FlightView } from '../core/model'
import type { Aggregate } from '../core/stats'

/** I costruttori che esistono su OGNI superficie. */
export type BaseKit = Pick<Elements['mobile'], 'Box' | 'Text' | 'Button'>
/** Superfici con campi di input: terminale, desktop, vscode (non mobile). */
export type RichKit = BaseKit & Pick<Elements['terminal'], 'Input' | 'Select'>

export type TerminalKit = Elements['terminal']
export type DesktopKit = Elements['desktop']
export type VscodeKit = Elements['vscode']
export type MobileKit = Elements['mobile']

/**
 * Ciò che la persona può fare. Ogni funzione è una chiusura creata
 * dall'adattatore: gira nel gestore di una pressione (mai durante il disegno),
 * quindi può scrivere stato e $.store.
 */
export type Actions = {
  setKind(value: string): void
  setOutcome(value: string): void
  setText(value: string): void
  cycleKind(): void
  cycleOutcome(): void
  cycleWindow(): void
  select(id: number | null): void
  toggleFreeze(): void
  exportSnapshot(): void
  clear(): void
  close(): void
}

export type PaneModel = {
  view: FlightView
  stats: Aggregate
  totals: FlightTotals
  dropped: number
  /** Righe della tabella, già filtrate e ridotte a `layout.tableRows`. */
  rows: FlightEntry[]
  /** Quante voci passano i filtri in tutto (può superare `rows.length`). */
  matching: number
  /** Quante voci ci sono nel buffer. */
  buffered: number
  selected: FlightEntry | undefined
  live: FlightLive[]
  now: number
  layout: Layout
  isFrozen: boolean
  /** True nei 5 secondi dopo la prima pressione di "svuota". */
  isClearArmed: boolean
  actions: Actions
}

export type BandModel = {
  stats: Aggregate
  totals: FlightTotals
  live: FlightLive[]
  isWorking: boolean
  width: number
  actions: { toggle(): void }
}
