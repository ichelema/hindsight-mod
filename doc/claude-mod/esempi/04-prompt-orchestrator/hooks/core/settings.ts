// Impostazioni: da `options` (userConfig) a un oggetto tipato e validato.
//
// Perche' non fidarsi di `options` cosi' com'e': il motore valida i valori
// dichiarati nel manifest, ma il modulo deve comunque reggere un tipo sbagliato
// (settings scritto a mano), un campo mancante e un'evoluzione futura del
// manifest. Ogni anomalia diventa un `issue` leggibile (mostrato da /macro stats)
// e il valore torna al default: il plugin non si rompe mai per una configurazione.
//
// Un cambio da /config ricarica il modulo con `options` nuove (le impostazioni
// sono fissate per l'attivazione): qui non serve nessun "watcher".

import type { Limits } from './expander'
import { fnv1a } from './text'

export type Mode = 'off' | 'append' | 'replace' | 'strip'
export const MODES: readonly Mode[] = ['off', 'append', 'replace', 'strip']

export type Settings = {
  mode: Mode
  conventionsFile: string
  conventionsMaxChars: number
  macrosDir: string
  expandPrompts: boolean
  maxDepth: number
  maxExpansions: number
  maxOutputChars: number
  maxFiles: number
  maxFileChars: number
  showSummary: boolean
  autocomplete: boolean
  guardMentions: boolean
}

export const DEFAULTS: Settings = {
  mode: 'append',
  conventionsFile: 'CONVENTIONS.md',
  conventionsMaxChars: 8000,
  macrosDir: '.claude/macros',
  expandPrompts: true,
  maxDepth: 3,
  maxExpansions: 40,
  maxOutputChars: 40000,
  maxFiles: 5,
  maxFileChars: 20000,
  showSummary: true,
  autocomplete: true,
  guardMentions: true,
}

/** Limiti numerici: devono restare allineati a min/max del manifest (plugin.json). */
const NUMBER_RANGES: Record<
  'conventionsMaxChars' | 'maxDepth' | 'maxExpansions' | 'maxOutputChars' | 'maxFiles' | 'maxFileChars',
  readonly [min: number, max: number]
> = {
  conventionsMaxChars: [500, 60000],
  maxDepth: [1, 8],
  maxExpansions: [1, 500],
  maxOutputChars: [1000, 150000],
  maxFiles: [0, 20],
  maxFileChars: [500, 80000],
}

export type ReadSettings = { settings: Settings; issues: string[] }

type Raw = Readonly<Record<string, unknown>>

export function readSettings(raw: Raw): ReadSettings {
  const issues: string[] = []
  const out: Settings = { ...DEFAULTS }

  const mode = raw.mode
  if (mode !== undefined) {
    if (typeof mode === 'string' && (MODES as readonly string[]).includes(mode)) out.mode = mode as Mode
    else issues.push(`mode: valore non valido (${describe(mode)}), uso "${DEFAULTS.mode}"`)
  }

  for (const key of ['conventionsFile', 'macrosDir'] as const) {
    const v = raw[key]
    if (v === undefined) continue
    if (typeof v === 'string' && v.trim() !== '') out[key] = v.trim()
    else issues.push(`${key}: serve un percorso non vuoto, uso "${DEFAULTS[key]}"`)
  }

  for (const key of ['expandPrompts', 'showSummary', 'autocomplete', 'guardMentions'] as const) {
    const v = raw[key]
    if (v === undefined) continue
    if (typeof v === 'boolean') out[key] = v
    else issues.push(`${key}: serve true o false (${describe(v)}), uso ${DEFAULTS[key]}`)
  }

  for (const key of Object.keys(NUMBER_RANGES) as (keyof typeof NUMBER_RANGES)[]) {
    const v = raw[key]
    if (v === undefined) continue
    const [min, max] = NUMBER_RANGES[key]
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      issues.push(`${key}: serve un numero (${describe(v)}), uso ${DEFAULTS[key]}`)
    } else {
      const clamped = Math.min(max, Math.max(min, Math.trunc(v)))
      if (clamped !== v) issues.push(`${key}: ${v} fuori da ${min}..${max}, uso ${clamped}`)
      out[key] = clamped
    }
  }
  return { settings: out, issues }
}

function describe(v: unknown): string {
  const s = typeof v === 'string' ? JSON.stringify(v.slice(0, 40)) : String(v)
  return s.length > 50 ? s.slice(0, 49) + '…' : s
}

/**
 * Impronta delle sole impostazioni che cambiano il TESTO della sezione di
 * convenzioni. Sta nella cache: se cambia (dopo un /config che ricarica il
 * modulo) la cache non vale piu' anche se il file non e' stato toccato.
 */
export function conventionsKey(s: Settings): string {
  return fnv1a(`${s.conventionsFile}\u0000${s.conventionsMaxChars}`)
}

/** I limiti di espansione, nella forma che si aspetta l'espansore. */
export function limitsOf(s: Settings): Limits {
  return {
    maxDepth: s.maxDepth,
    maxExpansions: s.maxExpansions,
    maxOutputChars: s.maxOutputChars,
    maxFiles: s.maxFiles,
    maxFileChars: s.maxFileChars,
    maxInputChars: 100_000,
    maxTokens: 200,
  }
}
