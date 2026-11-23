// Il provider c'è? È compatibile? Questa mod funziona anche senza, quindi lo stato del provider è un dato
// di prima classe e la sua scoperta (`probe`) sta qui, pura: l'adattatore fa solo la chiamata a `$.vault.info`.
import { SUPPORTED_API_MAJOR } from './constants'

export type ProviderState =
  | { kind: 'unknown' }
  | { kind: 'ready'; apiVersion: string }
  /** Il noun `$.vault` non esiste: il plugin provider non è caricato. */
  | { kind: 'absent' }
  /** Il noun c'è ma parla un contratto di un'altra major. */
  | { kind: 'incompatible'; apiVersion: string }
  /** Il noun c'è ma `info` ha fallito (una policy lo rifiuta, lo store è guasto...). */
  | { kind: 'unavailable'; message: string }

export function majorOf(version: unknown): number | undefined {
  if (typeof version !== 'string') return undefined
  const match = /^(\d+)\.\d+\.\d+/.exec(version)
  return match === null ? undefined : Number(match[1])
}

/**
 * Chiamare un noun che non c'è fa lanciare un TypeError del motore JavaScript
 * (`undefined is not an object (evaluating '$.vault.info')`, o `Cannot read properties of undefined`).
 * Il testo cambia da un motore all'altro: si riconosce il tipo dell'errore e che nomini `undefined`.
 * Un rifiuto di una mod di policy (`{ deny }`) è un Error normale e finisce in `unavailable`.
 */
export function isMissingNounError(error: unknown): boolean {
  return error instanceof TypeError && /undefined|not an object|not a function/i.test(error.message)
}

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export type Probe = { info: { apiVersion?: unknown } } | { error: unknown }

export function classifyProbe(probe: Probe): ProviderState {
  if ('error' in probe) {
    return isMissingNounError(probe.error)
      ? { kind: 'absent' }
      : { kind: 'unavailable', message: describeError(probe.error) }
  }
  const apiVersion = probe.info.apiVersion
  return majorOf(apiVersion) === SUPPORTED_API_MAJOR
    ? { kind: 'ready', apiVersion: String(apiVersion) }
    : { kind: 'incompatible', apiVersion: typeof apiVersion === 'string' ? apiVersion : '?' }
}

export const isReady = (state: ProviderState): boolean => state.kind === 'ready'

export function describeProvider(state: ProviderState): string {
  switch (state.kind) {
    case 'unknown':
      return 'provider non ancora verificato'
    case 'ready':
      return `vault-provider pronto (API ${state.apiVersion})`
    case 'absent':
      return 'vault-provider NON caricato: $.vault non esiste, gli strumenti girano senza cache'
    case 'incompatible':
      return `vault-provider con API ${state.apiVersion}, incompatibile (serve la ${SUPPORTED_API_MAJOR}.x): cache disattivata`
    case 'unavailable':
      return `vault-provider non risponde (${state.message}): cache disattivata`
  }
}
