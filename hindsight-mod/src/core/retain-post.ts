import type { SessionPort } from '../ports/ports'
import { type Banks, bankEvent, bankUrl, hideSlug, REDACTED } from './banks'
import type { Config } from './config'
import { type BodyOf, callHindsight } from './hindsight'
import { cp, squeeze, strip } from './knowledge-page'
import { isObject } from './recall-filter'
import { redact } from './redact'
import type { GatePorts, Log, RetainEvent, RetainGate } from './retain'
import type { Judged } from './retain-jev'

// POST del salvataggio (spec/retain/spec.md §11, §16): item di Hindsight, evento retain prima della POST, poi
// retain_result o retain_error. In shadow solo l'evento retain. Qui stanno anche la lettura e la PATCH del ritiro (§13).

type PostPorts = Pick<GatePorts, 'http' | 'clock' | 'session' | 'notArrived'>
type PostConfig = Pick<Config, 'api_base' | 'core_bank' | 'retain_mode'>

const TIMEOUT_MS = 10_000
export const clip = (s: string) => cp(s).slice(0, 300).join('')

// Un testo per il log senza lo slug che bankEvent nasconde (§16), redatto. Le due redazioni si disturbano: la maschera
// dello slug può togliere la chiave che fa riconoscere un segreto, e redact può togliere solo un pezzo dello slug. Se i
// due ordini danno lo stesso testo, quel testo non ha né lo slug né il segreto; altrimenti solo il segnaposto. Lo slug
// si cerca anche con gli spazi compressi (il gate comprime il motivo, la proposta il context) e nella forma redatta,
// perché il context del gate e della proposta nasce già redatto (ADR 0034). Se dopo la maschera resta un pezzo dello
// slug di almeno SLUG_PIECE code point di fila, redact ha cambiato lo slug in un modo che nessuna forma ritrova, e quel
// pezzo può essere la credenziale: nel log va solo il segnaposto (review di ICH-633).
export function hideInLog(text: string, slug: string): string {
  const slugs = [slug, squeeze(slug)].flatMap(s => [s, redact(s)]).filter(s => s !== '')
  const slugFirst = redact(hideSlug(text, ...slugs))
  const secretFirst = hideSlug(redact(text), ...slugs)
  const shown = slugFirst === secretFirst ? slugFirst : REDACTED
  return [slug, squeeze(slug)].some(s => hasPiece(shown, s)) ? REDACTED : shown
}

const SLUG_PIECE = 8
function hasPiece(text: string, slug: string): boolean {
  const c = cp(slug)
  for (let i = 0; i + SLUG_PIECE <= c.length; i++) if (text.includes(c.slice(i, i + SLUG_PIECE).join(''))) return true
  return false
}

// Il log degli eventi del retain (§16), con session e mode in testa: un log che lancia non ferma chi chiama.
export const eventLog =
  (log: (ev: RetainEvent) => void, sessionId: string, mode: Config['retain_mode']): Log =>
  (name, fields) => {
    try {
      log({ name, fields: { session: sessionId.slice(0, 8), mode, ...fields } })
    } catch {
      // un log rotto non ferma il lavoro staccato, la lista delle domande o una risposta
    }
  }

// Il contenuto della finestra (già redatto, §4) senza la guida: lo stesso replay dà lo stesso id (upsert del server).
async function documentId(sessionId: string, content: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content)))
  return `${sessionId}-${Array.from(digest.slice(0, 6), b => b.toString(16).padStart(2, '0')).join('')}`
}

// Item del §11 (MemoryItem), con le chiavi in quest'ordine; lo stesso per la POST e per una domanda (§12).
export type ReadyItem = {
  content: string
  context: string
  tags: string[]
  observation_scopes: string[][]
  timestamp: string
  metadata: Record<string, string>
  document_id: string
}
// La parte dell'item che non chiede niente alla sessione.
export type Draft = Pick<ReadyItem, 'content' | 'tags' | 'observation_scopes' | 'document_id'>

export async function draftItem(cfg: Pick<Config, 'core_bank'>, sessionId: string, window: RetainGate, v: Judged, banks: Banks): Promise<Draft> {
  const claims = v.durable_claims
  const content = claims.length === 0 ? window.content : `${strip([v.preview, '', ...claims.map(c => `- ${c}`)].join('\n'))}\n\n${window.content}`
  const tags = banks.slug ? ['claude-code', `repo:${banks.slug}`] : ['claude-code']
  const observation_scopes = banks.retain_bank === cfg.core_bank ? [['claude-code']] : [tags]
  return { content, tags, observation_scopes, document_id: await documentId(sessionId, window.content) }
}

// metadata con git() e cwd() in parallelo, solo i valori non vuoti. Un cwd che rifiuta toglie solo metadata.cwd.
export async function metadataOf(session: SessionPort, sessionId: string, slug: string | null): Promise<Record<string, string>> {
  const [git, cwd] = await Promise.all([session.git(), session.cwd().catch(() => '')])
  const fields = { source: 'claude-code-hook', cwd, session_id: sessionId, repo: slug ?? '', branch: git.branch, commit: git.commit }
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== ''))
}

export const readyItem = (d: Draft, context: string, timestamp: string, metadata: Record<string, string>): ReadyItem => ({
  content: d.content,
  context,
  tags: d.tags,
  observation_scopes: d.observation_scopes,
  timestamp,
  metadata,
  document_id: d.document_id,
})

// POST di un item pronto sul bank (§11), per il salvataggio diretto e per il Sì a una domanda (§13). Salvata con uno
// stato 2xx, anche con un corpo non JSON (text): il corpo della risposta non conta. Altrimenti il tipo di errore.
export async function postItem(
  ports: Pick<GatePorts, 'http' | 'clock'>,
  url: string,
  item: ReadyItem,
): Promise<{ status: number | undefined; data: unknown } | { status: number | undefined; text: string } | { error: string }> {
  const body: BodyOf<'/memories', 'post'> = { items: [item], async: true }
  const r = await callHindsight(ports.http, ports.clock, { bankUrl: url, method: 'post', path: '/memories', timeoutMs: TIMEOUT_MS, body })
  if (r.ok) return { status: r.status, data: r.data }
  if (r.kind === 'json') return { status: r.status, text: r.text ?? '' }
  return { error: r.kind === 'http' ? `http ${r.status}` : r.kind }
}

// Lettura di una memoria prima del suo ritiro (§13, ADR 0037), con l'id codificato come nella PATCH. Un 404 dice che la
// memoria non c'è più. Il corpo 2xx si controlla (ADR 0018): text stringa e state valid o invalidated, altrimenti
// format: <campo>; un corpo non JSON è json. Gli altri errori come la PATCH. reason: il motivo del ritiro, null se non
// è una stringa.
export async function readMemory(
  ports: Pick<GatePorts, 'http' | 'clock'>,
  url: string,
  id: string,
): Promise<{ text: string; state: 'valid' | 'invalidated'; reason: string | null } | { missing: true } | { error: string }> {
  const r = await callHindsight(ports.http, ports.clock, { bankUrl: url, method: 'get', path: '/memories/{memory_id}', params: { memory_id: id }, timeoutMs: TIMEOUT_MS })
  if (!r.ok) return r.kind === 'http' && r.status === 404 ? { missing: true } : { error: r.kind === 'http' ? `http ${r.status}` : r.kind }
  const { data } = r
  if (!isObject(data) || typeof data.text !== 'string') return { error: 'format: text' }
  if (data.state !== 'valid' && data.state !== 'invalidated') return { error: 'format: state' }
  return { text: data.text, state: data.state, reason: typeof data.invalidation_reason === 'string' ? data.invalidation_reason : null }
}

// PATCH reversibile che ritira una memoria (§13), con l'id codificato come i nomi dei bank. Ritirata con uno stato 2xx,
// anche con un corpo non JSON; altrimenti il tipo di errore.
export async function invalidateMemory(ports: Pick<GatePorts, 'http' | 'clock'>, url: string, id: string, reason: string): Promise<{ error?: string }> {
  const body: BodyOf<'/memories/{memory_id}', 'patch'> = { state: 'invalidated', reason }
  const r = await callHindsight(ports.http, ports.clock, { bankUrl: url, method: 'patch', path: '/memories/{memory_id}', params: { memory_id: id }, timeoutMs: TIMEOUT_MS, body })
  if (r.ok || r.kind === 'json') return {}
  return { error: r.kind === 'http' ? `http ${r.status}` : r.kind }
}

// banks: risolti al gate, una volta sola: il bank di scrittura è quello del momento del gate. Non lancia sulle risposte
// di Hindsight; un'eccezione delle porte la cattura retainGate. Falso solo se la memoria non è arrivata al server: la
// POST è fallita, o l'orologio ha rifiutato prima della POST.
export async function saveMemory(
  ports: PostPorts,
  cfg: PostConfig,
  sessionId: string,
  window: RetainGate,
  v: Judged,
  banks: Banks,
  log: Log,
): Promise<boolean> {
  const draft = await draftItem(cfg, sessionId, window, v, banks)
  const { content, tags, document_id: doc_id } = draft
  const slug = banks.slug

  // Uno slug che bankEvent nasconde può portare credenziali: nel log diventa il segnaposto, nella POST resta vero.
  const shown = bankEvent(banks)
  const hidden = slug !== null && shown.slug !== slug
  log('retain', {
    doc_id,
    bank: shown.retain_bank,
    context: hidden && slug ? hideInLog(v.context, slug) : v.context,
    tags: hidden ? tags.map(t => (t === `repo:${slug}` ? `repo:${REDACTED}` : t)) : tags,
    content_chars: cp(content).length,
    n_turns: window.turns.length,
    prompt: clip(window.turns.find(([role]) => role === 'user')?.[1] ?? ''),
    assistant: clip(window.turns.findLast(([role]) => role === 'assistant')?.[1] ?? ''),
    files: window.files,
    cmds: window.cmds,
  })
  if (cfg.retain_mode !== 'live') return true

  const metadata = await metadataOf(ports.session, sessionId, slug)
  let timestamp: string
  try {
    timestamp = new Date(await ports.clock.now()).toISOString()
  } catch (e) {
    log('retain_error', { doc_id, error: e instanceof Error ? e.message : String(e), where: 'post' })
    return false
  }
  const r = await postItem(ports, bankUrl(cfg.api_base, banks.retain_bank), readyItem(draft, v.context, timestamp, metadata))
  if ('error' in r) {
    log('retain_error', { doc_id, error: r.error, where: 'post' })
    ports.notArrived(`non arrivato al server — ${r.error}`)
    return false
  }
  // Il server ripete bank_id: lo slug nascosto si toglie dalle stringhe prima di serializzare, perché l'escape JSON ne
  // cambierebbe la forma, e nel corpo non JSON anche nella forma codificata dell'URL.
  const mask = (s: string) => (hidden && slug ? hideSlug(s, slug) : s)
  const response = 'text' in r ? mask(r.text) : JSON.stringify(r.data, (_key, value: unknown) => (typeof value === 'string' ? mask(value) : value))
  log('retain_result', { doc_id, status: r.status, response: clip(response) })
  return true
}
