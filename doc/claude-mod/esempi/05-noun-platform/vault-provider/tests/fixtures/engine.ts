// Motore del vault su store in memoria e orologio manuale, per i test del core.
import { createVaultEngine } from '../../hooks/core/engine'
import { limitsFromOptions } from '../../hooks/core/limits'
import type { PluginOptions } from 'claude-code'
import type { VaultLimits } from '../../types'
import { memoryStore } from './memory-store'
import type { MemoryStore } from './memory-store'

export const T0 = 1_700_000_000_000

export type Harness = {
  engine: ReturnType<typeof createVaultEngine>
  store: MemoryStore
  limits: VaultLimits
  debug: string[]
  clock: { now: number; advance: (ms: number) => void }
}

export function harness(
  options: PluginOptions = {},
  initial: Record<string, unknown> = {},
): Harness {
  const store = memoryStore(initial)
  const limits = limitsFromOptions(options)
  const clock = {
    now: T0,
    advance(ms: number) {
      clock.now += ms
    },
  }
  const debug: string[] = []
  const engine = createVaultEngine({
    limits,
    store,
    now: async () => clock.now,
    debug: text => debug.push(text),
  })
  return { engine, store, limits, debug, clock }
}
