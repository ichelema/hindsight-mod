// Impronta stabile di una chiamata: stessa chiamata, stessa chiave, qualunque sia l'ordine dei campi.
// Niente `crypto` né `TextEncoder`: il runtime dei moduli non li garantisce, e una chiave non deve essere sicura,
// solo ben distribuita. Contro le collisioni la voce conserva l'input canonico, che si confronta alla lettura.
import { ENVELOPE_KEYS, MAX_CANONICAL_INPUT_BYTES } from './constants'
import { scopeOf } from './tools'

const MAX_DEPTH = 24

/** Lunghezza in byte UTF-8, contando le coppie surrogate come un carattere da 4 byte. */
export function utf8Length(text: string): number {
  let bytes = 0
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index)
    if (unit < 0x80) bytes += 1
    else if (unit < 0x800) bytes += 2
    else if (unit >= 0xd800 && unit <= 0xdbff && (text.charCodeAt(index + 1) & 0xfc00) === 0xdc00) {
      bytes += 4
      index += 1
    } else bytes += 3
  }
  return bytes
}

function canonical(value: unknown, depth: number): string | undefined {
  if (depth > MAX_DEPTH) throw new Error('struttura troppo profonda (o ciclica)')
  if (value === null) return 'null'
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value)
    case 'boolean':
      return value ? 'true' : 'false'
    case 'number':
      return Number.isFinite(value) ? String(value) : 'null'
    case 'undefined':
    case 'function':
    case 'symbol':
      return undefined
    case 'bigint':
      throw new Error('BigInt non serializzabile')
    default:
      break
  }
  const object = value as { toJSON?: () => unknown }
  if (typeof object.toJSON === 'function') return canonical(object.toJSON(), depth + 1)
  if (Array.isArray(value)) {
    // Come JSON.stringify: un elemento non rappresentabile diventa null, non sparisce.
    return `[${value.map(item => canonical(item, depth + 1) ?? 'null').join(',')}]`
  }
  const record = value as Record<string, unknown>
  const members: string[] = []
  for (const name of Object.keys(record).sort()) {
    const text = canonical(record[name], depth + 1)
    if (text !== undefined) members.push(`${JSON.stringify(name)}:${text}`)
  }
  return `{${members.join(',')}}`
}

/** JSON con le chiavi ordinate; `undefined` se il valore non è rappresentabile (BigInt, ciclo, root non valida). */
export function canonicalJson(value: unknown): string | undefined {
  try {
    return canonical(value, 0)
  } catch {
    return undefined
  }
}

/** Due risultati sono lo stesso se hanno la stessa forma canonica (l'ordine dei campi non conta). */
export function sameValue(a: unknown, b: unknown): boolean {
  const left = canonicalJson(a)
  return left !== undefined && left === canonicalJson(b)
}

/** 64 bit in esadecimale: FNV-1a e un secondo hash con altro seme, per ridurre le collisioni a quasi zero. */
export function hash64(text: string): string {
  let a = 0x811c9dc5
  let b = 0x9e3779b9
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index)
    a = Math.imul(a ^ unit, 0x01000193)
    b = Math.imul(b ^ (unit + index), 0x85ebca6b)
    b ^= b >>> 13
  }
  const hex = (n: number): string => (n >>> 0).toString(16).padStart(8, '0')
  return hex(a) + hex(b)
}

export type Fingerprint = {
  /** Chiave nel vault: `<scope>/<hash>`. Il prefisso `scope/` permette di invalidare per gruppo. */
  key: string
  /** Forma canonica di (strumento, directory, input): serve a riconoscere una collisione di hash. */
  canonical: string
}

/**
 * Impronta di una chiamata. La directory di lavoro è parte della chiamata: `Grep` senza `path`
 * cerca nella cwd, e il vault vive in `$.store`, condiviso tra le sessioni di progetti diversi.
 * `undefined` = chiamata non memorizzabile (input non serializzabile o troppo grande).
 */
export function fingerprint(
  tool: string,
  input: Readonly<Record<string, unknown>>,
  cwd: string,
): Fingerprint | undefined {
  const clean: Record<string, unknown> = {}
  for (const name of Object.keys(input)) {
    if (!(ENVELOPE_KEYS as readonly string[]).includes(name)) clean[name] = input[name]
  }
  const text = canonicalJson({ tool, cwd, input: clean })
  if (text === undefined || utf8Length(text) > MAX_CANONICAL_INPUT_BYTES) return undefined
  return { key: `${scopeOf(tool)}/${hash64(text)}`, canonical: text }
}
