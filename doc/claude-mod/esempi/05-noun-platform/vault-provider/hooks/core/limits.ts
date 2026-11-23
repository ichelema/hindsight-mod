// Dai valori di `userConfig` ai tetti del provider, e dai tetti alla configurazione di un namespace.
import type { PluginOptions } from 'claude-code'

import type {
  VaultConfigureRequest,
  VaultLimits,
  VaultNamespaceConfig,
  VaultOnFull,
} from '../../types'
import { DEFAULTS, STORE_BUDGET_BYTES } from './constants'
import { VaultInputError } from './errors'
import { assertInteger } from './names'

const MAX_TTL_CEILING = 2_592_000 // 30 giorni
const MAX_BYTES_CEILING = 524_288

function numberOption(
  options: PluginOptions,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = options[name]
  const value = typeof raw === 'number' && Number.isFinite(raw) ? Math.trunc(raw) : fallback
  return Math.min(max, Math.max(min, value))
}

/**
 * Traduce le opzioni in tetti coerenti tra loro. Il motore valida già i limiti di
 * `userConfig`, ma qui si resta difensivi: un valore fuori scala viene ricondotto
 * nell'intervallo invece di far fallire il caricamento del provider.
 */
export function limitsFromOptions(options: PluginOptions): VaultLimits {
  const maxBytes = numberOption(options, 'maxBytes', DEFAULTS.maxBytes, 1024, MAX_BYTES_CEILING)
  const maxTtlSeconds = numberOption(
    options,
    'maxTtlSeconds',
    DEFAULTS.maxTtlSeconds,
    1,
    MAX_TTL_CEILING,
  )
  // Con namespace grandi se ne ammettono meno: la somma delle quote deve stare sotto i 4 MiB dello store.
  const affordable = Math.max(1, Math.floor(STORE_BUDGET_BYTES / maxBytes))

  return {
    maxNamespaces: Math.min(
      numberOption(options, 'maxNamespaces', DEFAULTS.maxNamespaces, 1, 32),
      affordable,
    ),
    maxTtlSeconds,
    maxEntries: numberOption(options, 'maxEntries', DEFAULTS.maxEntries, 1, 5000),
    maxBytes,
    maxValueBytes: Math.min(
      numberOption(options, 'maxValueBytes', DEFAULTS.maxValueBytes, 64, MAX_BYTES_CEILING),
      maxBytes,
    ),
    defaultTtlSeconds: Math.min(
      numberOption(options, 'defaultTtlSeconds', DEFAULTS.defaultTtlSeconds, 1, MAX_TTL_CEILING),
      maxTtlSeconds,
    ),
    defaultOnFull: options.onFull === 'evict' ? 'evict' : 'reject',
  }
}

/** Configurazione di un namespace appena nato: i tetti del provider. */
export function defaultConfig(limits: VaultLimits): VaultNamespaceConfig {
  return {
    maxEntries: limits.maxEntries,
    maxBytes: limits.maxBytes,
    maxValueBytes: Math.min(limits.maxValueBytes, limits.maxBytes),
    defaultTtlSeconds: limits.defaultTtlSeconds,
    onFull: limits.defaultOnFull,
  }
}

/** Riconduce una configurazione ai tetti correnti; elenca i campi che ha dovuto ridurre. */
export function clampConfig(
  config: VaultNamespaceConfig,
  limits: VaultLimits,
): { config: VaultNamespaceConfig; clamped: string[] } {
  const clamped: string[] = []
  const fit = (field: keyof Omit<VaultNamespaceConfig, 'onFull'>, ceiling: number): number => {
    const value = Math.min(config[field], ceiling)
    if (value < config[field]) clamped.push(field)
    return value
  }
  const maxBytes = fit('maxBytes', limits.maxBytes)
  const next: VaultNamespaceConfig = {
    maxEntries: fit('maxEntries', limits.maxEntries),
    maxBytes,
    maxValueBytes: fit('maxValueBytes', Math.min(limits.maxValueBytes, maxBytes)),
    defaultTtlSeconds: fit('defaultTtlSeconds', limits.maxTtlSeconds),
    onFull: config.onFull,
  }
  return { config: next, clamped }
}

function assertOnFull(value: unknown): VaultOnFull | undefined {
  if (value === undefined) return undefined
  if (value === 'reject' || value === 'evict') return value
  throw new VaultInputError('onFull deve essere "reject" oppure "evict"')
}

/** Applica a `base` i campi presenti in `req` (validati) e poi i tetti del provider. */
export function mergeConfig(
  base: VaultNamespaceConfig,
  req: VaultConfigureRequest,
  limits: VaultLimits,
): { config: VaultNamespaceConfig; clamped: string[] } {
  const merged: VaultNamespaceConfig = {
    maxEntries: assertInteger('maxEntries', req.maxEntries, 1) ?? base.maxEntries,
    maxBytes: assertInteger('maxBytes', req.maxBytes, 1) ?? base.maxBytes,
    maxValueBytes: assertInteger('maxValueBytes', req.maxValueBytes, 1) ?? base.maxValueBytes,
    defaultTtlSeconds:
      assertInteger('defaultTtlSeconds', req.defaultTtlSeconds, 1) ?? base.defaultTtlSeconds,
    onFull: assertOnFull(req.onFull) ?? base.onFull,
  }
  return clampConfig(merged, limits)
}
