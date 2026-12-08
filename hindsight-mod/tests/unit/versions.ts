import type { StorePort } from '../../src/ports/ports'

// Versioni finte di $.store sopra una Map (ADR 0036, regola 6): 0 per una chiave assente; una versione nuova a ogni
// scrittura fatta dalla porta (touch) e a ogni valore cambiato nella Map, anche se il test la scrive direttamente (un
// altro processo). bump: una versione nuova senza scritture (il falso conflitto che i tipi ammettono).
export function versions(data: Map<string, unknown>) {
  const seen = new Map<string, { value: unknown; version: number }>()
  let last = 0
  const touch = (k: string) => void seen.delete(k)
  const version = (k: string) => {
    if (!data.has(k)) return 0
    const value = data.get(k)
    let s = seen.get(k)
    if (!s || s.value !== value) seen.set(k, (s = { value, version: ++last }))
    return s.version
  }
  const port: Pick<StorePort, 'getVersioned' | 'setIf' | 'deleteIf'> = {
    getVersioned: async k => ({ value: data.get(k), version: version(k) }),
    setIf: async (k, value, v) => {
      if (version(k) !== v) return false
      data.set(k, value)
      touch(k)
      return true
    },
    // Come lo store vero, con la versione 0 su una chiave assente risponde vero.
    deleteIf: async (k, v) => {
      if (version(k) !== v) return false
      data.delete(k)
      touch(k)
      return true
    },
  }
  return { port, touch, version, bump: (k: string) => void (data.has(k) && seen.set(k, { value: data.get(k), version: ++last })) }
}
