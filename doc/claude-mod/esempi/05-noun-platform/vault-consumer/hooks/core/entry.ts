// La voce salvata nel vault per ogni risultato, e le funzioni che la costruiscono e la rileggono.
// Un valore letto dal vault è un dato esterno (un'altra mod o un'altra versione può averlo scritto):
// `parseEntry` non si fida di nulla e restituisce `undefined` per tutto ciò che non riconosce.
import { ENTRY_VERSION } from './constants'
import { canonicalJson, utf8Length } from './fingerprint'

export type CacheEntry = {
  v: typeof ENTRY_VERSION
  tool: string
  /** Forma canonica dell'input che ha prodotto il risultato (vedi `fingerprint`). */
  input: string
  /** Il `result` dello strumento così com'era: il core lo rivalida con lo schema dello strumento. */
  result: unknown
  /** Istante della memorizzazione, in ms (`$.clock.now()`). */
  storedAt: number
}

export function buildEntry(tool: string, input: string, result: unknown, storedAt: number): CacheEntry {
  return { v: ENTRY_VERSION, tool, input, result, storedAt }
}

export function parseEntry(raw: unknown, expectedInput: string): CacheEntry | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const entry = raw as Partial<CacheEntry>
  if (entry.v !== ENTRY_VERSION) return undefined
  if (typeof entry.tool !== 'string' || typeof entry.storedAt !== 'number') return undefined
  if (!Number.isFinite(entry.storedAt) || !('result' in entry)) return undefined
  // Stesso hash ma input diverso = collisione: vale come assente.
  if (entry.input !== expectedInput) return undefined
  return { v: ENTRY_VERSION, tool: entry.tool, input: entry.input, result: entry.result, storedAt: entry.storedAt }
}

/** Un risultato si memorizza solo se è JSON e sta nel limite: `undefined` o troppo grande = no. */
export function fitsBudget(result: unknown, maxBytes: number): boolean {
  const json = canonicalJson(result)
  return json !== undefined && utf8Length(json) <= maxBytes
}

export function ageSeconds(entry: CacheEntry, now: number): number {
  return Math.max(0, Math.floor((now - entry.storedAt) / 1000))
}

export function describeAge(seconds: number): string {
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`
}

/** La riga che il modello legge dopo un risultato servito dalla cache. */
export function annotation(entry: CacheEntry, ageInSeconds: number): string {
  return (
    `vault-consumer: risultato di ${entry.tool} servito dalla cache (${describeAge(ageInSeconds)} fa), ` +
    'lo strumento non è stato eseguito. Può essere superato se i file sono cambiati fuori da questa sessione.'
  )
}
