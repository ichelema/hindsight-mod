import type { ClockPort, HttpPort, RetainUiPort, SessionPort, SessionRow } from '../ports/ports'
import { resolveBanks } from './banks'
import type { Config } from './config'
import { cp } from './knowledge-page'
import { isObject } from './recall-filter'
import { candidateQuery, findCandidates } from './retain-candidates'
import { askGate } from './retain-gate'
import { confirmWithJev } from './retain-jev'
import { retainWindow, type Window } from './retain-window'
import type { SessionState, StoreFailure } from './session-state'

// Retain a fine turno (spec/retain/spec.md §3, §6, §16): la parte veloce (salto dei turni interrotti, finestra,
// contatore) gira prima di next(e); il lavoro staccato (candidati, gate e Jev, §7–§9) dopo, senza attesa.

export type RetainEvent = { name: 'retain_skip' | 'retain_error' | 'retain_gate'; fields: Record<string, unknown> }
// state: lo stato della sessione, assente se la scheda non è nello store; log: una porta che non lancia, in ordine.
export type RetainPorts = {
  messages: () => Promise<readonly SessionRow[]>
  state: Pick<SessionState, 'update'> | undefined
  log: (ev: RetainEvent) => void
}
export type GatePorts = { http: HttpPort; clock: ClockPort; session: SessionPort; state: RetainPorts['state']; ui: RetainUiPort; log: (ev: RetainEvent) => void }
export type Counter = { count: number; gateErrorNotified: boolean }
// La finestra che va al gate.
export type RetainGate = Extract<Window, { content: string }>

const COUNTER = 'retain'
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

// Un valore assente o non valido vale zero, come il file avvelenato di oggi (§6).
export function counterOf(v: unknown): Counter {
  if (!isObject(v)) return { count: 0, gateErrorNotified: false }
  const { count, gateErrorNotified } = v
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
    error('turn', message(e))
    return null
  }
}

// Senza stato (scheda non scritta) il contatore non si salva: la mod decide con il valore calcolato e lo dice.
function count(state: RetainPorts['state'], sessionId: string, next: (prev: unknown) => Counter): Promise<{ value: Counter; errors: StoreFailure[] }> {
  if (state) return state.update(COUNTER, next)
  return Promise.resolve({ value: next(undefined), errors: [{ op: 'set', key: `s:${sessionId}:${COUNTER}`, error: 'no session state' }] })
}

const round2 = (x: number) => Math.round(x * 100) / 100
const notice = (error: string) =>
  `Hindsight: retain automatico non eseguito — errore tecnico del gate (${error}). Nessuna memoria salvata per questa finestra; il prossimo turno riprova.`

type Log = (name: RetainEvent['name'], fields: Record<string, unknown>) => void

// Lavoro staccato (§3, dopo next(e)): bank di lettura, candidati (§7), gate (§8), Jev (§9), evento retain_gate (§16).
// Con la chiave vuota i candidati si chiedono lo stesso (decisione A4 di ICH-254). Un errore del gate o di Jev passa dal
// contatore (§6, §10 punto 1); uno skip dà retain_skip con gate_<reason> (§10 punto 2). Ogni errore imprevisto dà
// retain_error con where gate. Non lancia mai, nemmeno con un log che lancia.
export async function retainGate(ports: GatePorts, cfg: Config, sessionId: string, window: RetainGate): Promise<void> {
  const mode = cfg.retain_mode
  if (mode === 'off') return
  const head = { session: sessionId.slice(0, 8), mode }
  const log: Log = (name, fields) => {
    try {
      ports.log({ name, fields: { ...head, ...fields } })
    } catch {
      // un log rotto non fa rifiutare il lavoro staccato
    }
  }
  const { http, clock } = ports
  try {
    const banks = await resolveBanks(cfg, ports.session)
    const candidates = await findCandidates({ http, clock }, cfg, banks.recall_banks, candidateQuery(window.turns))
    const g = await askGate({ http, clock }, cfg, window.content, candidates.map(c => c.text))
    const v = await confirmWithJev({ http, clock }, cfg, window.content, g)
    log('retain_gate', {
      action: v.action,
      reason: v.reason,
      duplicates: v.duplicate_of.length,
      latency_ms: v.latency_ms,
      jev_score: v.jev_score === null ? null : round2(v.jev_score),
      jev_probs: Object.fromEntries(Object.entries(v.jev_probs).map(([k, p]) => [k, round2(p)])),
      jev_latency_ms: v.jev_latency_ms,
      error: v.error,
      preview: cp(v.preview).slice(0, 300).join(''),
      candidates: candidates.length,
      // save, ask, drop e no_ui li decide il consenso con ICH-256: fino ad allora null (decisione 5 dell'utente su ICH-255).
      decision: v.error !== null ? 'error' : v.action === 'skip' ? 'skip' : null,
    })
    if (v.error !== null) await gateError(ports, cfg, sessionId, v.error, log)
    else if (v.action === 'skip') log('retain_skip', { reason: `gate_${v.reason}` })
  } catch (e) {
    log('retain_error', { error: message(e), where: 'gate' })
  }
}

// Errore del gate o di Jev (§6): il contatore torna indietro di uno, così la valutazione dopo rivede 3 dei 4 turni, e il
// primo errore della sessione dà l'avviso (§14). In shadow stesse scritture e nessuna riga: notified dice cosa farebbe
// live. La chiave si scrive anche con N = 1, per l'avviso una volta per sessione (decisioni 2–4 dell'utente su ICH-255).
async function gateError(ports: GatePorts, cfg: Config, sessionId: string, error: string, log: Log) {
  // update chiama il calcolo una volta sola, anche quando la lettura o la scrittura falliscono.
  const first = { notified: false }
  const { errors } = await count(ports.state, sessionId, prev => {
    const c = counterOf(prev)
    first.notified = !c.gateErrorNotified
    return { count: Math.max(0, c.count - 1), gateErrorNotified: true }
  })
  for (const f of errors) log('retain_error', { error: `${f.op} ${f.key}: ${f.error}`, where: 'counter' })
  if (first.notified && cfg.retain_mode === 'live')
    try {
      ports.ui.log(notice(error))
    } catch (e) {
      log('retain_error', { error: message(e), where: 'notice' })
    }
  log('retain_skip', { reason: 'gate_error', error, notified: first.notified })
}
