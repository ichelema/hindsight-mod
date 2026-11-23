// Validazione degli argomenti dei metodi di `$.vault`. Tutto sincrono e senza effetti:
// un argomento sbagliato è un errore del chiamante e fa rifiutare la promessa.
import { MAX_KEY_BYTES, NAMESPACE_PATTERN } from './constants'
import { VaultInputError } from './errors'

const encoder = new TextEncoder()
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/

/** Lunghezza in byte UTF-8: è la misura con cui il provider conta le quote. */
export function utf8Length(text: string): number {
  return encoder.encode(text).length
}

export function assertNamespace(name: unknown): string {
  if (typeof name !== 'string' || !NAMESPACE_PATTERN.test(name)) {
    throw new VaultInputError(
      'namespace non valido: minuscole, cifre e ". _ -", da 1 a 48 caratteri, deve iniziare con una lettera o una cifra',
    )
  }
  return name
}

export function assertKey(key: unknown): string {
  if (typeof key !== 'string' || key.length === 0) {
    throw new VaultInputError('la chiave deve essere una stringa non vuota')
  }
  if (CONTROL_CHARACTERS.test(key)) {
    throw new VaultInputError('la chiave non può contenere caratteri di controllo')
  }
  if (utf8Length(key) > MAX_KEY_BYTES) {
    throw new VaultInputError(`la chiave supera ${MAX_KEY_BYTES} byte`)
  }
  return key
}

/** Un prefisso può essere vuoto (= tutte le chiavi) ma segue le stesse regole di una chiave. */
export function assertPrefix(prefix: unknown): string {
  if (typeof prefix !== 'string') throw new VaultInputError('il prefisso deve essere una stringa')
  if (prefix.length === 0) return prefix
  return assertKey(prefix)
}

/** Intero in un intervallo; `undefined` passa (il campo è facoltativo). */
export function assertInteger(
  field: string,
  value: unknown,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new VaultInputError(`${field} deve essere un intero tra ${min} e ${max}`)
  }
  return value
}

export type Measured = {
  /** Il valore come lo rilegge `$.store`: `JSON.parse(JSON.stringify(value))`. */
  plain: unknown
  json: string
  bytes: number
}

/** Serializza il valore o rifiuta ciò che JSON non sa rappresentare (undefined, funzioni, cicli, BigInt). */
export function measure(value: unknown): Measured {
  let json: string | undefined
  try {
    json = JSON.stringify(value)
  } catch {
    throw new VaultInputError('il valore non è serializzabile in JSON (ciclo o BigInt)')
  }
  if (typeof json !== 'string') {
    throw new VaultInputError('il valore non è serializzabile in JSON (undefined o funzione)')
  }
  return { plain: JSON.parse(json), json, bytes: utf8Length(json) }
}
