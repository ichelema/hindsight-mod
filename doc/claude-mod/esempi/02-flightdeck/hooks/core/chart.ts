// Grafici del throughput come dati: testo (sparkline), celle per Raster
// (terminale) e markup per Svg (desktop). Nessuna di queste funzioni disegna:
// restituiscono stringhe che le viste mettono dentro un elemento.

import type { Bucket } from './stats'

/** Dal più basso al più alto: un ottavo di cella, due, ... la cella piena. Tutti BMP e larghi una colonna. */
export const BLOCKS = '▁▂▃▄▅▆▇█'

/** Il colore "terminale predefinito" nei canali di sfondo/primo piano di un Raster. */
export const DEFAULT_COLOR = 0x01000000
export const COLOR_OK = 0x3fb950
export const COLOR_ERROR = 0xf85149
export const COLOR_AXIS = 0x6e7681

/** Unisce intervalli adiacenti finché ne restano `n`: un grafico stretto non perde chiamate, le somma. */
export function resample(buckets: readonly Bucket[], n: number): Bucket[] {
  const target = Math.max(1, Math.floor(n))
  if (buckets.length <= target) return buckets.map(one => ({ ...one }))
  const out: Bucket[] = Array.from({ length: target }, () => ({ total: 0, errors: 0 }))
  buckets.forEach((one, index) => {
    const slot = out[Math.min(target - 1, Math.floor((index * target) / buckets.length))]
    if (slot !== undefined) {
      slot.total += one.total
      slot.errors += one.errors
    }
  })
  return out
}

export const peakOf = (buckets: readonly Bucket[]): number => buckets.reduce((max, one) => Math.max(max, one.total), 0)

/** Una riga di testo: `·` dove non c'è nulla, altrimenti uno degli otto blocchi. */
export function sparkline(buckets: readonly Bucket[]): string {
  const peak = peakOf(buckets)
  return buckets
    .map(one => {
      if (one.total <= 0 || peak <= 0) return '·'
      const level = Math.min(8, Math.max(1, Math.ceil((one.total / peak) * 8)))
      return BLOCKS[level - 1] ?? '▁'
    })
    .join('')
}

// --- Raster ---------------------------------------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Base64 standard con riempimento, senza btoa: la stessa funzione gira in qualunque runtime. */
export function toBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0
    const b = bytes[i + 1] ?? 0
    const c = bytes[i + 2] ?? 0
    const triple = (a << 16) | (b << 8) | c
    out += B64.charAt((triple >> 18) & 63) + B64.charAt((triple >> 12) & 63)
    out += i + 1 < bytes.length ? B64.charAt((triple >> 6) & 63) : '='
    out += i + 2 < bytes.length ? B64.charAt(triple & 63) : '='
  }
  return out
}

/** Una cella: carattere, primo piano, sfondo. */
export type Cell = readonly [codePoint: number, fg: number, bg: number]

/** Cella -> triple u32 little-endian, riga per riga, in base64: il formato di `Raster.cells`. */
export function packCells(cells: readonly Cell[]): string {
  const view = new DataView(new ArrayBuffer(cells.length * 12))
  cells.forEach(([codePoint, fg, bg], index) => {
    view.setUint32(index * 12, codePoint >>> 0, true)
    view.setUint32(index * 12 + 4, fg >>> 0, true)
    view.setUint32(index * 12 + 8, bg >>> 0, true)
  })
  return toBase64(new Uint8Array(view.buffer))
}

export type BarsRaster = { columns: number; rows: number; cells: string }

/**
 * Grafico a barre verticali. Ogni intervallo è una barra larga `barWidth`
 * colonne; l'altezza usa gli ottavi di cella, così `rows` righe danno 8*rows
 * livelli. Un intervallo con almeno un errore è rosso. Limiti del Raster:
 * 1..512 colonne e 1..256 righe, qui rispettati per costruzione.
 */
export function barsRaster(buckets: readonly Bucket[], rows: number, barWidth = 1): BarsRaster {
  const height = Math.min(256, Math.max(1, Math.floor(rows)))
  const width = Math.max(1, Math.floor(barWidth))
  const maxBars = Math.max(1, Math.floor(512 / width))
  const bars = buckets.length > maxBars ? resample(buckets, maxBars) : buckets
  const columns = Math.max(1, bars.length * width)
  const peak = peakOf(bars)
  const cells: Cell[] = []

  for (let row = 0; row < height; row += 1) {
    const rowBottom = (height - 1 - row) * 8
    for (const bar of bars) {
      const eighths = peak <= 0 ? 0 : Math.round((bar.total / peak) * height * 8)
      const fill = Math.min(8, Math.max(0, eighths - rowBottom))
      // Un intervallo non vuoto ha sempre almeno un ottavo, per non sparire.
      const shown = bar.total > 0 && row === height - 1 ? Math.max(1, fill) : fill
      const code = shown === 0 ? 0x20 : (BLOCKS.codePointAt(shown - 1) ?? 0x2581)
      const color = bar.errors > 0 ? COLOR_ERROR : COLOR_OK
      for (let k = 0; k < width; k += 1) cells.push([code, shown === 0 ? DEFAULT_COLOR : color, DEFAULT_COLOR])
    }
    if (bars.length === 0) cells.push([0x20, DEFAULT_COLOR, DEFAULT_COLOR])
  }
  return { columns, rows: height, cells: packCells(cells) }
}

// --- Svg ------------------------------------------------------------------

export type BarsSvg = { source: string; alt: string; width: number; height: number }

const fixed = (n: number): string => (Math.round(n * 10) / 10).toString()

/**
 * Grafico a barre come SVG autonomo: niente script, niente riferimenti esterni,
 * colori espliciti (il tema chiaro/scuro del desktop non è noto al plugin).
 * Il testo alternativo è obbligatorio per il motore e descrive il dato.
 */
export function barsSvg(buckets: readonly Bucket[], width: number, height: number, windowText: string): BarsSvg {
  const w = Math.max(40, Math.min(1200, Math.floor(width)))
  const h = Math.max(24, Math.min(400, Math.floor(height)))
  const n = Math.max(1, buckets.length)
  const slot = w / n
  const barW = Math.max(1, slot - 2)
  const peak = peakOf(buckets)
  const rects: string[] = [`<line x1="0" y1="${h - 0.5}" x2="${w}" y2="${h - 0.5}" stroke="#6e7681" stroke-opacity="0.5"/>`]

  buckets.forEach((one, index) => {
    const barH = peak <= 0 || one.total <= 0 ? 0 : Math.max(2, (one.total / peak) * (h - 2))
    if (barH === 0) return
    const color = one.errors > 0 ? '#f85149' : '#3fb950'
    rects.push(`<rect x="${fixed(index * slot + 1)}" y="${fixed(h - 1 - barH)}" width="${fixed(barW)}" height="${fixed(barH)}" rx="1" fill="${color}"/>`)
  })

  const total = buckets.reduce((sum, one) => sum + one.total, 0)
  const errors = buckets.reduce((sum, one) => sum + one.errors, 0)
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${rects.join('')}</svg>`,
    alt: `Chiamate per intervallo, ${windowText}: ${total} in tutto, ${errors} con errore, massimo ${peak} per intervallo.`,
    width: w,
    height: h,
  }
}
