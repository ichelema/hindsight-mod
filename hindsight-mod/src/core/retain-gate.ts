import type { ClockPort, HttpPort } from '../ports/ports'
import type { Config } from './config'
import { fetchWithin } from './http'
import { cp, squeeze, strip } from './knowledge-page'
import { isObject, oneOf } from './recall-filter'
import { redact } from './redact'

// Gate del retain (spec/retain/spec.md §8): richiesta e validazione di evaluate_retain, client OpenAI dell'ADR 0014.

const URL = 'https://api.openai.com/v1/chat/completions'
const SCHEMA_NAME = 'retain_gate_decision'
const MEMORY_CHARS = 1500

const ACTIONS = ['retain', 'skip', 'uncertain'] as const
// Gli 11 motivi di GATE_REASONS_BY_ACTION, nell'ordine dell'enum dello schema.
const REASONS = [
  'borderline',
  'convention_or_preference',
  'discarded_approach',
  'duplicate',
  'durable_decision',
  'environment_constraint',
  'intermediate_attempt',
  'no_durable_knowledge',
  'repo_recoverable',
  'root_cause_or_workaround',
  'trivial_or_ephemeral',
] as const
const KEYS = ['durable_claims', 'covered_by', 'contradicted', 'contradiction_reason', 'action', 'reason', 'preview', 'context'] as const

// Le chiavi in quest'ordine, uguali a costanti.GATE_SCHEMA dei vettori.
export const GATE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    durable_claims: { type: 'array', items: { type: 'string' }, maxItems: 5 },
    covered_by: { type: 'array', items: { type: 'integer' } },
    contradicted: { type: 'array', items: { type: 'integer' } },
    contradiction_reason: { type: 'string' },
    action: { type: 'string', enum: ACTIONS },
    reason: { type: 'string', enum: REASONS },
    preview: { type: 'string' },
    context: { type: 'string' },
  },
  required: KEYS,
}

export const GATE_PROMPT = `You decide whether a Claude Code session window deserves to be persisted to Hindsight long-term memory.

Choose action "retain" ONLY if the window contains durable, verified knowledge likely useful in future sessions: decisions or conventions with their rationale, domain rules, non-obvious constraints, root causes and workarounds, relevant discarded approaches, environment quirks.

Choose action "skip" for: temporary or trivial information, anything easily recoverable from the repository or git history, ordinary command output, intermediate attempts, work still in progress with no conclusion, or content whose durable part is already covered by the existing memories provided, even when the window wraps it in fresh ephemeral material.

The window may open with a "## Command outcomes" section: Bash commands that failed, with their error, and test result lines. It is evidence, not knowledge. Use it to judge whether a claim made in the conversation is verified: a passing test supports the claim; a failure left unresolved, or one that contradicts the conversation, means the claim is not verified. The section lists only failures and test results, so a command missing from it proves nothing. Never list an outcome line as a durable claim, and never retain a window for its outcomes alone.

Ask yourself: "Could this information avoid work, mistakes or repeated analysis in the future?"

Duplicate and contradiction check — fill these fields BEFORE choosing the action:
- durable_claims: ONE short sentence for EACH distinct durable fact this window states, up to 5, in the same language as the conversation. Never merge two facts into one sentence: split them. List them even when you believe memory already contains them — covered_by is where you say so. Ephemeral material — command output, intermediate attempts, anything recoverable from the repository or git history — is not a durable claim; leave the list empty when the window states none.
- covered_by: indices of the existing memories that, taken together, already cover EVERY claim you listed. Judge substance, not wording: a memory that is phrased differently, is more general, or is written in another language still covers a claim. Extra ephemeral material in the window never prevents coverage. If you listed no durable claim but the window's content is already reflected by the existing memories, set covered_by to the memories that reflect it. Leave it empty when at least one claim is missing from the existing memories, or when no existing memory was provided.
- contradicted: indices of the existing memories that this window proves wrong or outdated: the window states the opposite, a newer value that replaces it, or shows the memory's claim failing. A memory that is only different, narrower, broader or about another subject is NOT contradicted, and a memory listed in covered_by is never contradicted. Leave it empty when in doubt or when no existing memory was provided. Contradicted memories never change the action.
- contradiction_reason: when contradicted is not empty, ONE short sentence, in the same language as the conversation, stating what the window shows instead; otherwise "".

Rules:
1. action "retain": set preview to ONE short self-contained sentence, in the same language as the conversation, stating WHAT gets stored and WHY it matters (favour the why over the what).
2. action "skip": set preview to "".
3. action "uncertain": when the window contains knowledge that WOULD be durable but is not yet confirmed — an unverified hypothesis with concrete value, a provisional decision, conflicting sources — or when retain and skip both seem defensible; set preview to the short summary you would store. Coverage is never borderline: when covered_by is not empty, choose "skip" with reason "duplicate" instead of "uncertain".
4. reason must match the action:
   - action "retain": durable_decision, root_cause_or_workaround, environment_constraint, convention_or_preference, discarded_approach
   - action "skip": trivial_or_ephemeral, repo_recoverable, intermediate_attempt, duplicate, no_durable_knowledge
   - action "uncertain": borderline (the only reason it admits)
5. A covered window is a duplicate: whenever covered_by is not empty the window adds nothing durable, so the verdict is action "skip" with reason "duplicate" — not "repo_recoverable", not "no_durable_knowledge", not "intermediate_attempt". Conversely, never report reason "duplicate" with an empty covered_by.
6. Judge the window as a whole: ONE durable claim that is not already covered is enough to retain, and the ephemeral material around it does not matter. A window whose durable claims are all covered is never retained, however much extra text it contains.
7. context: ONE short line, in the same language as the conversation, describing the technical domain the window is about — subject and project, not an activity and not a bare category (e.g. "architettura del recall automatico Hindsight nel plugin Trinity", NOT "tooling"). Fill it for every action; empty string only if the window has no technical subject.`

export type GateVerdict = {
  action: 'retain' | 'skip' | 'uncertain'
  reason: string
  preview: string
  context: string
  durable_claims: string[]
  covered_by: number[]
  duplicate_of: number[]
  contradicted: number[]
  contradiction_reason: string
}
// Dopo un errore: skip con gate_error, stringhe e liste vuote. latency_ms è quello di fetchWithin, null senza richiesta.
export type GateOutcome = GateVerdict & { error: string | null; latency_ms: number | null }
export type GateConfig = Pick<Config, 'openai_api_key' | 'retain_gate_model' | 'retain_gate_timeout' | 'retain_window_max_chars'>

// Number.isInteger esclude i booleani e accetta 1.0, che JSON.parse non distingue da 1 (§8, Numeri).
const isIndices = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.every(i => Number.isInteger(i) && i >= 0 && i < n) && new Set(v).size === v.length

// Il messaggio user: ultimi `limit` code point del contenuto (già redatto, §4) e i testi dei candidati come li dà
// Hindsight, senza un'altra redazione (decisione A1 dell'utente su ICH-254).
export function gateUser(content: string, limit: number, candidates: readonly string[]): string {
  const memories = candidates.length === 0 ? '(none)' : candidates.map((t, i) => `[${i}] ${cp(t).slice(0, MEMORY_CHARS).join('')}`).join('\n')
  return `## Session window to evaluate\n${cp(content).slice(-limit).join('')}\n\n## Existing memories (duplicate check)\n${memories}`
}

// Il valore di un testo JSON, undefined se il testo non è JSON.
export const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// La prima regola del §8 che fallisce dà format: <campo>; contradicted e contradiction_reason possono mancare.
function verdict(o: Record<string, unknown>, n: number): GateVerdict | string {
  const { action, reason, preview, context, durable_claims, covered_by } = o
  const contradicted = o.contradicted === undefined ? [] : o.contradicted
  const why = o.contradiction_reason === undefined ? '' : o.contradiction_reason
  if (!oneOf(ACTIONS, action)) return 'format: action'
  if (!oneOf(REASONS, reason)) return 'format: reason'
  if (typeof preview !== 'string') return 'format: preview'
  if (typeof context !== 'string') return 'format: context'
  if (action === 'retain' && strip(preview) === '') return 'format: preview'
  if (!Array.isArray(durable_claims) || durable_claims.length > 5 || !durable_claims.every(c => typeof c === 'string')) return 'format: durable_claims'
  if (!isIndices(covered_by, n)) return 'format: covered_by'
  if (!isIndices(contradicted, n)) return 'format: contradicted'
  if (typeof why !== 'string') return 'format: contradiction_reason'
  const extra = Object.keys(o).find(k => !oneOf(KEYS, k))
  if (extra !== undefined) return `format: ${extra}`

  const reasonText = squeeze(why)
  const contra = reasonText === '' ? [] : contradicted.filter(i => !covered_by.includes(i))
  const duplicate_of = action === 'skip' ? [...covered_by] : []
  // Azione e motivo male accoppiati restano come sono: l'azione del modello non cambia mai.
  const r = duplicate_of.length > 0 ? 'duplicate' : action === 'skip' && reason === 'duplicate' ? 'no_durable_knowledge' : reason
  // Il modello può ripetere un segreto dei candidati, che non sono redatti: i testi del modello nascono redatti (ADR
  // 0034), così domanda, UI, log, POST e PATCH hanno lo stesso testo. redact non dà mai un testo vuoto.
  return {
    action,
    reason: r,
    preview: redact(strip(preview)),
    context: redact(strip(context)),
    durable_claims: durable_claims.map(squeeze).filter(c => c !== '').map(redact),
    covered_by,
    duplicate_of,
    contradicted: contra,
    contradiction_reason: contra.length > 0 ? redact(reasonText) : '',
  }
}

// La busta di OpenAI e il content: json per un corpo o un content non JSON, per una busta fuori forma e per un content
// che non è un oggetto (decisione A2).
function decode(text: string): Record<string, unknown> | undefined {
  const d = parseJson(text)
  const choice: unknown = isObject(d) && Array.isArray(d.choices) ? d.choices[0] : undefined
  const message = isObject(choice) ? choice.message : undefined
  const content = isObject(message) ? message.content : undefined
  if (typeof content !== 'string') return undefined
  const o = parseJson(content)
  return isObject(o) ? o : undefined
}

export type OpenAiReply = { ok: true; value: Record<string, unknown>; ms: number } | { ok: false; error: string; ms: number | null }

// Una richiesta al client OpenAI, per il gate e per la proposta del context (§12): chiave vuota → missing_key senza
// richiesta; poi il tipo di errore di fetchWithin o json per la busta. Il content torna come oggetto, da controllare.
// ms è quello di fetchWithin, null senza richiesta. Non lancia mai.
export async function askOpenAi(ports: { http: HttpPort; clock: ClockPort }, cfg: Pick<Config, 'openai_api_key' | 'retain_gate_timeout'>, body: object): Promise<OpenAiReply> {
  const key = cfg.openai_api_key.trim()
  if (key === '') return { ok: false, error: 'missing_key', ms: null }
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  const r = await fetchWithin(ports.http, ports.clock, URL, { method: 'POST', headers, body: JSON.stringify(body) }, cfg.retain_gate_timeout * 1000)
  if (!r.ok) return { ok: false, error: r.kind === 'http' ? `http ${r.status}` : r.kind, ms: r.ms }
  const value = decode(r.text)
  return value ? { ok: true, value, ms: r.ms } : { ok: false, error: 'json', ms: r.ms }
}

const failed = (error: string, latency_ms: number | null): GateOutcome => ({
  action: 'skip',
  reason: 'gate_error',
  preview: '',
  context: '',
  durable_claims: [],
  covered_by: [],
  duplicate_of: [],
  contradicted: [],
  contradiction_reason: '',
  error,
  latency_ms,
})

// Il verdetto del gate sui testi dei candidati. Non lancia mai: ogni errore è un esito con error.
export async function askGate(ports: { http: HttpPort; clock: ClockPort }, cfg: GateConfig, content: string, candidates: readonly string[]): Promise<GateOutcome> {
  const body = {
    model: cfg.retain_gate_model,
    messages: [
      { role: 'system', content: GATE_PROMPT },
      { role: 'user', content: gateUser(content, cfg.retain_window_max_chars, candidates) },
    ],
    response_format: { type: 'json_schema', json_schema: { name: SCHEMA_NAME, schema: GATE_SCHEMA, strict: true } },
  }
  const r = await askOpenAi(ports, cfg, body)
  if (!r.ok) return failed(r.error, r.ms)
  const v = verdict(r.value, candidates.length)
  return typeof v === 'string' ? failed(v, r.ms) : { ...v, error: null, latency_ms: r.ms }
}
