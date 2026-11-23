// Utilita' di testo pure: nessun `$`, nessun I/O. Tutto cio' che e' qui dentro si
// testa con input sintetici e non puo' dipendere da Claude Code.

/** Caratteri di controllo C0/C1 (compresi NUL ed ESC), tab e newline inclusi. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/
/** Caratteri invisibili che falsano cio' che si legge: zero-width, bidi, BOM. */
const INVISIBLE = /[​-‏‪-‮⁠-⁤⁦-⁩﻿]/

/** Vero se la stringa contiene controlli o invisibili: mai ammessi in percorsi e nomi. */
export function hasHiddenChars(s: string): boolean {
  return CONTROL.test(s) || INVISIBLE.test(s)
}

/**
 * Rende una stringa sicura da mostrare nel transcript: i controlli (ESC compreso,
 * che potrebbe pilotare il terminale) e gli invisibili diventano U+FFFD, tranne
 * newline e tab se richiesto.
 */
export function sanitizeForDisplay(s: string, keepLayout = false): string {
  let out = ''
  for (const ch of s) {
    if (keepLayout && (ch === '\n' || ch === '\t')) out += ch
    else out += CONTROL.test(ch) || INVISIBLE.test(ch) ? '�' : ch
  }
  return out
}

export type Clamped = { text: string; isTruncated: boolean; originalChars: number }

/**
 * Taglia a `maxChars` senza spezzare una coppia surrogata e, se possibile, a fine
 * riga (entro gli ultimi 200 caratteri), poi accoda `marker`. Il marker NON conta
 * nel tetto: il risultato puo' superarlo di poco, ma e' sempre limitato.
 */
export function clampText(text: string, maxChars: number, marker: string): Clamped {
  const originalChars = text.length
  if (originalChars <= maxChars) return { text, isTruncated: false, originalChars }
  let end = Math.max(0, maxChars)
  const code = text.charCodeAt(end - 1)
  if (end > 0 && code >= 0xd800 && code <= 0xdbff) end -= 1 // non lasciare un surrogato alto orfano
  const lineEnd = text.lastIndexOf('\n', end)
  if (lineEnd > 0 && end - lineEnd <= 200) end = lineEnd
  return { text: text.slice(0, end) + marker, isTruncated: true, originalChars }
}

/** Righe `from..to` (1-based, estremi inclusi) di un testo; `to` oltre la fine si ferma all'ultima. */
export function sliceLines(text: string, from: number, to: number): { text: string; first: number; last: number; total: number } {
  const lines = text.split('\n')
  const total = lines.length
  const first = Math.min(Math.max(1, from), total)
  const last = Math.min(Math.max(first, to), total)
  return { text: lines.slice(first - 1, last).join('\n'), first, last, total }
}

/** Fine riga normalizzata: i file Windows (CRLF) e quelli con BOM si leggono come gli altri. */
export function normalizeNewlines(s: string): string {
  return s.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
}

/** FNV-1a a 32 bit in esadecimale: impronta corta e deterministica per chiavi di cache. */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** Una cifra arrotondata e leggibile: 1234 -> "1,2 KB". */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '?'
  if (n < 1024) return `${Math.round(n)} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace('.', ',')} KB`
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

/** Prima riga non vuota, accorciata: descrizione di ripiego per una macro senza intestazione. */
export function firstLine(s: string, max = 80): string {
  const line = s.split('\n').find(l => l.trim() !== '') ?? ''
  const t = sanitizeForDisplay(line.trim())
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}
