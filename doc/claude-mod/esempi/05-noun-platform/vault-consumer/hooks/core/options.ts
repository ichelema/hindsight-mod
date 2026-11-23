// Dai valori di `userConfig` a opzioni coerenti. Il motore valida già i limiti di plugin.json, ma
// qui si resta difensivi: un valore fuori scala si riconduce all'intervallo invece di rompere il caricamento.
import type { PluginOptions } from 'claude-code'

import { DEFAULTS } from './constants'
import { parseToolList } from './tools'

export type CacheMode = 'cache' | 'observe' | 'off'

export type CacheOptions = {
  mode: CacheMode
  ttlSeconds: number
  /** Nomi esatti o prefissi con asterisco finale (`mcp__docs__*`). */
  tools: string[]
  maxResultBytes: number
  isAnnotated: boolean
}

const MODES: readonly CacheMode[] = ['cache', 'observe', 'off']

function numberOption(raw: unknown, fallback: number, min: number, max: number): number {
  const value = typeof raw === 'number' && Number.isFinite(raw) ? Math.trunc(raw) : fallback
  return Math.min(max, Math.max(min, value))
}

export function optionsFromRaw(options: PluginOptions): CacheOptions {
  const mode = options.mode
  return {
    // Un valore sconosciuto non spegne la cache e non la rende più aggressiva: torna al default.
    mode: MODES.find(candidate => candidate === mode) ?? DEFAULTS.mode,
    ttlSeconds: numberOption(options.ttlSeconds, DEFAULTS.ttlSeconds, 5, 3600),
    tools: parseToolList(typeof options.cacheTools === 'string' ? options.cacheTools : DEFAULTS.cacheTools),
    maxResultBytes: numberOption(options.maxResultBytes, DEFAULTS.maxResultBytes, 256, 262_144),
    isAnnotated: typeof options.annotate === 'boolean' ? options.annotate : DEFAULTS.annotate,
  }
}
