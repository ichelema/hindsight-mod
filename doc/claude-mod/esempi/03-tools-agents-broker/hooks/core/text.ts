// Utilita di testo pure: nessun `$`, nessuno stato. Tutto il testo che arriva dal
// modello e dato non fidato: si ripulisce e si taglia prima di toccarlo.

// Caratteri di controllo (tab, a capo e CR restano), controlli C1.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g
// Invisibili e controlli bidirezionali: servono a camuffare testo (spoofing di un
// dialogo, di un export o di un diff), mai a scrivere note.
const INVISIBLE = /[​-‏‪-‮⁠-⁤⁦-⁩﻿؜]/g
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

/** Normalizza il testo di una nota: NFC, niente controlli/invisibili, a capo LF, righe vuote compresse. */
export function sanitizeText(input: string): string {
  return input
    .normalize('NFC')
    .replace(LONE_SURROGATE, '�')
    .replace(CONTROL, '')
    .replace(INVISIBLE, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Taglia a `max` unita di codice senza spezzare una coppia surrogata; aggiunge un'ellissi se ha tagliato. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text
  let cut = Math.max(0, max - 1)
  const last = text.charCodeAt(cut - 1)
  if (last >= 0xd800 && last <= 0xdbff) cut -= 1
  return `${text.slice(0, cut)}…`
}

/** Una riga sola, spazi compressi, tagliata: per audit, dialoghi e tabelle. */
export function oneLine(text: string, max: number): string {
  return clip(sanitizeText(text).replace(/\s+/g, ' '), max)
}

/** FNV-1a a 32 bit: hash corto e deterministico (non crittografico) per id e impronte. */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Numero in base 36, riempito a sinistra: chiavi ordinabili lessicograficamente. */
export function base36(value: number, width = 0): string {
  return Math.max(0, Math.floor(value)).toString(36).padStart(width, '0')
}

/** Testo di un errore sconosciuto, corto e su una riga. */
export function errorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : 'unknown error'
  return oneLine(raw, 160)
}

/** Parole minuscole di un testo (lettere e cifre unicode), senza doppioni, per la ricerca. */
export function tokenize(text: string): string[] {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u)
  return [...new Set(words.filter(word => word.length >= 2))]
}

/** Data ISO breve (YYYY-MM-DD) in UTC di un timestamp in ms. */
export function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/** Ora UTC HH:MM di un timestamp in ms. */
export function isoTime(ms: number): string {
  return new Date(ms).toISOString().slice(11, 16)
}

/** Byte UTF-8 di un testo (nessun TextEncoder nell'ambiente dei moduli: lo si conta a mano). */
export function utf8Bytes(text: string): number {
  let bytes = 0
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
  }
  return bytes
}

/** Peso di un testo una volta scritto come JSON nello store (virgolette e barre raddoppiano). */
export function jsonBytes(text: string): number {
  return utf8Bytes(JSON.stringify(text))
}

/** Accorcia finche il testo, codificato in JSON, sta nei byte dati. Serve dopo la redazione, che puo allungare. */
export function fitJsonBytes(text: string, maxBytes: number): string {
  let out = text
  while (out.length > 0 && jsonBytes(out) > maxBytes) out = clip(out, Math.floor(out.length * 0.9))
  return out
}
