// Le opzioni (`userConfig` del manifest) lette in modo difensivo.
//
// L'host valida i valori contro il manifest prima di caricare il modulo, ma il
// codice non se ne fida: un valore fuori campo diventa il default, e per le
// scelte che toccano la sicurezza il default e' sempre il lato prudente
// (`enforce`, mai `audit`; headless = deny).

import { DEFAULT_LEDGER_SIZE, MAX_LEDGER_SIZE, MIN_LEDGER_SIZE } from './ledger'
import type { Mode } from './types'
import { DEFAULT_MAX_ARG_CHARS } from './types'

export type HeadlessPolicy = 'deny' | 'allow'

export type Config = {
  mode: Mode
  /** Percorso del file regole, o null. */
  rulesFile: string | null
  askTimeoutSeconds: number
  ledgerSize: number
  headlessPolicy: HeadlessPolicy
  statusLine: boolean
  toasts: boolean
  extraRoots: string[]
  maxArgChars: number
}

export const DEFAULT_ASK_TIMEOUT_SECONDS = 60
export const MIN_ASK_TIMEOUT_SECONDS = 5
export const MAX_ASK_TIMEOUT_SECONDS = 600

function numberIn(value: unknown, fallback: number, min: number, max: number): { value: number; clamped: boolean } {
  if (typeof value !== 'number' || !Number.isFinite(value)) return { value: fallback, clamped: value !== undefined }
  const rounded = Math.floor(value)
  const bounded = Math.min(max, Math.max(min, rounded))
  return { value: bounded, clamped: bounded !== value }
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) return (value as unknown[]).filter((v): v is string => typeof v === 'string' && v.trim() !== '').map(v => v.trim())
  if (typeof value === 'string') return value.split(/[;\n]/).map(v => v.trim()).filter(v => v !== '')
  return []
}

export function parseOptions(options: Readonly<Record<string, unknown>>): { config: Config; warnings: string[] } {
  const warnings: string[] = []
  let mode: Mode = 'enforce'
  if (options.mode === 'audit') mode = 'audit'
  else if (options.mode !== undefined && options.mode !== 'enforce') warnings.push(`mode "${String(options.mode)}" sconosciuto: uso enforce`)

  const timeout = numberIn(options.askTimeoutSeconds, DEFAULT_ASK_TIMEOUT_SECONDS, MIN_ASK_TIMEOUT_SECONDS, MAX_ASK_TIMEOUT_SECONDS)
  if (timeout.clamped) warnings.push(`askTimeoutSeconds portato a ${timeout.value}`)
  const size = numberIn(options.ledgerSize, DEFAULT_LEDGER_SIZE, MIN_LEDGER_SIZE, MAX_LEDGER_SIZE)
  if (size.clamped) warnings.push(`ledgerSize portato a ${size.value}`)

  const file = typeof options.rulesFile === 'string' ? options.rulesFile.trim() : ''
  return {
    config: {
      mode,
      rulesFile: file === '' ? null : file,
      askTimeoutSeconds: timeout.value,
      ledgerSize: size.value,
      headlessPolicy: options.headlessPolicy === 'allow' ? 'allow' : 'deny',
      statusLine: options.statusLine !== false,
      toasts: options.toasts !== false,
      extraRoots: stringList(options.extraRoots).slice(0, 16),
      maxArgChars: DEFAULT_MAX_ARG_CHARS,
    },
    warnings,
  }
}
