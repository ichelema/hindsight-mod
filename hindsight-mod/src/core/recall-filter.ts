import type { ClockPort, HttpPort } from '../ports/ports'
import type { Config } from './config'
import { fetchWithin } from './http'
import { cp } from './knowledge-page'

// Filtro dei risultati del recall (spec/recall/spec.md §10): logica di route_results, modello e chiamata dell'ADR 0014.

const URL = 'https://api.anthropic.com/v1/messages'
const QUERY_CHARS = 6000
const TEXT_CHARS = 3000

const CONFIDENCES = ['low', 'medium', 'high'] as const
const REASONS = [
  'directly_actionable',
  'generic_or_redundant',
  'irrelevant',
  'plausible_but_uncertain',
  'specific_constraint',
  'specific_history',
  'specific_preference',
  'tangential',
] as const
type Confidence = (typeof CONFIDENCES)[number]
type Reason = (typeof REASONS)[number]

// Le chiavi in quest'ordine: SYSTEM ha lo SCHEMA in JSON compatto, uguale carattere per carattere al §10.
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    classifications: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          index: { type: 'integer' },
          confidence: { type: 'string', enum: CONFIDENCES },
          reason: { type: 'string', enum: REASONS },
        },
        required: ['index', 'confidence', 'reason'],
      },
    },
  },
  required: ['classifications'],
}

const PROMPT = `Classifica ogni memoria rispetto al prompt corrente. Valuta la sua utilità concreta, non la somiglianza di parole.

Livelli:
- high: contiene una decisione, preferenza, regola, configurazione, vincolo, causa/fix o fatto storico specifico e direttamente azionabile per il prompt. Potrebbe cambiare o rendere più sicura la risposta.
- medium: è plausibilmente utile, ma il collegamento non è abbastanza diretto o manca contesto per iniettarla senza chiedere all'utente.
- low: è generica, ridondante col prompt, tangenziale, non azionabile o irrilevante.

Regole:
1. Classifica ogni indice indipendentemente; restituisci esattamente una voce per indice.
2. Non alzare il livello per precauzione: medium esiste proprio per i dubbi.
3. Una memoria sullo stesso strumento ma su un problema diverso è low.
4. Una memoria mutabile ma specifica può essere high: verrà comunque verificata nel repository.
5. Non valutare se Hindsight avrebbe dovuto essere chiamato; valuta soltanto le memorie fornite.`
// Misurata in ICH-194: comincia con due a capo e finisce con un a capo.
const ISTRUZIONE = '\n\nReply with one JSON object and nothing else: no text before or after it, no code fences. The object must match this JSON Schema exactly: every listed property present, in the order listed, no other properties, values within the enums.\n'
const SYSTEM = PROMPT + ISTRUZIONE + JSON.stringify(SCHEMA)

export type Route = 'filter_disabled' | 'bypass' | 'classifier_high' | 'classifier_medium' | 'classifier_low' | 'fail_open'
// confidence e reason solo per le memorie che il filtro ha classificato (route classifier_*).
export type Routed<M> = { memory: M; route: Route; confidence?: Confidence; reason?: Reason }
// auto: automatici (filtro spento, bypass, high, fail-open); ask: medium. Le low non servono oltre routing.
// classifier_*: null se la chiamata non parte (filtro spento, nessun risultato, nessun candidato); con la chiave vuota
// classifier_candidates resta null e gli altri no. classifier_candidates: i candidati inviati (ADR 0039), che routing
// non dà con il fail-open.
export type Filtered<M> = {
  auto: Routed<M>[]
  ask: Routed<M>[]
  routing: { bypass: number; high: number; medium: number; low: number; fail_open: number }
  classifier_candidates: number | null
  classifier_model: string | null
  classifier_latency_ms: number | null
  classifier_error: string | null
}
type Candidate = { text: string; type?: string | null; scores?: unknown }

type Classification = { index: number; confidence: Confidence; reason: Reason }

export const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
// Tutte le proprietà richieste e nessuna in più.
const exactKeys = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k))
export const oneOf = <T extends string>(values: readonly T[], v: unknown): v is T => values.some(x => x === v)

// Un booleano non è un numero: typeof lo esclude.
export function bypass(m: Candidate, threshold: number) {
  const r = isObject(m.scores) ? m.scores.reranker : undefined
  return typeof r === 'number' && Number.isFinite(r) && r >= threshold
}

// Etichette 0..n-1 nell'ordine dei candidati, non la posizione nei risultati (ADR 0039): con un buco Haiku inventa una
// voce per l'indice mancante.
function user(query: string, candidates: readonly Candidate[]) {
  const lines = candidates.map((m, i) => `[${i}] (${m.type === undefined || m.type === null || m.type === '' ? '?' : m.type}) ${cp(m.text).slice(0, TEXT_CHARS).join('')}`)
  return `## Prompt corrente\n${cp(query).slice(0, QUERY_CHARS).join('')}\n\n## Memorie da classificare\n${lines.join('\n')}`
}

const isClassification = (v: unknown): v is Classification =>
  isObject(v) &&
  exactKeys(v, ['index', 'confidence', 'reason']) &&
  typeof v.index === 'number' &&
  oneOf(CONFIDENCES, v.confidence) &&
  oneOf(REASONS, v.reason)

// Le classificazioni per etichetta, oppure undefined se il testo non rispetta SCHEMA o gli indici non sono esattamente
// le etichette dei candidati, senza doppioni. Un indice non intero non è mai un'etichetta; con tanti indici quante le
// etichette e ognuna presente, nessun doppione.
function parse(text: string, indices: readonly number[]): Map<number, Classification> | undefined {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isObject(v) || !exactKeys(v, ['classifications'])) return undefined
  const list: unknown = v.classifications
  if (!Array.isArray(list) || !list.every(isClassification)) return undefined
  const byIndex = new Map(list.map(c => [c.index, c]))
  return list.length === indices.length && indices.every(i => byIndex.has(i)) ? byIndex : undefined
}

// La chiamata ad Anthropic: le classificazioni, oppure il tipo di errore nella forma di rerank_error (json anche per una
// risposta fuori schema), più refusal. ms è quello di fetchWithin.
async function classify(
  http: HttpPort,
  clock: ClockPort,
  cfg: Config,
  key: string,
  query: string,
  candidates: readonly Candidate[],
): Promise<{ ms: number; result: Map<number, Classification> | string }> {
  const body = {
    model: cfg.recall_result_filter_model,
    max_tokens: 4096,
    system: SYSTEM,
    messages: [{ role: 'user', content: user(query, candidates) }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
  }
  const headers = { 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': key }
  const r = await fetchWithin(http, clock, URL, { method: 'POST', headers, body: JSON.stringify(body) }, cfg.recall_result_filter_timeout * 1000)
  if (!r.ok) return { ms: r.ms, result: r.kind === 'http' ? `http ${r.status}` : r.kind }
  const json = { ms: r.ms, result: 'json' }
  let d: unknown
  try {
    d = JSON.parse(r.text)
  } catch {
    return json
  }
  if (!isObject(d)) return json
  if (d.stop_reason === 'refusal') return { ms: r.ms, result: 'refusal' }
  const block: unknown = Array.isArray(d.content) ? d.content.find(b => isObject(b) && b.type === 'text') : undefined
  if (!isObject(block) || typeof block.text !== 'string') return json
  const list = parse(block.text, candidates.map((_, i) => i))
  return list === undefined ? json : { ms: r.ms, result: list }
}

// Il filtro di un recall sui risultati già tagliati (§9), con la query redatta e tagliata del payload di Hindsight.
// Non lancia mai per un errore del filtro: ogni errore è fail-open (§10).
export async function filterResults<M extends Candidate>(http: HttpPort, clock: ClockPort, cfg: Config, query: string, results: readonly M[]): Promise<Filtered<M>> {
  const done = (routed: Routed<M>[], classifier: Pick<Filtered<M>, 'classifier_candidates' | 'classifier_model' | 'classifier_latency_ms' | 'classifier_error'>): Filtered<M> => {
    const n = (route: Route) => routed.filter(m => m.route === route).length
    return {
      auto: routed.filter(m => ['filter_disabled', 'bypass', 'classifier_high', 'fail_open'].includes(m.route)),
      ask: routed.filter(m => m.route === 'classifier_medium'),
      routing: { bypass: n('bypass'), high: n('classifier_high'), medium: n('classifier_medium'), low: n('classifier_low'), fail_open: n('fail_open') },
      ...classifier,
    }
  }
  const idle = { classifier_candidates: null, classifier_model: null, classifier_latency_ms: null, classifier_error: null }
  const all = (route: Route) => results.map(memory => ({ memory, route }))
  if (!cfg.recall_result_filter_enabled || results.length === 0) return done(all('filter_disabled'), idle)

  const threshold = cfg.recall_result_filter_threshold
  const passed: Routed<M>[] = []
  const candidates: M[] = []
  results.forEach(memory => (bypass(memory, threshold) ? passed.push({ memory, route: 'bypass' }) : candidates.push(memory)))
  if (candidates.length === 0) return done(passed, idle)

  const model = cfg.recall_result_filter_model
  const key = cfg.anthropic_api_key.trim()
  if (key === '') return done(all('fail_open'), { classifier_candidates: null, classifier_model: model, classifier_latency_ms: null, classifier_error: 'missing_key' })
  const { ms, result } = await classify(http, clock, cfg, key, query, candidates)
  const sent = { classifier_candidates: candidates.length, classifier_model: model, classifier_latency_ms: ms }
  if (typeof result === 'string') return done(all('fail_open'), { ...sent, classifier_error: result })
  // L'etichetta k è il k-esimo candidato, nell'ordine dei risultati: high, medium e low lo seguono, qualunque sia l'ordine
  // della risposta. parse garantisce una classificazione per ogni etichetta.
  const classified: Routed<M>[] = candidates.flatMap((memory, k) => {
    const c = result.get(k)
    return c === undefined ? [] : [{ memory, route: `classifier_${c.confidence}` as const, confidence: c.confidence, reason: c.reason }]
  })
  return done([...passed, ...classified], { ...sent, classifier_error: null })
}
