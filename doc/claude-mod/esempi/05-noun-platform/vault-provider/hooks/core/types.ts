// Tipi interni del core: la forma persistita in `$.store` e le porte verso l'esterno.
import type { VaultLimits, VaultNamespaceConfig } from '../../types'

/**
 * Una voce persistita. `k` è un campo e non una chiave d'oggetto: così una
 * chiave come `__proto__` non può inquinare nulla e l'ordine dell'array è
 * l'ordine di scrittura (serve all'espulsione dei più vecchi).
 */
export type EntryDoc = {
  k: string
  v: unknown
  /** Versione assegnata dal contatore `seq` del namespace: non si ripete mai. */
  ver: number
  /** Istante dell'ultima scrittura (ms). */
  at: number
  /** Istante di scadenza (ms). */
  exp: number
  /** Costo in byte: chiave + JSON del valore + ENTRY_OVERHEAD. */
  cost: number
}

/** Contatori che cambiano solo insieme a una scrittura vera, quindi sono persistiti. */
export type CountersDoc = {
  sets: number
  deletes: number
  evictions: number
  expirations: number
}

/** Documento di un namespace, schema 2. */
export type NamespaceDoc = {
  schema: 2
  name: string
  /** Cresce a ogni scrittura: serve a scoprire un altro processo che ha scritto nel frattempo. */
  rev: number
  /** Ultima versione assegnata a una voce. */
  seq: number
  createdAt: number
  config: VaultNamespaceConfig
  counters: CountersDoc
  entries: EntryDoc[]
}

/** Contatori di sessione per namespace (in memoria, non persistiti). */
export type SessionCounters = {
  gets: number
  hits: number
  misses: number
  conflicts: number
  rejected: number
}

/** Come è stato letto un documento. */
export type LoadStatus = 'new' | 'ok' | 'migrated' | 'recovered' | 'unsupported'

export type Loaded =
  | { status: 'new' | 'ok'; doc: NamespaceDoc; rawRev: number }
  | { status: 'migrated'; from: number; dropped: number; doc: NamespaceDoc; rawRev: number }
  | { status: 'recovered'; reason: string; doc: NamespaceDoc; rawRev: number }
  | { status: 'unsupported'; schema: number }

/** Quel che il core chiede a `$.store`: quattro funzioni, niente `$`. */
export type StorePort = {
  get: (key: string) => Promise<unknown>
  set: (key: string, value: unknown) => Promise<void>
  delete: (key: string) => Promise<void>
  keys: () => Promise<string[]>
}

export type EngineDeps = {
  limits: VaultLimits
  store: StorePort
  now: () => Promise<number>
  /** Riga di debug (finisce nel log di debug, mai nella trascrizione). */
  debug: (text: string) => void
}
