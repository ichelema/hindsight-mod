/**
 * Contratto del noun `$.vault`: l'unico punto in cui il noun è dichiarato.
 *
 * Regole del motore (build 2.1.296): il file è autonomo (nessun import né
 * reference), esporta i tipi in cima al file con nomi che iniziano per il
 * nome del noun in PascalCase (`Vault...`) e dichiara il noun su
 * `EngineInterface` in fondo. `plugin.json` lo indica nel campo `types`.
 * Il codice del provider importa i tipi da qui; un consumer lo riceve in
 * `.claude-plugin/types/vault-provider/index.d.ts` perché elenca il provider
 * sotto `dependencies`.
 *
 * Ogni metodo prende UN solo argomento (un oggetto di dati): è l'argomento
 * dell'evento `vault.<metodo>` che le altre mod possono osservare, riscrivere,
 * rifiutare con `{ deny }` o sostituire con `{ value }`. I valori sono JSON.
 *
 * Gli errori di programmazione (nome non valido, TTL non numerico, valore non
 * serializzabile) fanno rifiutare la promessa. Gli esiti attesi (conflitto di
 * versione, quota, valore troppo grande) sono invece risultati tipizzati.
 */

/** Cosa fare quando un namespace è pieno: rifiutare la scrittura o espellere i più vecchi. */
export type VaultOnFull = 'reject' | 'evict'

/** Perché una scrittura o una configurazione non è andata a buon fine. */
export type VaultReason =
  | 'conflict'
  | 'quota'
  | 'too-large'
  | 'namespace-limit'
  | 'unsupported-schema'

/** Quote e TTL di un namespace; il provider li riduce ai propri tetti (`VaultLimits`). */
export type VaultNamespaceConfig = {
  /** Numero massimo di voci vive. */
  maxEntries: number
  /** Costo massimo in byte (chiavi + valori JSON + 64 byte di metadati per voce). */
  maxBytes: number
  /** Dimensione massima di un singolo valore JSON, in byte UTF-8. */
  maxValueBytes: number
  /** TTL applicato quando `set` non ne indica uno. */
  defaultTtlSeconds: number
  onFull: VaultOnFull
}

/** I tetti fissati dall'utente nelle opzioni del provider. */
export type VaultLimits = {
  /** Namespace consentiti in tutto (già ridotti perché lo store resti sotto i 4 MiB). */
  maxNamespaces: number
  maxTtlSeconds: number
  maxEntries: number
  maxBytes: number
  maxValueBytes: number
  defaultTtlSeconds: number
  defaultOnFull: VaultOnFull
}

/** Risposta di `vault.info`: serve al consumer per verificare la compatibilità a runtime. */
export type VaultInfo = {
  /** Semver del CONTRATTO del noun (non del plugin): cambia la major se un metodo cambia forma. */
  apiVersion: string
  /** Versione dello schema persistito. */
  schema: number
  /** Orologio del provider, in ms dall'epoca. */
  now: number
  limits: VaultLimits
  /** Namespace presenti nello store. */
  namespaces: number
}

export type VaultGetRequest = { namespace: string; key: string }

/** Una voce scaduta è assente: `version` 0, come un valore mai scritto di `$.state`. */
export type VaultGetResult =
  | { isFound: true; value: unknown; version: number; expiresAt: number }
  | { isFound: false; version: 0 }

export type VaultSetRequest = {
  namespace: string
  key: string
  /** Qualsiasi valore JSON; viene memorizzato come `JSON.parse(JSON.stringify(value))`. */
  value: unknown
  /** TTL in secondi (intero ≥ 1); assente = default del namespace; ridotto al tetto del provider. */
  ttlSeconds?: number
  /**
   * Compare-and-swap: scrive solo se la versione viva della chiave è questa.
   * `0` significa "solo se assente" (creazione esclusiva).
   */
  ifVersion?: number
}

export type VaultSetResult =
  | {
      isSet: true
      /** Versione assegnata: cresce per namespace e non viene riusata finché il namespace esiste (niente ABA); `purge` con scope `all` rimuove il namespace e il contatore riparte da 1. */
      version: number
      expiresAt: number
      /** Voci espulse per far posto (solo con `onFull: 'evict'`). */
      evicted: number
    }
  | {
      isSet: false
      reason: VaultReason
      /** Versione viva attuale della chiave (utile dopo un `conflict`), altrimenti 0. */
      version: number
      message: string
    }

/** Esattamente uno tra `key` e `prefix`; `ifVersion` vale solo con `key`. */
export type VaultDeleteRequest =
  | { namespace: string; key: string; prefix?: undefined; ifVersion?: number }
  | { namespace: string; prefix: string; key?: undefined; ifVersion?: undefined }

export type VaultDeleteResult =
  | { removed: number }
  | { removed: 0; reason: 'conflict'; version: number }

export type VaultKeysRequest = {
  namespace: string
  prefix?: string
  /** Default 100, massimo 1000. */
  limit?: number
}

export type VaultKeysResult = { keys: string[]; isTruncated: boolean }

export type VaultConfigureRequest = {
  namespace: string
  maxEntries?: number
  maxBytes?: number
  maxValueBytes?: number
  defaultTtlSeconds?: number
  onFull?: VaultOnFull
}

export type VaultConfigureResult =
  | {
      isConfigured: true
      /** `true` se questa chiamata ha creato il namespace. */
      created: boolean
      config: VaultNamespaceConfig
      /** Nomi dei campi che il provider ha ridotto al proprio tetto. */
      clamped: string[]
    }
  | { isConfigured: false; reason: 'namespace-limit' | 'unsupported-schema'; message: string }

export type VaultPurgeRequest = {
  /** Assente = tutti i namespace. */
  namespace?: string
  /** `expired` toglie solo le voci scadute; `all` svuota e rimuove il namespace. */
  scope: 'expired' | 'all'
}

export type VaultPurgeResult = {
  removedEntries: number
  removedNamespaces: number
  freedBytes: number
}

export type VaultStatsRequest = { namespace?: string }

/** Stato di salute di un namespace letto dallo store. */
export type VaultNamespaceHealth = 'ok' | 'legacy' | 'recovered' | 'unsupported'

export type VaultNamespaceStats = {
  name: string
  health: VaultNamespaceHealth
  entries: number
  /** Voci scadute non ancora rimosse (vengono tolte alla prossima scrittura). */
  expired: number
  bytes: number
  nextExpiryAt: number | null
  config: VaultNamespaceConfig
  /** Contatori persistiti (sopravvivono alle sessioni). */
  counters: { sets: number; deletes: number; evictions: number; expirations: number }
  /** Contatori di questa sessione (in memoria). */
  session: { gets: number; hits: number; misses: number; conflicts: number; rejected: number }
}

export type VaultStats = {
  apiVersion: string
  schema: number
  limits: VaultLimits
  namespaces: VaultNamespaceStats[]
  totals: { namespaces: number; entries: number; expired: number; bytes: number }
}

/**
 * Key-value store a namespace con TTL, quote e versioni, costruito sopra `$.store`.
 *
 * @example
 * const r = await $.vault.set({ namespace: 'cache', key: 'k', value: { n: 1 }, ttlSeconds: 60 })
 * if (!r.isSet && r.reason === 'conflict') await retryWith(r.version)
 */
export type Vault = {
  info: () => Promise<VaultInfo>
  configure: (req: VaultConfigureRequest) => Promise<VaultConfigureResult>
  get: (req: VaultGetRequest) => Promise<VaultGetResult>
  set: (req: VaultSetRequest) => Promise<VaultSetResult>
  delete: (req: VaultDeleteRequest) => Promise<VaultDeleteResult>
  keys: (req: VaultKeysRequest) => Promise<VaultKeysResult>
  purge: (req: VaultPurgeRequest) => Promise<VaultPurgeResult>
  stats: (req: VaultStatsRequest) => Promise<VaultStats>
}

declare module 'claude-code' {
  interface EngineInterface {
    /** Aggiunto da `vault-provider` nel passo `engine.create`. */
    vault: Vault
  }
}
