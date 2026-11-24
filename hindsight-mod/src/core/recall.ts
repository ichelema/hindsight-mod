import type { ClockPort, HttpPort, SessionPort } from '../ports/ports'
import { bankEvent, bankUrl, resolveBanks } from './banks'
import type { Config } from './config'
import { type BodyOf, callHindsight, type HindsightEsito } from './hindsight'
import { cp, strip, TRAILER } from './knowledge-page'
import { redact } from './redact'

// Recall (spec/recall/spec.md): un bank di lettura, filtro spento (ICH-246). Fino a ICH-249 live vale come shadow: il
// blocco si prepara ma non entra nel contesto. Più bank di lettura, filtro e domanda arrivano con ICH-247 e ICH-248.

const HEADER = '## Hindsight persistent memory (advisory, source: fresh)\n\n'
const LOG_TEXT_CHARS = 300

export type RecallPorts = { http: HttpPort; clock: ClockPort; session: SessionPort }
export type RecallEvent = { name: 'recall' | 'recall_skip' | 'recall_truncate' | 'recall_error'; fields: Record<string, unknown> }
export type RecallResult = { block: string | null; events: RecallEvent[] }

// Memoria valida del §6: gli altri campi non contano.
type Memory = { text: string; type?: string | null; entities?: string[] | null }

type RecallBody = BodyOf<'/memories/recall', 'post'>

// Payload del §5, come build_recall_payload.
function payload(cfg: Config, query: string, now: number): RecallBody {
  const body: RecallBody = {
    query,
    budget: cfg.recall_budget,
    max_tokens: cfg.recall_max_tokens,
    tags: [...cfg.recall_tags],
    tags_match: cfg.recall_tags_match,
    query_timestamp: new Date(now).toISOString(),
  }
  if (cfg.recall_types.length > 0) body.types = [...cfg.recall_types]
  if (!cfg.recall_include_entities) body.include = { entities: null }
  const floors = { semantic: cfg.recall_min_semantic, keyword: cfg.recall_min_keyword, reranker: cfg.recall_min_reranker, final: cfg.recall_min_final }
  const min = Object.fromEntries(Object.entries(floors).filter(([, v]) => v !== null))
  if (Object.keys(min).length > 0) body.min_scores = min
  return body
}

const isMemory = (m: unknown): m is Memory => {
  if (m === null || typeof m !== 'object' || Array.isArray(m)) return false
  const { text, type, entities } = m as Record<string, unknown>
  return (
    typeof text === 'string' &&
    (type === undefined || type === null || typeof type === 'string') &&
    (entities === undefined || entities === null || (Array.isArray(entities) && entities.every(x => typeof x === 'string')))
  )
}

// Le memorie di una risposta valida (§6), oppure il tipo di errore, nella forma di rerank_error del §7: una risposta
// fuori formato vale json (ADR 0018); invalid è un nome di bank . o .. (ADR 0029).
function memories(r: HindsightEsito): Memory[] | string {
  if (!r.ok) return r.kind === 'http' ? `http ${r.status}` : r.kind
  const d = r.data
  if (d === null || typeof d !== 'object' || Array.isArray(d)) return 'json'
  const results = (d as { results?: unknown }).results
  return Array.isArray(results) && results.every(isMemory) ? results : 'json'
}

// Riga del blocco (§13): type com'è, con None per null come il Python di oggi; il suffisso solo con entità non vuote.
function line(m: Memory) {
  const type = m.type === undefined ? '?' : m.type === null ? 'None' : m.type
  const entities = (m.entities ?? []).join(', ')
  return `- (${type}) ${strip(m.text)}${entities === '' ? '' : `  [entities: ${entities}]`}`
}

// Il recall di un prompt (§3–§15). null quando non lavora: recall_mode off, oppure più bank di lettura (ICH-248).
// Non lancia mai: ogni errore, anche fuori dalle porte, diventa recall_error, con la query se è già pronta.
export async function recall({ http, clock, session }: RecallPorts, cfg: Config, text: string): Promise<RecallResult | null> {
  if (cfg.recall_mode === 'off') return null
  const events: RecallEvent[] = []
  let query: string | undefined
  try {
    const banks = await resolveBanks(cfg, session)
    const bank = banks.recall_banks[0]
    if (banks.recall_banks.length !== 1 || bank === undefined) return null

    // Prompt (§4): la soglia guarda il testo prima della redazione, il taglio quello redatto. Code point, come Python.
    const prompt = strip(text)
    const len = cp(prompt).length
    if (len < cfg.recall_min_prompt_chars) {
      events.push({ name: 'recall_skip', fields: { reason: 'prompt_too_short', prompt_len: len } })
      return { block: null, events }
    }
    const redacted = cp(redact(prompt))
    if (redacted.length > cfg.recall_max_prompt_chars)
      events.push({ name: 'recall_truncate', fields: { orig_len: redacted.length, max_chars: cfg.recall_max_prompt_chars } })
    const q = redacted.slice(0, cfg.recall_max_prompt_chars).join('')
    query = q

    // Un bank (§6).
    const r = await callHindsight(http, clock, {
      bankUrl: bankUrl(cfg.api_base, bank), method: 'post', path: '/memories/recall', body: payload(cfg, q, await clock.now()), timeoutMs: cfg.recall_timeout * 1000,
    })
    const found = memories(r)
    if (typeof found === 'string') {
      events.push({ name: 'recall_error', fields: { query: q, error: found } })
      return { block: null, events }
    }

    // Taglio (§9), filtro spento (§10), scelta con consent_recall_high use (§11): tutti automatici, tutti nel blocco.
    // Una memoria con testo vuoto non dà una riga (§13) e non entra.
    const results = found.slice(0, cfg.recall_max_results)
    const used = results.filter(m => strip(m.text) !== '')
    const block = used.length > 0 ? HEADER + used.map(line).join('\n') + TRAILER : null
    events.push({
      name: 'recall',
      fields: {
        mode: 'shadow',
        query: q,
        source: 'fresh',
        banks: bankEvent(banks).recall_banks,
        n_results: results.length,
        routing: { bypass: 0, high: 0, medium: 0, low: 0, fail_open: 0 },
        injected: used.map(m => ({ route: 'filter_disabled', type: m.type === undefined ? '?' : m.type, text: cp(strip(m.text)).slice(0, LOG_TEXT_CHARS).join('') })),
        to_ask: [],
        outcome: block !== null ? 'would_inject' : results.length > 0 ? 'dropped' : 'none',
      },
    })
    return { block, events }
  } catch (e) {
    events.push({ name: 'recall_error', fields: { ...(query === undefined ? {} : { query }), error: e instanceof Error ? e.message : String(e) } })
    return { block: null, events }
  }
}
