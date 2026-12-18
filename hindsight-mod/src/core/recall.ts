import type { ClockPort, HttpPort, RecallConsentPort, RecallMemory, SessionPort } from '../ports/ports'
import { bankEvent, bankUrl, resolveBanks } from './banks'
import type { Config } from './config'
import { type BodyOf, callHindsight, type HindsightEsito } from './hindsight'
import { cp, strip, TRAILER } from './knowledge-page'
import { multiRecall } from './multibank'
import { filterResults, isObject, type Routed } from './recall-filter'
import { redact } from './redact'

// Recall (spec/recall/spec.md): un bank di lettura (ICH-246), filtro, scelta e consenso (ICH-247), più bank di lettura
// con il rerank di Voyage e il reranker degradato (ICH-248).

const HEADER = '## Hindsight persistent memory (advisory, source: fresh)\n\n'
const LOG_TEXT_CHARS = 300

// degraded riceve i messaggi del reranker degradato (§8), solo in live. log riceve ogni evento appena è pronto, così
// in live l'evento recall arriva prima della domanda (§15).
export type RecallPorts = {
  http: HttpPort
  clock: ClockPort
  session: SessionPort
  consent: RecallConsentPort
  degraded: (messages: readonly string[]) => Promise<void>
  log: (event: RecallEvent) => Promise<void>
}
export type RecallEvent = { name: 'recall' | 'recall_skip' | 'recall_truncate' | 'recall_error' | 'recall_consent'; fields: Record<string, unknown> }
export type RecallResult = { block: string | null }

// Memoria valida del §6; scores lo legge il filtro (§10), che non lo pretende.
export type Memory = RecallMemory & { scores?: unknown }

export type RecallBody = BodyOf<'/memories/recall', 'post'>

// Payload del §5, come build_recall_payload.
export function payload(cfg: Config, query: string, now: number): RecallBody {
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

// La ricerca su un bank (§6), con il payload già pronto: le memorie della risposta o il tipo di errore.
export const searchBank = async (http: HttpPort, clock: ClockPort, cfg: Pick<Config, 'api_base' | 'recall_timeout'>, bank: string, body: RecallBody) =>
  memories(await callHindsight(http, clock, { bankUrl: bankUrl(cfg.api_base, bank), method: 'post', path: '/memories/recall', body, timeoutMs: cfg.recall_timeout * 1000 }))

// Riga del blocco (§13), anche nel pannello della domanda (§12): type com'è, con None per null come il Python di oggi;
// il suffisso solo con entità non vuote.
export function line(m: RecallMemory) {
  const type = m.type === undefined ? '?' : m.type === null ? 'None' : m.type
  const entities = (m.entities ?? []).join(', ')
  return `- (${type}) ${strip(m.text)}${entities === '' ? '' : `  [entities: ${entities}]`}`
}

const block = (list: Routed<Memory>[]) => (list.length > 0 ? HEADER + list.map(m => line(m.memory)).join('\n') + TRAILER : null)

// Un punteggio del reranker del server non nullo (§8).
const reranked = (m: Memory) => isObject(m.scores) && (m.scores.reranker ?? null) !== null

// Voce di injected e to_ask nell'evento recall (§15), con confidence e reason se li ha dati il filtro.
const logged = ({ memory: m, route, confidence, reason }: Routed<Memory>) => ({
  route,
  type: m.type === undefined ? '?' : m.type,
  text: cp(strip(m.text)).slice(0, LOG_TEXT_CHARS).join(''),
  ...(confidence === undefined ? {} : { confidence, reason }),
})

// Query del §4, passi 3 e 4, su un prompt già senza spazi ai bordi: redazione, poi taglio a recall_max_prompt_chars, in
// code point. len è la lunghezza redatta prima del taglio, per recall_truncate. La soglia del passo 2 resta in recall().
export function prepareQuery(cfg: Pick<Config, 'recall_max_prompt_chars'>, prompt: string): { query: string; len: number } {
  const redacted = cp(redact(prompt))
  return { query: redacted.slice(0, cfg.recall_max_prompt_chars).join(''), len: redacted.length }
}

// Scelta (§11): con automatici le medium cadono, le low sempre. Una memoria con testo vuoto non dà una riga (§13) e
// non entra: conta solo in routing e n_results.
export function choose<T extends { memory: { text: string } }>(
  auto: readonly T[],
  ask: readonly T[],
  cfg: Pick<Config, 'consent_recall_high' | 'consent_recall_medium'>,
): { injected: T[]; toAsk: T[] } {
  const [pool, choice] = auto.length > 0 ? [auto, cfg.consent_recall_high] : [ask, cfg.consent_recall_medium]
  const shown = pool.filter(m => strip(m.memory.text) !== '')
  return { injected: choice === 'use' ? shown : [], toAsk: choice === 'ask' ? shown : [] }
}

// Il recall di un prompt (§3–§15). null quando non lavora: recall_mode off, oppure nessun bank di lettura.
// In shadow nessuna domanda: l'evento dice cosa farebbe la mod e il blocco è quello degli injected. In live l'evento
// recall precede la domanda, recall_consent la segue.
// Non lancia mai: ogni errore, anche fuori dalle porte, diventa recall_error, con la query se è già pronta.
export async function recall({ http, clock, session, consent, degraded, log }: RecallPorts, cfg: Config, text: string): Promise<RecallResult | null> {
  if (cfg.recall_mode === 'off') return null
  // Una porta del log che rifiuta o lancia perde solo quell'evento: anche quello del catch qui sotto.
  const emit = (event: RecallEvent) => Promise.resolve().then(() => log(event)).catch(() => undefined)
  let query: string | undefined
  try {
    const banks = await resolveBanks(cfg, session)
    const bank = banks.recall_banks[0]
    if (bank === undefined) return null

    // Prompt (§4): la soglia guarda il testo prima della redazione, il taglio quello redatto. Code point, come Python.
    const prompt = strip(text)
    const len = cp(prompt).length
    if (len < cfg.recall_min_prompt_chars) {
      await emit({ name: 'recall_skip', fields: { reason: 'prompt_too_short', prompt_len: len } })
      return { block: null }
    }
    const prepared = prepareQuery(cfg, prompt)
    if (prepared.len > cfg.recall_max_prompt_chars)
      await emit({ name: 'recall_truncate', fields: { orig_len: prepared.len, max_chars: cfg.recall_max_prompt_chars } })
    query = prepared.query

    // Un bank (§6) o più bank (§7), con lo stesso payload.
    const body = payload(cfg, query, await clock.now())
    const search = (b: string) => searchBank(http, clock, cfg, b, body)
    const shownBanks = bankEvent(banks).recall_banks
    const merged = banks.recall_banks.length > 1
      ? await multiRecall(http, clock, cfg, query, banks.recall_banks.map((b, i) => ({ name: shownBanks[i] ?? b, search: () => search(b) })))
      : undefined
    const found = merged?.results ?? (await search(bank))
    if (typeof found === 'string') {
      await emit({ name: 'recall_error', fields: { query, error: found } })
      return { block: null }
    }

    // Reranker degradato (§8), sui risultati prima del taglio. Una porta che rifiuta non cambia il recall.
    const live = cfg.recall_mode === 'live'
    const rerankError = merged?.event.rerank_error
    const messages = [
      ...(rerankError === undefined ? [] : [`rerank globale multi-bank fallito (${rerankError})`]),
      ...(found.length > 0 && !found.some(reranked) ? ['risultati senza scores.reranker: reranker del server in fallback RRF'] : []),
    ]
    if (live && messages.length > 0)
      try {
        await degraded(messages)
      } catch {
        // l'avviso non toglie i risultati
      }

    // Taglio (§9; con più bank i risultati sono già ai primi max_n) e filtro (§10), con la query del payload.
    const results = merged ? found : found.slice(0, cfg.recall_max_results)
    const f = await filterResults(http, clock, cfg, query, results)

    const { injected, toAsk } = choose(f.auto, f.ask, cfg)
    await emit({
      name: 'recall',
      fields: {
        mode: cfg.recall_mode,
        query,
        source: 'fresh',
        banks: shownBanks,
        ...merged?.event,
        n_results: results.length,
        routing: f.routing,
        classifier_candidates: f.classifier_candidates,
        classifier_model: f.classifier_model,
        classifier_latency_ms: f.classifier_latency_ms,
        classifier_error: f.classifier_error,
        injected: injected.map(logged),
        to_ask: toAsk.map(logged),
        outcome:
          injected.length > 0 ? (live ? 'injected' : 'would_inject')
          : toAsk.length > 0 ? (live ? 'asked' : 'would_ask')
          : results.length > 0 ? 'dropped'
          : 'none',
      },
    })
    if (!live || toAsk.length === 0) return { block: block(injected) }

    // Domanda (§12): solo con yes le memorie chieste entrano. Una porta che rifiuta finisce in recall_error.
    const t0 = await clock.now()
    const answer = await consent.ask(toAsk.map(m => m.memory))
    await emit({ name: 'recall_consent', fields: { n: toAsk.length, answer, wait_ms: (await clock.now()) - t0 } })
    return { block: answer === 'yes' ? block(toAsk) : null }
  } catch (e) {
    await emit({ name: 'recall_error', fields: { ...(query === undefined ? {} : { query }), error: e instanceof Error ? e.message : String(e) } })
    return { block: null }
  }
}
