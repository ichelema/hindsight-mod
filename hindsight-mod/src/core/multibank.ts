import type { ClockPort, HttpPort } from '../ports/ports'
import type { Config } from './config'
import { fetchWithin } from './http'
import { PY_SPACE, strip } from './knowledge-page'
import { isObject } from './recall-filter'

// Più bank di lettura (spec/recall/spec.md §7): logica di multi_recall, con il rerank di Voyage.

const URL = 'https://api.voyageai.com/v1/rerank'
const SPACES = new RegExp(`${PY_SPACE}+`, 'g')

type Hit = { text: string }
// Un bank: il nome per per_bank_counts e la sua ricerca, che dà le memorie o il tipo di errore.
export type BankSearch<M> = { name: string; search: () => Promise<readonly M[] | string> }
// I campi dell'evento recall con più bank (§15), solo quelli presenti.
export type MergeEvent = {
  merge: 'none' | 'single-source' | 'voyage' | 'rerank-failed-min-score' | 'interleave-fallback'
  rerank_error?: string
  min_score?: number
  min_score_filtered?: number
  per_bank_counts: Record<string, number>
}
export type Merged<M> = { results: M[]; event: MergeEvent }
type Ranked = { index: number; relevance_score: number }

// Number.isInteger esclude booleani e decimali; typeof esclude i booleani dai numeri.
const isRanked = (v: unknown): v is Ranked => isObject(v) && Number.isInteger(v.index) && typeof v.relevance_score === 'number'

// Chiave dei doppioni: in Python " ".join(text.lower().split()), con gli spazi di str.split (§4).
export const dedupKey = (text: string) => strip(text.toLowerCase()).replace(SPACES, ' ')

// Le voci di una risposta valida di Voyage, oppure il tipo di errore. Il testo dell'errore non porta mai il corpo né la
// chiave.
async function rerank(http: HttpPort, clock: ClockPort, cfg: Config, query: string, candidates: readonly Hit[]): Promise<Ranked[] | string> {
  const key = cfg.voyage_api_key.trim()
  if (key === '') return 'missing_key'
  const body = JSON.stringify({ model: 'rerank-2.5', query, documents: candidates.map(m => m.text) })
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }
  const r = await fetchWithin(http, clock, URL, { method: 'POST', headers, body }, cfg.recall_rerank_timeout * 1000)
  if (!r.ok) return r.kind === 'http' ? `http ${r.status}` : r.kind
  let d: unknown
  try {
    d = JSON.parse(r.text)
  } catch {
    return 'json'
  }
  const data = isObject(d) ? d.data : undefined
  return Array.isArray(data) && data.every(isRanked) ? data : 'json'
}

// Il primo risultato di ogni bank, poi il secondo, fino a n o alla fine delle liste.
function interleave<M>(lists: readonly (readonly M[])[], n: number): M[] {
  const out: M[] = []
  for (let i = 0; out.length < n && lists.some(l => i < l.length); i++)
    for (const l of lists) {
      const m = l[i]
      if (m !== undefined && out.length < n) out.push(m)
    }
  return out
}

// Ricerche in parallelo, doppioni, rerank e ripieghi del §7, con la query del payload di Hindsight. I risultati sono già
// tagliati a max_n (§9). Un bank con errore dà una lista vuota, senza eventi.
export async function multiRecall<M extends Hit>(http: HttpPort, clock: ClockPort, cfg: Config, query: string, banks: readonly BankSearch<M>[]): Promise<Merged<M>> {
  const found = await Promise.all(banks.map(b => b.search()))
  const lists = found.map(r => (typeof r === 'string' ? [] : r.slice(0, cfg.recall_per_bank_candidates)))
  const per_bank_counts = Object.fromEntries(banks.map((b, i) => [b.name, lists[i]?.length ?? 0]))
  const seen = new Set<string>()
  const unique = lists.map(list =>
    list.filter(m => {
      const k = dedupKey(m.text)
      if (k === '' || seen.has(k)) return false
      seen.add(k)
      return true
    }),
  )
  const candidates = unique.flat()
  const maxN = cfg.recall_max_results_multibank ?? cfg.recall_max_results
  const min = cfg.recall_min_rerank_score
  if (candidates.length === 0) return { results: [], event: { merge: 'none', ...(min === null ? {} : { min_score: min }), per_bank_counts } }

  // Una sola fonte: al massimo un candidato, o al massimo un bank con risultati prima dei doppioni (ICH-248).
  const single = candidates.length <= 1 || lists.filter(l => l.length > 0).length <= 1
  if (single && min === null) return { results: candidates.slice(0, maxN), event: { merge: 'single-source', per_bank_counts } }

  const ranked = await rerank(http, clock, cfg, query, candidates)
  if (typeof ranked === 'string')
    return min === null
      ? { results: interleave(unique, maxN), event: { merge: 'interleave-fallback', rerank_error: ranked, per_bank_counts } }
      : { results: [], event: { merge: 'rerank-failed-min-score', rerank_error: ranked, min_score: min, per_bank_counts } }
  // sort è stabile: a parità di punteggio resta l'ordine di data. Un index fuori dai candidati non trova niente; un index
  // ripetuto vale solo la prima volta (ADR 0018, estensione del 2026-11-28).
  const used = new Set<number>()
  const results = ranked
    .sort((a, b) => b.relevance_score - a.relevance_score)
    .flatMap(d => {
      const m = candidates[d.index]
      if (m === undefined || used.has(d.index) || (min !== null && d.relevance_score < min)) return []
      used.add(d.index)
      return [m]
    })
  return {
    results: results.slice(0, maxN),
    event: { merge: 'voyage', ...(min === null ? {} : { min_score: min, min_score_filtered: candidates.length - results.length }), per_bank_counts },
  }
}
