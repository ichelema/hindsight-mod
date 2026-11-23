// Formattazione di numeri e testi per il disegno.
//
// Regole che il disegno impone al testo (reference: limiti degli alberi):
//  - niente ESC (0x1B) né BEL (0x07) in un Text: l'albero verrebbe rifiutato;
//    il testo viene da fuori (comandi di Bash, nomi di file), quindi si ripulisce;
//  - niente righe a capo dentro una cella di tabella;
//  - un budget di caratteri per l'intero albero (vedi LIMITS.treeChars).

/** Sostituisce ogni carattere di controllo con uno spazio e comprime gli spazi. */
export function cleanText(text: string): string {
  let out = ''
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    out += code < 0x20 || code === 0x7f ? ' ' : char
  }
  return out.replace(/\s+/g, ' ').trim()
}

/** Taglia a `max` colonne aggiungendo un'ellissi; `max` < 1 dà stringa vuota. */
export function clip(text: string, max: number): string {
  const chars = [...cleanText(text)]
  if (max < 1) return ''
  if (chars.length <= max) return chars.join('')
  return max === 1 ? '…' : `${chars.slice(0, max - 1).join('')}…`
}

export function padEnd(text: string, width: number): string {
  const len = [...text].length
  return len >= width ? text : text + ' '.repeat(width - len)
}

export function padStart(text: string, width: number): string {
  const len = [...text].length
  return len >= width ? text : ' '.repeat(width - len) + text
}

/** 0 -> "-", 850 -> "850ms", 1250 -> "1.3s", 61_000 -> "1m01s", 3_700_000 -> "1h01m". */
export function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '-'
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)}s`
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`
  const totalSeconds = Math.round(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  if (minutes < 60) return `${minutes}m${String(totalSeconds % 60).padStart(2, '0')}s`
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}m`
}

/** "12s fa", "3m fa": l'età di una voce rispetto ad `now`. */
export function formatAge(at: number, now: number): string {
  const delta = Math.max(0, now - at)
  if (delta < 1000) return 'ora'
  if (delta < 60_000) return `${Math.floor(delta / 1000)}s fa`
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m fa`
  return `${Math.floor(delta / 3_600_000)}h fa`
}

export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return '0%'
  const pct = ratio * 100
  return pct < 10 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`
}

export function formatRate(perMinute: number): string {
  if (!Number.isFinite(perMinute) || perMinute <= 0) return '0/min'
  return perMinute < 10 ? `${perMinute.toFixed(1)}/min` : `${Math.round(perMinute)}/min`
}

export function formatCount(n: number): string {
  if (n < 1000) return String(n)
  if (n < 10_000) return `${(n / 1000).toFixed(1)}k`
  return `${Math.round(n / 1000)}k`
}

/** Etichetta della finestra: 0 = tutto il buffer. */
export const windowLabel = (minutes: number): string => (minutes === 0 ? 'tutto' : minutes >= 60 ? `${minutes / 60}h` : `${minutes}m`)

/** ISO 8601 in UTC: indipendente dal fuso della macchina, quindi riproducibile nei test. */
export const isoOf = (epochMs: number): string => new Date(Number.isFinite(epochMs) ? epochMs : 0).toISOString()

/** AAAAMMGG-OOMMSS in UTC, per i nomi di file. */
export function stampOf(epochMs: number): string {
  const iso = isoOf(epochMs)
  return `${iso.slice(0, 10).replaceAll('-', '')}-${iso.slice(11, 19).replaceAll(':', '')}`
}
