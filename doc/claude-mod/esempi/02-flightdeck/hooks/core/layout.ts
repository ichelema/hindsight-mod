// Quante righe e colonne dare a ogni parte del pannello.
//
// Il motore passa al Pane `bodyColumns` (larghezza utile) e `scroll.bodyRows`
// (altezza utile). Un albero più largo di `bodyColumns` viene ritagliato; uno
// più alto scorre. Si preferisce adattarlo: sotto una certa soglia il pannello
// diventa "compatto" (una riga di sparkline in testo, niente classifica).

import { LIMITS } from './model'

export type Layout = {
  /** Larghezza utile, limitata in modo da avere sempre una tabella leggibile. */
  width: number
  compact: boolean
  /** Righe del grafico a barre (0 = solo sparkline di testo). */
  chartRows: number
  /** Colonne per ogni barra del grafico. */
  barWidth: number
  /** Strumenti elencati nella classifica (0 = nessuno). */
  toolLines: number
  /** Righe della tabella. */
  tableRows: number
  /** Colonne di nome, di dettaglio. */
  nameCols: number
  noteCols: number
}

export type LayoutInput = {
  columns: number
  rows: number
  hasSelection: boolean
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.floor(n)))

export function layoutFor(input: LayoutInput): Layout {
  const width = clamp(Number.isFinite(input.columns) ? input.columns : 80, 20, 200)
  const height = clamp(Number.isFinite(input.rows) ? input.rows : 16, 1, 200)
  const compact = height < 14 || width < 56

  const chartRows = compact ? 0 : height >= 26 ? 4 : 3
  const toolLines = compact ? 0 : height >= 22 ? 5 : 3
  // Righe fisse: intestazione 2, grafico (o sparkline) 1+, filtri 2, barra comandi 1, titoli di sezione 2.
  const chrome = 2 + Math.max(1, chartRows) + toolLines + 2 + 1 + 2 + (input.hasSelection ? 6 : 0)
  // Il motore taglia un disegno oltre 100.000 caratteri: la tabella è la parte che
  // cresce, quindi è lei che rispetta il budget (ogni riga costa al massimo ~2x la larghezza).
  const byBudget = Math.max(3, Math.floor(LIMITS.treeChars / (width * 2)))
  const tableRows = clamp(height - chrome, 3, Math.min(LIMITS.tableRows, byBudget))

  const barWidth = width >= 24 * 2 + 6 ? 2 : 1
  // Colonne fisse della riga: età 7, esito 2, durata 7, spaziatura 4.
  const nameCols = clamp(Math.floor((width - 20) * 0.35), 8, LIMITS.name)
  const noteCols = clamp(width - 20 - nameCols, 0, LIMITS.note)

  return { width, compact, chartRows, barWidth, toolLines, tableRows, nameCols, noteCols }
}
