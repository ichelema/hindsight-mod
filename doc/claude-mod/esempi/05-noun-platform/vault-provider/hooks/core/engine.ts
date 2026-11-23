// Il motore del vault: orchestra lettura, trasformazione pura e scrittura sopra `$.store`.
// Non conosce `$`: riceve quattro funzioni di store, un orologio e una riga di debug (EngineDeps),
// quindi i test lo pilotano con uno store in memoria. register.ts costruisce le porte.
//
// Concorrenza, in due livelli:
//  1. dentro il processo le scritture passano da una coda (`serialized`): niente interleaving tra
//     un `await` e l'altro, quindi due `set` concorrenti non si perdono;
//  2. tra processi (più sessioni condividono lo stesso `$.store`) ogni documento ha un `rev`: si
//     rilegge subito prima di scrivere e, se è cambiato, si rifà la trasformazione sul documento
//     nuovo. NON è atomico (`get` + `set` non lo sono): riduce la finestra di corsa, non la chiude.
import type {
  Vault,
  VaultConfigureResult,
  VaultNamespaceHealth,
  VaultNamespaceStats,
  VaultPurgeResult,
  VaultSetResult,
  VaultStats,
} from '../../types'
import {
  API_VERSION,
  DEFAULT_KEYS_PAGE,
  MAX_KEYS_PAGE,
  MAX_WRITE_ATTEMPTS,
  SCHEMA_VERSION,
  STORE_PREFIX,
} from './constants'
import { VaultBusyError, VaultInputError } from './errors'
import { defaultConfig, mergeConfig } from './limits'
import { assertInteger, assertKey, assertNamespace, assertPrefix, measure } from './names'
import * as Ops from './ops'
import { emptyDoc, entryCost, loadDoc, revOf } from './schema'
import type { EngineDeps, LoadStatus, Loaded, NamespaceDoc, SessionCounters } from './types'

type Mutation<R> =
  | { kind: 'done'; result: R; status: LoadStatus }
  | { kind: 'unsupported'; schema: number }
  | { kind: 'namespace-limit' }

export type VaultEngine = {
  noun: Vault
  /** Contatori di sessione per namespace (in memoria). */
  session: () => ReadonlyMap<string, SessionCounters>
}

const zeroCounters = (): SessionCounters => ({
  gets: 0,
  hits: 0,
  misses: 0,
  conflicts: 0,
  rejected: 0,
})

const healthOf = (status: LoadStatus): VaultNamespaceHealth => {
  if (status === 'migrated') return 'legacy'
  if (status === 'recovered') return 'recovered'
  if (status === 'unsupported') return 'unsupported'
  return 'ok'
}

export function createVaultEngine(deps: EngineDeps): VaultEngine {
  const { limits, store } = deps
  const counters = new Map<string, SessionCounters>()
  let queue: Promise<unknown> = Promise.resolve()

  const storeKey = (name: string): string => `${STORE_PREFIX}${name}`

  function countersOf(name: string): SessionCounters {
    let found = counters.get(name)
    if (found === undefined) {
      found = zeroCounters()
      counters.set(name, found)
    }
    return found
  }

  /** Mette in fila un compito: parte quando i precedenti sono finiti, anche se qualcuno è fallito. */
  function serialized<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task)
    queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  async function namespaceNames(): Promise<string[]> {
    const keys = await store.keys()
    return keys.filter(key => key.startsWith(STORE_PREFIX)).map(key => key.slice(STORE_PREFIX.length))
  }

  async function load(name: string, now: number): Promise<Loaded> {
    return loadDoc(await store.get(storeKey(name)), name, now, limits)
  }

  function report(name: string, loaded: Loaded): void {
    if (loaded.status === 'migrated') {
      deps.debug(
        `vault: namespace "${name}" migrato dallo schema ${loaded.from} a ${SCHEMA_VERSION}` +
          (loaded.dropped > 0 ? ` (${loaded.dropped} voci scartate)` : ''),
      )
    } else if (loaded.status === 'recovered') {
      deps.debug(`vault: namespace "${name}" riparato: ${loaded.reason}`)
    }
  }

  /**
   * Ciclo leggi, trasforma, riscrivi. `plan` è pura; se non chiede di persistere non si scrive nulla
   * (nemmeno la migrazione: avviene alla prima scrittura vera).
   */
  async function mutate<R>(
    name: string,
    plan: (doc: NamespaceDoc, now: number, status: LoadStatus) => Ops.Outcome<R>,
  ): Promise<Mutation<R>> {
    for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS; attempt += 1) {
      const now = await deps.now()
      const loaded = await load(name, now)
      if (loaded.status === 'unsupported') return { kind: 'unsupported', schema: loaded.schema }

      const outcome = plan(loaded.doc, now, loaded.status)
      if (!outcome.persist) return { kind: 'done', result: outcome.result, status: loaded.status }

      if (loaded.status === 'new' && (await namespaceNames()).length >= limits.maxNamespaces) {
        return { kind: 'namespace-limit' }
      }

      // Un altro processo ha scritto dopo la nostra lettura: si rifà tutto sul documento nuovo.
      if (revOf(await store.get(storeKey(name))) !== loaded.rawRev) continue

      await store.set(storeKey(name), { ...outcome.doc, rev: loaded.rawRev + 1 })
      report(name, loaded)
      return { kind: 'done', result: outcome.result, status: loaded.status }
    }
    throw new VaultBusyError(name)
  }

  const unsupportedMessage = (schema: number): string =>
    `il namespace è stato scritto con lo schema ${schema}, più nuovo di ${SCHEMA_VERSION}`

  const noun: Vault = {
    async info() {
      return {
        apiVersion: API_VERSION,
        schema: SCHEMA_VERSION,
        now: await deps.now(),
        limits,
        namespaces: (await namespaceNames()).length,
      }
    },

    async configure(req): Promise<VaultConfigureResult> {
      const name = assertNamespace(req.namespace)
      // Valida subito (e senza I/O) tutti i campi: un errore di programmazione non deve toccare lo store.
      mergeConfig(defaultConfig(limits), req, limits)

      return serialized(async () => {
        let clamped: string[] = []
        const mutation = await mutate(name, (doc, now, status) => {
          const merged = mergeConfig(doc.config, req, limits)
          clamped = merged.clamped
          const isChanged = JSON.stringify(merged.config) !== JSON.stringify(doc.config)
          const next: NamespaceDoc = { ...doc, config: merged.config }
          return {
            doc: next,
            result: { created: status === 'new', config: merged.config },
            persist: status === 'new' || status === 'migrated' || isChanged,
          }
        })
        if (mutation.kind === 'unsupported') {
          return {
            isConfigured: false,
            reason: 'unsupported-schema',
            message: unsupportedMessage(mutation.schema),
          }
        }
        if (mutation.kind === 'namespace-limit') {
          return {
            isConfigured: false,
            reason: 'namespace-limit',
            message: `raggiunto il massimo di ${limits.maxNamespaces} namespace`,
          }
        }
        return { isConfigured: true, ...mutation.result, clamped }
      })
    },

    async get(req) {
      const name = assertNamespace(req.namespace)
      const key = assertKey(req.key)
      const now = await deps.now()
      const loaded = await load(name, now)
      if (loaded.status === 'new' || loaded.status === 'unsupported') {
        return { isFound: false, version: 0 }
      }
      const found = Ops.read(loaded.doc, key, now)
      const stats = countersOf(name)
      stats.gets += 1
      if (found.isFound) stats.hits += 1
      else stats.misses += 1
      return found
    },

    async set(req) {
      const name = assertNamespace(req.namespace)
      const key = assertKey(req.key)
      const ttlSeconds = assertInteger('ttlSeconds', req.ttlSeconds, 1)
      const ifVersion = assertInteger('ifVersion', req.ifVersion, 0)
      const { plain, json, bytes } = measure(req.value)
      const plan: Ops.WritePlan = {
        key,
        value: plain,
        valueBytes: bytes,
        cost: entryCost(key, json),
        ...(ttlSeconds === undefined ? {} : { ttlSeconds }),
        ...(ifVersion === undefined ? {} : { ifVersion }),
      }

      return serialized(async (): Promise<VaultSetResult> => {
        const mutation = await mutate(name, (doc, now) => Ops.write(doc, plan, now, limits))
        if (mutation.kind === 'unsupported') {
          return {
            isSet: false,
            reason: 'unsupported-schema',
            version: 0,
            message: unsupportedMessage(mutation.schema),
          }
        }
        if (mutation.kind === 'namespace-limit') {
          return {
            isSet: false,
            reason: 'namespace-limit',
            version: 0,
            message: `raggiunto il massimo di ${limits.maxNamespaces} namespace`,
          }
        }
        const stats = countersOf(name)
        const { result } = mutation
        if (!result.isSet) {
          if (result.reason === 'conflict') stats.conflicts += 1
          else stats.rejected += 1
        }
        return result
      })
    },

    async delete(req) {
      const name = assertNamespace(req.namespace)
      const hasKey = req.key !== undefined
      const hasPrefix = req.prefix !== undefined
      if (hasKey === hasPrefix) {
        throw new VaultInputError('indica esattamente uno tra key e prefix')
      }
      const ifVersion = assertInteger('ifVersion', req.ifVersion, 0)
      if (hasPrefix && ifVersion !== undefined) {
        throw new VaultInputError('ifVersion vale solo con key')
      }
      const target: Ops.DeleteTarget = hasPrefix
        ? { prefix: assertPrefix(req.prefix) }
        : { key: assertKey(req.key), ...(ifVersion === undefined ? {} : { ifVersion }) }

      return serialized(async () => {
        const mutation = await mutate(name, (doc, now) => Ops.erase(doc, target, now))
        if (mutation.kind !== 'done') return { removed: 0 }
        if ('reason' in mutation.result) countersOf(name).conflicts += 1
        return mutation.result
      })
    },

    async keys(req) {
      const name = assertNamespace(req.namespace)
      const prefix = req.prefix === undefined ? '' : assertPrefix(req.prefix)
      const limit = assertInteger('limit', req.limit, 1, MAX_KEYS_PAGE) ?? DEFAULT_KEYS_PAGE
      const now = await deps.now()
      const loaded = await load(name, now)
      if (loaded.status === 'new' || loaded.status === 'unsupported') {
        return { keys: [], isTruncated: false }
      }
      return Ops.listKeys(loaded.doc, prefix, limit, now)
    },

    async purge(req) {
      if (req.scope !== 'expired' && req.scope !== 'all') {
        throw new VaultInputError('scope deve essere "expired" oppure "all"')
      }
      const only = req.namespace === undefined ? undefined : assertNamespace(req.namespace)

      return serialized(async (): Promise<VaultPurgeResult> => {
        const names = only === undefined ? await namespaceNames() : [only]
        const total: VaultPurgeResult = { removedEntries: 0, removedNamespaces: 0, freedBytes: 0 }

        for (const name of names) {
          if (req.scope === 'all') {
            const now = await deps.now()
            const loaded = await load(name, now)
            if (loaded.status === 'new') continue
            // `all` è anche la via di fuga da un documento che il provider non sa leggere.
            if (loaded.status !== 'unsupported') {
              const purged = Ops.purgeDoc(loaded.doc, 'all', now)
              total.removedEntries += purged.removedEntries
              total.freedBytes += purged.freedBytes
            }
            await store.delete(storeKey(name))
            total.removedNamespaces += 1
            continue
          }
          const mutation = await mutate(name, (doc, now) => {
            const purged = Ops.purgeDoc(doc, 'expired', now)
            return { doc: purged.doc, result: purged, persist: purged.removedEntries > 0 }
          })
          if (mutation.kind === 'done') {
            total.removedEntries += mutation.result.removedEntries
            total.freedBytes += mutation.result.freedBytes
          }
        }
        return total
      })
    },

    async stats(req): Promise<VaultStats> {
      const only = req.namespace === undefined ? undefined : assertNamespace(req.namespace)
      const now = await deps.now()
      const names = (only === undefined ? await namespaceNames() : [only]).sort()
      const rows: VaultNamespaceStats[] = []

      for (const name of names) {
        const loaded = await load(name, now)
        if (loaded.status === 'new') continue
        const session = counters.get(name) ?? zeroCounters()
        const doc = loaded.status === 'unsupported' ? emptyDoc(name, now, limits) : loaded.doc
        rows.push(Ops.summarize(doc, now, healthOf(loaded.status), session))
      }

      const totals = rows.reduce(
        (sum, row) => ({
          namespaces: sum.namespaces + 1,
          entries: sum.entries + row.entries,
          expired: sum.expired + row.expired,
          bytes: sum.bytes + row.bytes,
        }),
        { namespaces: 0, entries: 0, expired: 0, bytes: 0 },
      )
      return { apiVersion: API_VERSION, schema: SCHEMA_VERSION, limits, namespaces: rows, totals }
    },
  }

  return { noun, session: () => counters }
}
