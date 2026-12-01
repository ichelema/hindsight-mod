import { type Banks, bankEvent, bankUrl, encodeBank, REDACTED } from './banks'
import type { Config } from './config'
import { type BodyOf, callHindsight } from './hindsight'
import { cp, strip } from './knowledge-page'
import type { GatePorts, Log, RetainGate } from './retain'
import type { Judged } from './retain-jev'

// POST del salvataggio (spec/retain/spec.md §11, §16): item di Hindsight, evento retain prima della POST, poi
// retain_result o retain_error. In shadow solo l'evento retain.

type PostPorts = Pick<GatePorts, 'http' | 'clock' | 'session' | 'notArrived'>
type PostConfig = Pick<Config, 'api_base' | 'core_bank' | 'retain_mode'>

const TIMEOUT_MS = 10_000
const clip = (s: string) => cp(s).slice(0, 300).join('')

// Il contenuto della finestra (già redatto, §4) senza la guida: lo stesso replay dà lo stesso id (upsert del server).
async function documentId(sessionId: string, content: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content)))
  return `${sessionId}-${Array.from(digest.slice(0, 6), b => b.toString(16).padStart(2, '0')).join('')}`
}

// banks: risolti al gate, una volta sola: il bank di scrittura è quello del momento del gate. Non lancia sulle risposte
// di Hindsight; un'eccezione delle porte la cattura retainGate.
export async function saveMemory(
  ports: PostPorts,
  cfg: PostConfig,
  sessionId: string,
  window: RetainGate,
  v: Judged,
  banks: Banks,
  log: Log,
): Promise<void> {
  const claims = v.durable_claims
  const content = claims.length === 0 ? window.content : `${strip([v.preview, '', ...claims.map(c => `- ${c}`)].join('\n'))}\n\n${window.content}`
  const doc_id = await documentId(sessionId, window.content)
  const slug = banks.slug
  const tags = slug ? ['claude-code', `repo:${slug}`] : ['claude-code']
  const observation_scopes = banks.retain_bank === cfg.core_bank ? [['claude-code']] : [tags]

  // Uno slug che bankEvent nasconde può portare credenziali: nel log diventa il segnaposto, nella POST resta vero.
  const shown = bankEvent(banks)
  const hidden = slug !== null && shown.slug !== slug
  log('retain', {
    doc_id,
    bank: shown.retain_bank,
    context: v.context,
    tags: hidden ? tags.map(t => (t === `repo:${slug}` ? `repo:${REDACTED}` : t)) : tags,
    content_chars: cp(content).length,
    n_turns: window.turns.length,
    prompt: clip(window.turns.find(([role]) => role === 'user')?.[1] ?? ''),
    assistant: clip(window.turns.findLast(([role]) => role === 'assistant')?.[1] ?? ''),
    files: window.files,
    cmds: window.cmds,
  })
  if (cfg.retain_mode !== 'live') return

  // Un cwd che rifiuta toglie solo metadata.cwd.
  const [git, cwd] = await Promise.all([ports.session.git(), ports.session.cwd().catch(() => '')])
  let timestamp: string
  try {
    timestamp = new Date(await ports.clock.now()).toISOString()
  } catch (e) {
    log('retain_error', { doc_id, error: e instanceof Error ? e.message : String(e), where: 'post' })
    return
  }
  const fields = { source: 'claude-code-hook', cwd, session_id: sessionId, repo: slug ?? '', branch: git.branch, commit: git.commit }
  const metadata = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== ''))
  const body: BodyOf<'/memories', 'post'> = {
    items: [{ content, context: v.context, tags, observation_scopes, timestamp, metadata, document_id: doc_id }],
    async: true,
  }
  const r = await callHindsight(ports.http, ports.clock, { bankUrl: bankUrl(cfg.api_base, banks.retain_bank), method: 'post', path: '/memories', timeoutMs: TIMEOUT_MS, body })
  // Un 2xx con un corpo non JSON vale come salvato: il corpo della risposta non conta (§11). Il server ripete bank_id:
  // lo slug nascosto si toglie dalle stringhe prima di serializzare, perché l'escape JSON ne cambierebbe la forma, e nel
  // corpo non JSON anche nella forma codificata dell'URL.
  const mask = (s: string) => (hidden && slug ? s.replaceAll(slug, REDACTED).replaceAll(encodeBank(slug), REDACTED) : s)
  if (r.ok || r.kind === 'json') {
    const response = r.ok ? JSON.stringify(r.data, (_key, value: unknown) => (typeof value === 'string' ? mask(value) : value)) : mask(r.text ?? '')
    log('retain_result', { doc_id, status: r.status, response: clip(response) })
    return
  }
  const error = r.kind === 'http' ? `http ${r.status}` : r.kind
  log('retain_error', { doc_id, error, where: 'post' })
  ports.notArrived(`non arrivato al server — ${error}`)
}
