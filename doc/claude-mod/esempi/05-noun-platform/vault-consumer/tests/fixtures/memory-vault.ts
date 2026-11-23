// Un vault in memoria con le sole tre operazioni che la cache usa, tipizzato contro il contratto del provider
// (`.claude-plugin/types/vault-provider`). Serve ai test del core, dove non c'è un motore: permette di
// iniettare guasti, rifiuti e interleaving senza passare da policy. Per i test "attraverso la catena" c'è
// `fake-provider.ts`, che è un vero plugin.
import type { EngineInterface } from 'claude-code'

import type { VaultPort } from '../../hooks/core/cache'

type Vault = EngineInterface['vault']
type SetResult = Awaited<ReturnType<Vault['set']>>
type Row = { value: unknown; version: number; expiresAt: number }

export type Faults = {
  /** Metodi che rifiutano la promessa con questo errore. */
  get?: Error
  set?: Error
  delete?: Error
  /** Esito atteso ma negativo di `set` (quota, conflitto...): non è un errore, è un risultato tipizzato. */
  setResult?: Extract<SetResult, { isSet: false }>
  /** Eseguito dentro `get`, dopo aver letto: permette di far avvenire qualcosa "durante" la lettura. */
  duringGet?: () => void
}

export const T0 = 1_700_000_000_000

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

export function createMemoryVault() {
  const time = { now: T0 }
  const rows = new Map<string, Row>()
  const calls: string[] = []
  const faults: Faults = {}
  let lastVersion = 0

  const slot = (namespace: string, key: string): string => `${namespace}|${key}`
  const live = (namespace: string, key: string): Row | undefined => {
    const row = rows.get(slot(namespace, key))
    return row !== undefined && row.expiresAt > time.now ? row : undefined
  }

  const port: VaultPort = {
    async get(req) {
      calls.push(`get ${req.key}`)
      if (faults.get) throw faults.get
      const row = live(req.namespace, req.key)
      const answer = row === undefined
        ? ({ isFound: false, version: 0 } as const)
        : ({ isFound: true, value: clone(row.value), version: row.version, expiresAt: row.expiresAt } as const)
      faults.duringGet?.()
      return answer
    },

    async set(req) {
      calls.push(`set ${req.key} ifVersion=${req.ifVersion ?? '-'}`)
      if (faults.set) throw faults.set
      if (faults.setResult) return faults.setResult
      const current = live(req.namespace, req.key)
      const currentVersion = current?.version ?? 0
      if (req.ifVersion !== undefined && req.ifVersion !== currentVersion) {
        return { isSet: false, reason: 'conflict', version: currentVersion, message: `versione ${currentVersion}, attesa ${req.ifVersion}` }
      }
      lastVersion += 1
      const expiresAt = time.now + (req.ttlSeconds ?? 600) * 1000
      rows.set(slot(req.namespace, req.key), { value: clone(req.value), version: lastVersion, expiresAt })
      return { isSet: true, version: lastVersion, expiresAt, evicted: 0 }
    },

    async delete(req) {
      calls.push(req.prefix === undefined ? `delete ${req.key}` : `delete prefix=${req.prefix}`)
      if (faults.delete) throw faults.delete
      let removed = 0
      for (const [name, row] of [...rows]) {
        const [namespace, key = ''] = name.split('|')
        if (namespace !== req.namespace || row.expiresAt <= time.now) continue
        const isTarget = req.prefix === undefined ? key === req.key : key.startsWith(req.prefix)
        if (isTarget) {
          rows.delete(name)
          removed += 1
        }
      }
      return { removed }
    },
  }

  return {
    port,
    time,
    faults,
    calls,
    /** Chiavi vive del namespace, ordinate. */
    keys: (namespace = 'toolcache'): string[] =>
      [...rows.keys()]
        .filter(name => name.startsWith(`${namespace}|`))
        .map(name => name.slice(namespace.length + 1))
        .filter(key => live(namespace, key) !== undefined)
        .sort(),
    row: (key: string, namespace = 'toolcache'): Row | undefined => live(namespace, key),
    /** Riscrive una voce a mano: per simulare un altro scrittore, una versione diversa o spazzatura. */
    plant: (key: string, value: unknown, namespace = 'toolcache'): void => {
      lastVersion += 1
      rows.set(slot(namespace, key), { value: clone(value), version: lastVersion, expiresAt: time.now + 600_000 })
    },
  }
}

export type MemoryVault = ReturnType<typeof createMemoryVault>
