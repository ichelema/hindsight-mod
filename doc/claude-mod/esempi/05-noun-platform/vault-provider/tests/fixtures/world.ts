// Il mondo sotto le mod: orologio finto e `$.store` in memoria con accesso ai dati grezzi.
import { mock } from 'claude-code/testing'
import type { On } from 'claude-code'

export const T0 = 1_700_000_000_000

const clone = (value: unknown): unknown =>
  value === undefined ? undefined : JSON.parse(JSON.stringify(value))

export function useWorld(on: On, options: { now?: number; initial?: Record<string, unknown> } = {}) {
  const clock = mock.clock(on, { now: options.now ?? T0 })
  const data = new Map<string, unknown>(Object.entries(options.initial ?? {}))
  const reads = { count: 0 }
  on('store.get', (_$, e) => {
    reads.count += 1
    return { value: clone(data.get(e.key)) }
  })
  on('store.set', (_$, e) => {
    data.set(e.key, clone(e.value))
    return { value: undefined }
  })
  on('store.delete', (_$, e) => {
    data.delete(e.key)
    return { value: undefined }
  })
  on('store.keys', () => ({ value: [...data.keys()] }))
  return { clock, data, reads }
}
