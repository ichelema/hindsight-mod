import type { ClockPort, HttpPort, RetainUiPort, SessionPort, SessionRow } from '../ports/ports'
import { resolveBanks } from './banks'
import type { Config } from './config'
import { cp } from './knowledge-page'
import { isObject } from './recall-filter'
import { candidateQuery, findCandidates } from './retain-candidates'
import { askGate } from './retain-gate'
import { confirmWithJev, type Judged } from './retain-jev'
import { eventLog, saveMemory } from './retain-post'
import { askToInvalidate, askToSave } from './retain-questions'
import { retainWindow, type Window } from './retain-window'
import type { SessionState, StoreFailure } from './session-state'

// Retain a fine turno (spec/retain/spec.md §3, §6, §16): la parte veloce (salto dei turni interrotti, finestra,
// contatore) gira prima di next(e); il lavoro staccato (candidati, gate, Jev, consenso, POST e domande, §7–§12) dopo,
// senza attesa.

export type RetainEvent = {
  name: 'retain_skip' | 'retain_error' | 'retain_gate' | 'retain' | 'retain_result' | 'retain_question' | 'retain_consent' | 'invalidate_question' | 'invalidate_consent' | 'invalidate_skip'
  fields: Record<string, unknown>
}
// state: lo stato della sessione, assente se la scheda non è nello store; log: una porta che non lancia, in ordine.
export type RetainPorts = {
  messages: () => Promise<readonly SessionRow[]>
  state: Pick<SessionState, 'update'> | undefined
  log: (ev: RetainEvent) => void
}
// notArrived: una POST del salvataggio non arrivata al server (recordRetainNotArrived del failcheck, §11); non lancia.
// state scrive anche le domande (§12); id: un id unico per una domanda.
export type GatePorts = {
  http: HttpPort
  clock: ClockPort
  session: SessionPort
  state: Pick<SessionState, 'update' | 'set'> | undefined
  ui: RetainUiPort
  log: (ev: RetainEvent) => void
  notArrived: (msg: string) => void
  id: () => string
}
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

export type Log = (name: RetainEvent['name'], fields: Record<string, unknown>) => void

// Lavoro staccato (§3, dopo next(e)): bank, candidati (§7), gate (§8), Jev (§9), decisione del consenso (§10), evento
// retain_gate (§16), poi l'esito. Con la chiave vuota i candidati si chiedono lo stesso (decisione A4 di ICH-254). Un
// errore del gate o di Jev passa dal contatore (§6, §10 punto 1); uno skip dà retain_skip con gate_<reason> (§10 punto
// 2); save fa la POST (§11) con il bank di scrittura risolto qui; drop e no_ui danno retain_skip; ask scrive la domanda
// di salvataggio (§12) in live, in shadow nient'altro. Poi le memorie smentite (§10 punto 5), anche dopo uno skip: keep
// e no_ui danno invalidate_skip, ask scrive la domanda di ritiro in live, dopo quella di salvataggio; niente dopo un
// errore del gate o una POST diretta fallita. Ogni errore imprevisto dà retain_error con where gate. Non lancia mai,
// nemmeno con un log che lancia.
export async function retainGate(ports: GatePorts, cfg: Config, sessionId: string, window: RetainGate): Promise<void> {
  const mode = cfg.retain_mode
  if (mode === 'off') return
  const log = eventLog(ports.log, sessionId, mode)
  const { http, clock } = ports
  try {
    const banks = await resolveBanks(cfg, ports.session)
    const candidates = await findCandidates({ http, clock }, cfg, banks.recall_banks, candidateQuery(window.turns))
    const g = await askGate({ http, clock }, cfg, window.content, candidates.map(c => c.text))
    const v = await confirmWithJev({ http, clock }, cfg, window.content, g)
    // available() si chiede al massimo una volta, per il salvataggio e per il ritiro. Una porta che rifiuta o che lancia
    // vale come UI assente: la domanda salta con no_ui e il resto del gate prosegue, anche un salvataggio già deciso.
    let ui: Promise<boolean> | undefined
    const available = () => (ui ??= (async () => ports.ui.available())().catch(() => false))
    const d = await decide(available, cfg, v)
    // I candidati smentiti con un id, nell'ordine del gate.
    const contradicted = v.error !== null ? [] : v.contradicted.flatMap(i => candidates[i] ?? []).filter(c => c.id !== '')
    const invalidate = contradicted.length === 0 ? undefined : cfg.consent_invalidate_contradicted === 'keep' ? 'keep' : (await available()) ? 'ask' : 'no_ui'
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
      decision: d,
      ...(invalidate === undefined ? {} : { invalidate }),
    })
    if (v.error !== null) return await gateError(ports, cfg, sessionId, v.error, log)
    // Il createdAt della domanda di salvataggio scritta in questo turno: la domanda di ritiro prende lo stesso.
    let savedAt: string | undefined
    if (d === 'skip') log('retain_skip', { reason: `gate_${v.reason}` })
    else if (d === 'no_ui') log('retain_skip', { reason: 'no_ui' })
    else if (d === 'drop') log('retain_skip', { reason: 'consent_drop' })
    else if (d === 'save') {
      // Una POST fallita non chiede il ritiro: la memoria nuova non c'è.
      if (!(await saveMemory(ports, cfg, sessionId, window, v, banks, log))) return
    } else if (d === 'ask' && mode === 'live') savedAt = await askToSave(ports, cfg, sessionId, window, v, banks, log)
    if (invalidate === 'keep' || invalidate === 'no_ui') log('invalidate_skip', { reason: invalidate })
    else if (invalidate === 'ask' && mode === 'live') await askToInvalidate(ports, cfg, sessionId, v.contradiction_reason, contradicted, banks, log, savedAt)
  } catch (e) {
    log('retain_error', { error: message(e), where: 'gate' })
  }
}

// Decisione del §10: sicura = retain con context (il gate lo ha già ripulito), incerta = uncertain o retain senza
// context. available() si chiede solo per una domanda; la stessa decisione in live e in shadow.
async function decide(available: () => Promise<boolean>, cfg: Config, v: Judged): Promise<'error' | 'skip' | 'save' | 'ask' | 'drop' | 'no_ui'> {
  if (v.error !== null) return 'error'
  if (v.action === 'skip') return 'skip'
  const choice = v.action === 'retain' && v.context !== '' ? cfg.consent_retain_sure : cfg.consent_retain_uncertain
  return choice === 'ask' && !(await available()) ? 'no_ui' : choice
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
