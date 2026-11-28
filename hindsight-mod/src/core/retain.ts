import type { SessionRow } from '../ports/ports'
import type { Config } from './config'
import { retainWindow, type Window } from './retain-window'
import type { SessionState, StoreFailure } from './session-state'

// Parte veloce del retain a fine turno (spec/retain/spec.md §3, §6, §16): salto dei turni interrotti, finestra,
// contatore. Gira prima di next(e); il lavoro staccato (candidati, gate) arriva con ICH-254.

export type RetainEvent = { name: 'retain_skip' | 'retain_error'; fields: Record<string, unknown> }
// state: lo stato della sessione, assente se la scheda non è nello store; log: una porta che non lancia, in ordine.
export type RetainPorts = {
  messages: () => Promise<readonly SessionRow[]>
  state: Pick<SessionState, 'update'> | undefined
  log: (ev: RetainEvent) => void
}
export type Counter = { count: number; gateErrorNotified: boolean }
// La finestra che va al gate.
export type RetainGate = Extract<Window, { content: string }>

export const COUNTER = 'retain'

// Un valore assente o non valido vale zero, come il file avvelenato di oggi (§6).
export function counterOf(v: unknown): Counter {
  if (typeof v !== 'object' || v === null) return { count: 0, gateErrorNotified: false }
  const { count, gateErrorNotified } = v as Partial<Record<keyof Counter, unknown>>
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) return { count: 0, gateErrorNotified: false }
  return { count, gateErrorNotified: gateErrorNotified === true }
}

// Restituisce la finestra quando il contatore fa partire il gate, altrimenti null. Non lancia mai: un errore diventa
// retain_error. Con off non fa niente, nemmeno il log.
export async function retainTurn(ports: RetainPorts, cfg: Config, sessionId: string, turn: { isAborted: boolean }): Promise<RetainGate | null> {
  const mode = cfg.retain_mode
  if (mode === 'off') return null
  const head = { session: sessionId.slice(0, 8), mode }
  const skip = (reason: string) => (ports.log({ name: 'retain_skip', fields: { ...head, reason } }), null)
  const error = (where: string, error: string) => ports.log({ name: 'retain_error', fields: { ...head, error, where } })
  try {
    if (turn.isAborted) return skip('turn_incomplete')
    const window = retainWindow(await ports.messages(), cfg)
    if (window.skip !== undefined) return skip(window.skip)
    const n = cfg.retain_every_n_turns
    // Con N = 1 il gate parte sempre e il contatore non cambia: niente da leggere né da scrivere.
    if (n === 1) return window
    const { value, errors } = await count(ports.state, sessionId, prev => {
      const c = counterOf(prev)
      return { ...c, count: c.count + 1 }
    })
    for (const f of errors) error('counter', `${f.op} ${f.key}: ${f.error}`)
    return value.count % n === 0 ? window : skip('throttling')
  } catch (e) {
    error('turn', e instanceof Error ? e.message : String(e))
    return null
  }
}

// Senza stato (scheda non scritta) il contatore non si salva: la mod decide con il valore calcolato e lo dice.
function count(state: RetainPorts['state'], sessionId: string, next: (prev: unknown) => Counter): Promise<{ value: Counter; errors: StoreFailure[] }> {
  if (state) return state.update(COUNTER, next)
  return Promise.resolve({ value: next(undefined), errors: [{ op: 'set', key: `s:${sessionId}:${COUNTER}`, error: 'no session state' }] })
}
