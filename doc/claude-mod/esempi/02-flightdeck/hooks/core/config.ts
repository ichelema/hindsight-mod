// Lettura difensiva delle opzioni (userConfig).
//
// Il motore valida già le opzioni contro plugin.json prima di chiamare
// register(on, options); qui si rifanno comunque i conti per tre motivi:
//  1. i test possono passare valori qualunque;
//  2. `options` è tipizzato come union larga (string | number | boolean | string[]);
//  3. una funzione pura con un valore predefinito per ogni campo non fa mai
//     fallire il caricamento del modulo.

export type DetailLevel = 'none' | 'summary' | 'full'

export type Config = {
  exportPath: string
  ringSize: number
  refreshMs: number
  detail: DetailLevel
  showBand: boolean
  trackSteps: boolean
  exportOnEnd: boolean
}

export const DEFAULT_EXPORT_PATH = '.claude/flightdeck/snapshot-{stamp}.json'

type Raw = Readonly<Record<string, unknown>>

const asNumber = (value: unknown, fallback: number, min: number, max: number): number => {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

const asBool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback)

export function readConfig(options: Raw): Config {
  const detail = options.detail
  return {
    exportPath: typeof options.exportPath === 'string' && options.exportPath.trim() !== '' ? options.exportPath : DEFAULT_EXPORT_PATH,
    ringSize: Math.round(asNumber(options.ringSize, 300, 50, 1000)),
    // Il timer lavora in millisecondi: 1 s è il minimo, perché ui.invalidate
    // è comunque limitato a 10 ridisegni al secondo.
    refreshMs: Math.round(asNumber(options.refreshSeconds, 2, 1, 30) * 1000),
    detail: detail === 'none' || detail === 'full' ? detail : 'summary',
    showBand: asBool(options.showBand, true),
    trackSteps: asBool(options.trackSteps, true),
    exportOnEnd: asBool(options.exportOnEnd, false),
  }
}
