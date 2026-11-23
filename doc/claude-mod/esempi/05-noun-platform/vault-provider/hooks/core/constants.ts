// Costanti del provider. Nessun import: è il livello più basso del core puro.

/** Semver del contratto `$.vault` (non del plugin): la major cambia se un metodo cambia forma. */
export const API_VERSION = '1.0.0'

/** Versione dello schema persistito in `$.store` (vedi schema.ts per le migrazioni). */
export const SCHEMA_VERSION = 2

/** Prefisso delle chiavi di `$.store`: un documento per namespace, così le scritture non si pestano. */
export const STORE_PREFIX = 'ns:'

/** Byte contati per ogni voce oltre a chiave e valore (versione, scadenza, costo...). */
export const ENTRY_OVERHEAD = 64

/** Nome di namespace: minuscolo, cifre e `. _ -`, al massimo 48 caratteri. */
export const NAMESPACE_PATTERN = /^[a-z0-9][a-z0-9._-]{0,47}$/

/** Lunghezza massima di una chiave, in byte UTF-8. */
export const MAX_KEY_BYTES = 256

/** `keys` restituisce al massimo questo numero di chiavi per chiamata. */
export const MAX_KEYS_PAGE = 1000
export const DEFAULT_KEYS_PAGE = 100

/** `$.store` non può superare 4 MiB in tutto: il provider ne assegna ai namespace al massimo questa parte. */
export const STORE_BUDGET_BYTES = 3_500_000

/** Tentativi di una scrittura se un altro processo cambia il documento tra lettura e scrittura. */
export const MAX_WRITE_ATTEMPTS = 4

/** Valori di default delle opzioni (devono coincidere con `userConfig` in plugin.json). */
export const DEFAULTS = {
  defaultTtlSeconds: 600,
  maxTtlSeconds: 86_400,
  maxNamespaces: 8,
  maxEntries: 500,
  maxBytes: 262_144,
  maxValueBytes: 65_536,
  onFull: 'reject',
} as const
