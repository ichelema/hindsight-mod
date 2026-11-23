// Contatori di sessione e loro presentazione. I contatori vivono in memoria nel processo e sono
// pubblicati in `$.state` (vedi register.ts): il testo di `/toolcache` si costruisce qui, senza `$`.
import type { ToolCacheStats } from '../../types'
import type { BreakerView } from './breaker'
import type { ProviderState } from './compat'
import { describeProvider } from './compat'
import type { CacheOptions } from './options'

export type StatField = keyof ToolCacheStats

const FIELDS: readonly StatField[] = [
  'hits', 'misses', 'wouldHit', 'stale', 'stores', 'skipped', 'invalidations', 'errors',
]

export function emptyStats(): ToolCacheStats {
  return { hits: 0, misses: 0, wouldHit: 0, stale: 0, stores: 0, skipped: 0, invalidations: 0, errors: 0 }
}

/** Rilegge i contatori da `$.state` (dopo un hot reload del modulo): ogni campo non numerico torna a zero. */
export function reviveStats(raw: unknown): ToolCacheStats {
  const stats = emptyStats()
  if (typeof raw !== 'object' || raw === null) return stats
  const source = raw as Record<string, unknown>
  for (const field of FIELDS) {
    const value = source[field]
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) stats[field] = Math.trunc(value)
  }
  return stats
}

export type StatsCounter = {
  bump: (field: StatField, by?: number) => void
  snapshot: () => ToolCacheStats
  /** `true` se qualcosa è cambiato dall'ultima volta; azzera l'indicatore. Serve a pubblicare solo se serve. */
  takeDirty: () => boolean
  reset: () => void
}

export function createCounter(initial: ToolCacheStats = emptyStats()): StatsCounter {
  let stats = { ...initial }
  let isDirty = false
  return {
    bump(field, by = 1) {
      stats[field] += by
      isDirty = true
    },
    snapshot: () => ({ ...stats }),
    takeDirty() {
      const was = isDirty
      isDirty = false
      return was
    },
    reset() {
      stats = emptyStats()
      isDirty = true
    },
  }
}

export type StatusView = {
  options: CacheOptions
  provider: ProviderState
  breaker: BreakerView
  stats: ToolCacheStats
}

const percent = (part: number, whole: number): string =>
  whole === 0 ? '-' : `${Math.round((part / whole) * 100)}%`

/** Testo di `/toolcache`: stato, configurazione e contatori in poche righe. */
export function renderStatus(view: StatusView): string {
  const { options, provider, breaker, stats } = view
  const lines = [
    `toolcache: modalità ${options.mode}, ${describeProvider(provider)}`,
    `strumenti: ${options.tools.join(', ') || '(nessuno)'} | TTL ${options.ttlSeconds} s | risultato max ${options.maxResultBytes} byte`,
  ]
  if (breaker.isOpen) lines.push(`cache SPENTA per questa sessione: ${breaker.reason}. Usa /toolcache reset dopo aver risolto.`)

  const lookups = stats.hits + stats.misses
  lines.push(`sessione: ${stats.hits} hit su ${lookups} ricerche (${percent(stats.hits, lookups)}), ${stats.stores} salvati, ${stats.skipped} non salvati, ${stats.invalidations} invalidazioni, ${stats.errors} errori`)
  if (options.mode === 'observe') {
    const simulated = stats.wouldHit + stats.misses
    lines.push(`osservazione: ${stats.wouldHit} hit simulate su ${simulated}, di cui ${stats.stale} con risultato diverso (cache stantia)`)
  }
  return lines.join('\n')
}

export const COMMAND_HELP = [
  '/toolcache [status] mostra lo stato e i contatori',
  '/toolcache clear     svuota la cache dei risultati',
  '/toolcache reset     svuota, azzera i contatori e riprova il provider',
].join('\n')

export type ToolCacheCommand = { kind: 'status' | 'clear' | 'reset' } | { kind: 'error'; message: string }

export function parseCommand(args: string): ToolCacheCommand {
  const words = args.trim().split(/\s+/).filter(word => word.length > 0)
  if (words.length === 0) return { kind: 'status' }
  const [first, ...rest] = words
  if (rest.length > 0) return { kind: 'error', message: 'troppi argomenti' }
  if (first === 'status' || first === 'clear' || first === 'reset') return { kind: first }
  return { kind: 'error', message: `sottocomando sconosciuto "${first}"` }
}
