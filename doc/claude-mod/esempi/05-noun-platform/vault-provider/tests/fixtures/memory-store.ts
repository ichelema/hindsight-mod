// Store in memoria con le stesse regole di `$.store`: i valori passano da JSON (nessun oggetto
// condiviso tra chi scrive e chi legge) e le chiavi restano in ordine di inserimento.
import type { StorePort } from '../../hooks/core/types'

export type MemoryStore = StorePort & {
  data: Map<string, unknown>
  /** Quante `get` e `set` sono state fatte (per verificare che certe operazioni non scrivano). */
  counts: { gets: number; sets: number; deletes: number }
  /** Se impostato, gira dopo ogni `get`: simula un altro processo che scrive nel frattempo. */
  afterGet?: (key: string, call: number) => void
}

const clone = (value: unknown): unknown =>
  value === undefined ? undefined : JSON.parse(JSON.stringify(value))

export function memoryStore(initial: Record<string, unknown> = {}): MemoryStore {
  const data = new Map<string, unknown>(Object.entries(initial))
  const counts = { gets: 0, sets: 0, deletes: 0 }
  const store: MemoryStore = {
    data,
    counts,
    async get(key) {
      counts.gets += 1
      const value = clone(data.get(key))
      store.afterGet?.(key, counts.gets)
      return value
    },
    async set(key, value) {
      counts.sets += 1
      data.set(key, clone(value))
    },
    async delete(key) {
      counts.deletes += 1
      data.delete(key)
    },
    async keys() {
      return [...data.keys()]
    },
  }
  return store
}
