import type { StorePort } from '../../src/ports/ports'

// Versioni finte di $.store sopra una Map (ADR 0036, regola 6): 0 per una chiave assente, una versione nuova a ogni
// scrittura o cancellazione della chiave nella Map, anche con lo stesso valore, dalla porta del finto o dal test (un
// altro processo): versions() avvolge set e delete della Map, così nessun finto deve ricordarsene.
// bump: una versione nuova senza scritture (il falso conflitto che i tipi ammettono).
export function versions(data: Map<string, unknown>) {
  const seen = new Map<string, number>()
  let last = 0
  const set = data.set.bind(data)
  const del = data.delete.bind(data)
  // defineProperty e non un'assegnazione: il kit dei test congela i prototipi, e l'assegnazione rifiuta.
  Object.defineProperty(data, 'set', { value: (k: string, v: unknown) => (seen.delete(k), set(k, v)) })
  Object.defineProperty(data, 'delete', { value: (k: string) => (seen.delete(k), del(k)) })
  const version = (k: string) => {
    if (!data.has(k)) return 0
    const v = seen.get(k) ?? ++last
    seen.set(k, v)
    return v
  }
  const port: Pick<StorePort, 'getVersioned' | 'setIf' | 'deleteIf'> = {
    getVersioned: async k => ({ value: data.get(k), version: version(k) }),
    setIf: async (k, value, v) => version(k) === v && (data.set(k, value), true),
    // Come lo store vero, con la versione 0 su una chiave assente risponde vero.
    deleteIf: async (k, v) => version(k) === v && (data.delete(k), true),
  }
  return { port, version, bump: (k: string) => void (data.has(k) && seen.set(k, ++last)) }
}
