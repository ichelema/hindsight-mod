import type { ClockPort, HttpPort } from '../ports/ports'
import type { Config } from './config'
import { fetchWithin } from './http'
import { isObject } from './recall-filter'
import type { GateOutcome } from './retain-gate'

// Jev (spec/retain/spec.md §9): conferma di un retain del gate con il client TypeSafe, soglia dell'ADR 0015.

const URL = 'https://api.typesafe.ai/v1/systemone'
const MODEL = 'jev-latest'

export const JEV_STATE_NOTE =
  "A window of a conversation between a developer and the Claude Code coding assistant (may be in Italian). It is being considered for storage in the assistant's long-term memory, to be recalled in future sessions."

// Le 10 domande nell'ordine di costanti.JEV_QUESTIONS dei vettori: l'ordine decide anche quale chiave non valida dà l'errore.
export const JEV_QUESTIONS = {
  core: 'Could the information in this window avoid work, mistakes or repeated analysis in a FUTURE session, if stored in long-term memory? Answer yes only for durable, verified knowledge.',
  durable_decision: 'Does the window state a decision or convention together with its rationale, settled by the end of the window?',
  root_cause_or_workaround: 'Does the window identify a root cause or a workaround that was confirmed to work?',
  environment_constraint: "Does the window reveal a non-obvious constraint or quirk of the user's environment, tools or versions?",
  convention_or_preference: 'Does the user explicitly state a preference or a rule about how the assistant should work?',
  discarded_approach: 'Does the window show an approach that was tried and discarded, together with the reason it failed?',
  ephemeral: 'Is the window only ephemeral material: routine task execution, command output, intermediate attempts or work still in progress, with no lasting lesson?',
  repo_recoverable: 'Is everything durable in the window easily recoverable by reading the repository, the code or the git history?',
  open_question: 'Does the window end with an open question to the user, a proposed plan awaiting approval, or work that is not yet concluded?',
  unverified: 'Is the main claim of the window a hypothesis or a fix that was not confirmed by evidence (test, command result, or the user) within the window?',
} as const
type Key = keyof typeof JEV_QUESTIONS

export type JevConfig = Pick<Config, 'typesafe_api_key' | 'retain_jev_enabled' | 'retain_jev_threshold' | 'retain_jev_timeout'>
// L'esito del gate dopo Jev. Senza una risposta valida di Jev: jev_score null e jev_probs vuoto; jev_latency_ms è
// quello di fetchWithin, null senza richiesta.
export type Judged = GateOutcome & { jev_score: number | null; jev_probs: Record<string, number>; jev_latency_ms: number | null }
type JevReply = { error: string; latency_ms: number | null } | { error: null; probs: Record<string, number>; latency_ms: number }

// Corpo non JSON o non oggetto → json; answers non oggetto → format: answers; la prima chiave senza un noul numero tra
// 0 e 1 → format: <chiave> (decisione 1 dell'utente su ICH-255). typeof esclude i booleani.
function probs(text: string): Record<string, number> | string {
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return 'json'
  }
  if (!isObject(body)) return 'json'
  const { answers } = body
  if (!isObject(answers)) return 'format: answers'
  const out: Record<string, number> = {}
  for (const k of Object.keys(JEV_QUESTIONS)) {
    const a = answers[k]
    const p = isObject(a) ? a.noul : undefined
    if (typeof p !== 'number' || !(p >= 0 && p <= 1)) return `format: ${k}`
    out[k] = p
  }
  return out
}

// F1 del §9 sulle probabilità già controllate: ci sono tutte e 10.
function f1(probs: Record<string, number>): number {
  const p = (k: Key) => probs[k] ?? 0
  return Math.max(p('root_cause_or_workaround'), p('discarded_approach'), p('environment_constraint')) * (1 - p('ephemeral')) * (1 - p('repo_recoverable'))
}

// La finestra va a Jev intera (§9), senza il taglio del gate. Non lancia mai: ogni errore è un esito con error.
async function askJev(ports: { http: HttpPort; clock: ClockPort }, cfg: JevConfig, content: string): Promise<JevReply> {
  const key = cfg.typesafe_api_key.trim()
  if (key === '') return { error: 'missing_key', latency_ms: null }
  const body = {
    model: MODEL,
    state: { about: JEV_STATE_NOTE, window: content },
    questions: Object.fromEntries(Object.entries(JEV_QUESTIONS).map(([k, q]) => [k, { type: 'noul', instructions: q }])),
  }
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  const r = await fetchWithin(ports.http, ports.clock, URL, { method: 'POST', headers, body: JSON.stringify(body) }, cfg.retain_jev_timeout * 1000)
  if (!r.ok) return { error: r.kind === 'http' ? `http ${r.status}` : r.kind, latency_ms: r.ms }
  const p = probs(r.text)
  return typeof p === 'string' ? { error: p, latency_ms: r.ms } : { error: null, probs: p, latency_ms: r.ms }
}

// Jev parte solo su un retain del gate, con retain_jev_enabled. Un errore di Jev vale come un errore del gate (skip con
// gate_error); F1 strettamente minore della soglia dà skip con jev_rejected. Il resto del verdetto del gate resta.
export async function confirmWithJev(ports: { http: HttpPort; clock: ClockPort }, cfg: JevConfig, content: string, gate: GateOutcome): Promise<Judged> {
  const none = { jev_score: null, jev_probs: {}, jev_latency_ms: null }
  if (gate.action !== 'retain' || !cfg.retain_jev_enabled) return { ...gate, ...none }
  const j = await askJev(ports, cfg, content)
  if (j.error !== null) return { ...gate, action: 'skip', reason: 'gate_error', error: `jev: ${j.error}`, ...none, jev_latency_ms: j.latency_ms }
  const score = f1(j.probs)
  const out: Judged = { ...gate, jev_score: score, jev_probs: j.probs, jev_latency_ms: j.latency_ms }
  return score < cfg.retain_jev_threshold ? { ...out, action: 'skip', reason: 'jev_rejected' } : out
}
