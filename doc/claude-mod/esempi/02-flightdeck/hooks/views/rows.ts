// Testo delle righe e dei riepiloghi, calcolato fuori dai JSX.
//
// Tenere la parte "che stringa esce" separata da "che elemento la contiene"
// rende le viste di quattro superfici quasi identiche tra loro, e permette di
// provare il testo (allineamenti, troncamenti) con test puri.

import type { Layout } from '../core/layout'
import { clip, formatAge, formatCount, formatMs, formatPercent, formatRate, padEnd, padStart, windowLabel } from '../core/format'
import type { FlightEntry, FlightLive, FlightOutcome } from '../core/model'
import type { Aggregate } from '../core/stats'
import { T } from './text'

/** Colori come chiavi del tema: seguono il tema della persona (chiaro, scuro, daltonici). */
export function outcomeColor(outcome: FlightOutcome): 'success' | 'error' | 'warning' | 'inactive' {
  switch (outcome) {
    case 'ok':
      return 'success'
    case 'error':
      return 'error'
    case 'denied':
      return 'warning'
    case 'aborted':
      return 'inactive'
  }
}

/** Tre colonne esatte, leggibili anche senza colore. */
export function outcomeTag(outcome: FlightOutcome): string {
  switch (outcome) {
    case 'ok':
      return 'ok '
    case 'error':
      return 'err'
    case 'denied':
      return 'den'
    case 'aborted':
      return 'abt'
  }
}

export type RowText = { age: string; tag: string; name: string; ms: string; note: string }

export function rowText(entry: FlightEntry, now: number, layout: Layout): RowText {
  return {
    age: padStart(formatAge(entry.at, now), 7),
    tag: outcomeTag(entry.outcome),
    name: padEnd(clip(entry.name, layout.nameCols), layout.nameCols),
    ms: padStart(formatMs(entry.ms), 7),
    note: clip(entry.note, layout.noteCols),
  }
}

/** La riga intera come una sola stringa (mobile, vscode e il nome accessibile del bottone). */
export function rowLine(entry: FlightEntry, now: number, layout: Layout): string {
  const row = rowText(entry, now, layout)
  return `${row.age} ${row.tag} ${row.name} ${row.ms} ${row.note}`.trimEnd()
}

export type Segment = { text: string; color?: 'success' | 'error' | 'warning' | 'suggestion' | 'inactive'; bold?: boolean; dim?: boolean }

/** Riepilogo numerico: chiamate, errori, p50, p95, throughput, righe in corso. */
export function kpiSegments(stats: Aggregate, live: readonly FlightLive[]): Segment[] {
  const segments: Segment[] = [
    { text: `${formatCount(stats.count)} ${T.calls}`, bold: true },
    { text: `${stats.errors} ${T.errors} ${formatPercent(stats.errorRate)}`, color: stats.errors > 0 ? 'error' : 'success' },
    { text: `p50 ${formatMs(stats.p50)}` },
    { text: `p95 ${formatMs(stats.p95)}` },
    { text: formatRate(stats.perMinute), dim: true },
  ]
  if (stats.denied > 0) segments.push({ text: `${stats.denied} ${T.denied}`, color: 'warning' })
  if (live.length > 0) segments.push({ text: `${live.length} ${T.running}`, color: 'suggestion' })
  return segments
}

/**
 * Tiene i segmenti che entrano in `width` colonne, separati da `gap` spazi, e
 * scarta gli ultimi: il primo (il conteggio) c'è sempre. Una riga che sfora la
 * larghezza verrebbe ritagliata dal motore a metà parola.
 */
export function fitSegments(segments: readonly Segment[], width: number, gap = 2): Segment[] {
  const kept: Segment[] = []
  let used = 0
  for (const segment of segments) {
    const need = [...segment.text].length + (kept.length === 0 ? 0 : gap)
    if (kept.length > 0 && used + need > width) break
    kept.push(kept.length === 0 && need > width ? { ...segment, text: clip(segment.text, width) } : segment)
    used += need
  }
  return kept
}

/** Barra orizzontale di testo: `cells` caselle, piene in proporzione. */
export function textBar(ratio: number, cells: number): string {
  const total = Math.max(0, Math.floor(cells))
  const filled = Number.isFinite(ratio) ? Math.min(total, Math.max(0, Math.round(ratio * total))) : 0
  return '█'.repeat(filled) + '░'.repeat(total - filled)
}

export function scopeLabel(kindLabel: string, windowMin: number): string {
  return `${kindLabel} · ${windowLabel(windowMin)}`
}
