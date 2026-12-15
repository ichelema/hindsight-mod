import type { ClockPort, HttpPort } from '../../ports/ports'
import { type Config, dotSegment } from '../config'
import type { operations } from '../hindsight-api-1.3.1'
import { fetchWithin } from '../http'
import { strip } from '../knowledge-page'
import { type MergeEvent, multiRecall } from '../multibank'
import { type Memory, payload, prepareQuery, searchBank } from '../recall'
import { isObject, oneOf } from '../recall-filter'
import { parseJson } from '../retain-gate'
import { type CorsaBase, corsaBase, corsaConfig, type DatasetFile, diProduzione, ESITI, type Esito, fail, num, righeJsonl, str } from './dataset'
import { GOLD_FILE, pertinenza } from './filtro'
import { classify, type Provider, recording, type Semaphore } from './gate'

// Benchmark recall (spec/benchmark/spec.md §7, §8, §9): le 18 domande gold, il controllo dei bank, la riga (query,
// payload, ricerca, rerank e taglio di produzione), corsa.json e il riferimento. Al server vanno solo GET <api_base>/banks
// e i recall: nessuna scrittura.

// Le chiavi del catalogo che query, payload, ricerca, rerank e taglio leggono: le sole ammesse da --set e scritte in
// corsa.json. Non recall_banks (la sostituisce --banks), non recall_min_prompt_chars (decide se fare il recall, come in
// ICH-497), non api_base (resta il default: un URL con credenziali non finisce nei file della corsa).
export const RECALL_KEYS = [
  'recall_max_prompt_chars',
  'recall_budget',
  'recall_max_tokens',
  'recall_tags',
  'recall_tags_match',
  'recall_types',
  'recall_include_entities',
  'recall_min_semantic',
  'recall_min_keyword',
  'recall_min_reranker',
  'recall_min_final',
  'recall_timeout',
  'recall_rerank_timeout',
  'recall_per_bank_candidates',
  'recall_max_results',
  'recall_max_results_multibank',
  'recall_min_rerank_score',
] as const
export type RecallKey = (typeof RECALL_KEYS)[number]
export type RecallConfig = Pick<Config, RecallKey>

export const pickRecall = (c: RecallConfig): RecallConfig => ({
  recall_max_prompt_chars: c.recall_max_prompt_chars,
  recall_budget: c.recall_budget,
  recall_max_tokens: c.recall_max_tokens,
  recall_tags: c.recall_tags,
  recall_tags_match: c.recall_tags_match,
  recall_types: c.recall_types,
  recall_include_entities: c.recall_include_entities,
  recall_min_semantic: c.recall_min_semantic,
  recall_min_keyword: c.recall_min_keyword,
  recall_min_reranker: c.recall_min_reranker,
  recall_min_final: c.recall_min_final,
  recall_timeout: c.recall_timeout,
  recall_rerank_timeout: c.recall_rerank_timeout,
  recall_per_bank_candidates: c.recall_per_bank_candidates,
  recall_max_results: c.recall_max_results,
  recall_max_results_multibank: c.recall_max_results_multibank,
  recall_min_rerank_score: c.recall_min_rerank_score,
})

export const DEFAULT_BANKS = ['trinity-project']

// K: il numero massimo di risultati della lista finale (§7), recall_max_results con un bank, max_n con più bank.
export const kDi = (c: Pick<Config, 'recall_max_results' | 'recall_max_results_multibank'>, banks: readonly string[]) =>
  banks.length > 1 ? (c.recall_max_results_multibank ?? c.recall_max_results) : c.recall_max_results

// Nomi di --banks (decisione A8 su ICH-498): alla lettera, non vuoti, né . né .., senza doppioni.
export const bankValidi = (banks: readonly string[]) => banks.length > 0 && banks.every(b => b !== '' && !dotSegment(b)) && new Set(banks).size === banks.length

// Dataset (§7) -------------------------------------------------------------------------------------------------------

const DOMANDE = 18

export type DomandaRecall = { id: string; query: string; pertinente: (text: string) => boolean }
export type GoldRecall = { domande: DomandaRecall[]; sha256: Record<string, string> }

// Le 18 domande di gold_questions.json, come sono: id, query e pertinenza del §6. Ogni errore è un BenchError, prima di
// ogni scrittura.
export async function readGoldRecall(fixture: (rel: string) => Promise<DatasetFile>): Promise<GoldRecall> {
  const gold = await fixture(GOLD_FILE).catch((): never => fail(`dataset illeggibile: ${GOLD_FILE}`))
  const g = parseJson(gold.text)
  const queries = isObject(g) && Array.isArray(g.queries) ? g.queries : fail('dataset: gold_questions.json vuole queries')
  const domande = queries.map((q): DomandaRecall => {
    if (!isObject(q) || typeof q.id !== 'string' || typeof q.query !== 'string' || strip(q.query) === '') return fail('dataset: gold_questions.json vuole id e query non vuota in ogni domanda')
    return { id: q.id, query: q.query, pertinente: pertinenza(q, q.id) }
  })
  if (domande.length !== DOMANDE || new Set(domande.map(d => d.id)).size !== DOMANDE) fail(`dataset: gold_questions.json vuole ${DOMANDE} domande con id diversi`)
  return { domande, sha256: { 'gold_questions.json': gold.sha256 } }
}

// Controllo dei bank (§7) --------------------------------------------------------------------------------------------

// Il massimo del contratto: oltre, il server taglia a 1000.
const PAGINA = 1000

// Gli id dei bank del server, pagina per pagina con limit e offset fino a total, timeout recall_timeout per pagina. Una
// pagina vuota ferma la lettura anche prima di total, così un total che cresce non la fa girare per sempre. Errore,
// risposta fuori formato: exit 2 (server che non risponde).
export async function bankIds(http: HttpPort, clock: ClockPort, cfg: Pick<Config, 'api_base' | 'recall_timeout'>): Promise<Set<string>> {
  const url = `${cfg.api_base.replace(/\/+$/, '')}/banks`
  const ids = new Set<string>()
  for (let offset = 0; ; ) {
    const q: NonNullable<operations['list_banks']['parameters']['query']> = { limit: PAGINA, offset }
    const r = await fetchWithin(http, clock, `${url}?limit=${q.limit}&offset=${q.offset}`, { method: 'GET' }, cfg.recall_timeout * 1000)
    if (!r.ok) return fail(`elenco dei bank: il server non risponde (${r.kind === 'http' ? `http ${r.status}` : r.kind})`)
    const d = parseJson(r.text)
    const banks = isObject(d) ? d.banks : undefined
    const total = isObject(d) ? d.total : undefined
    if (!Array.isArray(banks) || !banks.every(b => isObject(b) && typeof b.bank_id === 'string') || typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0)
      return fail('elenco dei bank: risposta del server fuori formato')
    for (const b of banks) ids.add((b as { bank_id: string }).bank_id)
    offset += banks.length
    if (banks.length === 0 || offset >= total) return ids
  }
}

// Riga (§7, §9) --------------------------------------------------------------------------------------------------------

// non_partito: la chiamata non è partita per lo stop (decisione A2 su ICH-496).
export type EsitoChiamata = Esito | 'non_partito'
// risultati: la lista intera del server, prima del taglio a recall_per_bank_candidates; null senza lista.
export type BankRiga = { bank: string; esito: EsitoChiamata; errore: string | null; risultati: number | null; latenza_ms: number | null }
// token: usage.total_tokens di Voyage.
export type RerankRiga = { esito: EsitoChiamata; errore: string | null; latenza_ms: number | null; token: number | null }
// rerank null: nessuna chiamata a Voyage. merge e rerank_error null: un bank, o riga senza multiRecall. finale: la
// pertinenza di ogni posizione della lista finale.
export type RigaRecall = {
  giro: number
  id: string
  completa: boolean
  banks: BankRiga[]
  rerank: RerankRiga | null
  merge: MergeEvent['merge'] | null
  rerank_error: string | null
  finale: boolean[]
  nel_server: boolean
  latenza_ms: number | null
}

export type RecallContext = {
  // La config intera: multiRecall legge anche voyage_api_key, searchBank api_base.
  cfg: Config
  banks: readonly string[]
  http: { hindsight: HttpPort; voyage: HttpPort }
  clock: ClockPort
  slot: Semaphore
  stopped: () => boolean
  stop: (provider: Provider, error: string) => void
  riga: (r: RigaRecall) => Promise<void>
  grezza: (g: object) => Promise<void>
}

// Porta che registra una chiamata e non la fa partire dopo lo stop: lo stop si guarda al momento della chiamata, così
// vale anche quello arrivato dopo il posto preso. La chiamata non partita resta segnata: la riga la scrive non_partito,
// qualunque errore ne venga fuori.
function porta(port: HttpPort, stopped: () => boolean) {
  const rec = recording(port)
  const stato = { nonPartita: false }
  const http: HttpPort = {
    fetch: (url, init) => {
      if (!stopped()) return rec.http.fetch(url, init)
      stato.nonPartita = true
      return Promise.reject(new Error('stop'))
    },
  }
  return { http, seen: rec.seen, stato }
}

const NON_PARTITO = { esito: 'non_partito', errore: null, latenza_ms: null } as const

// Una riga: un posto per riga (decisione A3 su ICH-498), che copre le ricerche dei bank in parallelo e il rerank, come un
// recall di produzione; dopo il posto la riga ricontrolla lo stop. Query del §4 (senza la soglia), payload del §5, poi
// un bank (§6) o multiRecall (§7) sulle liste già cercate, e il taglio del §9. Ogni risposta grezza si scrive al ritorno
// della sua chiamata. Un errore tecnico o una chiave rifiutata in una ricerca lasciano la riga incompleta, senza Voyage.
export async function recallRow(ctx: RecallContext, d: DomandaRecall, giro: number): Promise<void> {
  const { cfg, clock } = ctx
  await ctx.slot.take()
  if (ctx.stopped()) {
    ctx.slot.give()
    return
  }
  const t0 = await clock.now()
  const { query } = prepareQuery(cfg, strip(d.query))
  const body = payload(cfg, query, t0)

  const cerca = async (bank: string): Promise<{ riga: BankRiga; found: Memory[] | string | null }> => {
    const p = porta(ctx.http.hindsight, ctx.stopped)
    const s = await clock.now()
    const found = await searchBank(p.http, clock, cfg, bank, body)
    const ms = (await clock.now()) - s
    if (p.stato.nonPartita) return { riga: { bank, ...NON_PARTITO, risultati: null }, found: null }
    const errore = typeof found === 'string' ? found : null
    const esito = classify(errore)
    if (esito === 'chiave') ctx.stop('hindsight', errore ?? '')
    const risposta = esito === 'timeout' ? null : p.seen.risposta
    await ctx.grezza({ giro, id: d.id, fornitore: 'hindsight', bank, richiesta: p.seen.richiesta, stato: risposta?.stato ?? null, corpo: risposta?.corpo ?? null, latenza_ms: ms, esito, errore })
    return { riga: { bank, esito, errore, risultati: typeof found === 'string' ? null : found.length, latenza_ms: ms }, found }
  }
  const cercati = await Promise.all(ctx.banks.map(cerca))
  const nelServer = cercati.some(c => Array.isArray(c.found) && c.found.some(m => d.pertinente(m.text)))
  const banks = cercati.map(c => c.riga)
  const base = { giro, id: d.id, banks, nel_server: nelServer }
  const scrivi = async (r: Omit<RigaRecall, keyof typeof base>) => {
    ctx.slot.give()
    await ctx.riga({ ...base, ...r })
  }

  if (!banks.every(b => diProduzione(b.esito)))
    return scrivi({ completa: false, rerank: null, merge: null, rerank_error: null, finale: [], latenza_ms: null })

  const liste = cercati.map(c => c.found ?? [])
  const [solo] = liste
  if (liste.length === 1 && solo !== undefined) {
    const finale = typeof solo === 'string' ? [] : solo.slice(0, cfg.recall_max_results)
    return scrivi({ completa: true, rerank: null, merge: null, rerank_error: null, finale: finale.map(m => d.pertinente(m.text)), latenza_ms: (await clock.now()) - t0 })
  }

  // Più bank: multiRecall riceve le liste già cercate; la porta di Voyage registra il rerank, se parte.
  const v = porta(ctx.http.voyage, ctx.stopped)
  const s = await clock.now()
  const m = await multiRecall(v.http, clock, cfg, query, cercati.map(c => ({ name: c.riga.bank, search: () => Promise.resolve(c.found ?? []) })))
  const fine = await clock.now()
  if (v.stato.nonPartita) return scrivi({ completa: false, rerank: { ...NON_PARTITO, token: null }, merge: null, rerank_error: null, finale: [], latenza_ms: null })
  let rerank: RerankRiga | null = null
  if (v.seen.richiesta !== null) {
    const errore = m.event.rerank_error ?? null
    const esito = classify(errore)
    if (esito === 'chiave') ctx.stop('voyage', errore ?? '')
    const risposta = esito === 'timeout' ? null : v.seen.risposta
    await ctx.grezza({ giro, id: d.id, fornitore: 'voyage', richiesta: v.seen.richiesta, stato: risposta?.stato ?? null, corpo: risposta?.corpo ?? null, latenza_ms: fine - s, esito, errore })
    const corpo = risposta && risposta.stato >= 200 && risposta.stato < 300 ? parseJson(risposta.corpo) : undefined
    const usage = isObject(corpo) ? corpo.usage : undefined
    const token = isObject(usage) && typeof usage.total_tokens === 'number' ? usage.total_tokens : null
    rerank = { esito, errore, latenza_ms: fine - s, token }
  }
  return scrivi({
    completa: rerank === null || diProduzione(rerank.esito),
    rerank,
    merge: m.event.merge,
    rerank_error: m.event.rerank_error ?? null,
    finale: m.results.map(x => d.pertinente(x.text)),
    latenza_ms: fine - t0,
  })
}

const isEsito = (v: unknown): v is EsitoChiamata => oneOf(ESITI, v) || v === 'non_partito'
const MERGE = ['none', 'single-source', 'voyage', 'rerank-failed-min-score', 'interleave-fallback'] as const

const isBankRiga = (b: unknown): b is BankRiga =>
  isObject(b) && typeof b.bank === 'string' && isEsito(b.esito) && str(b.errore) && num(b.risultati) && num(b.latenza_ms)

function isRigaRecall(o: unknown): o is RigaRecall {
  if (!isObject(o) || typeof o.giro !== 'number' || !Number.isInteger(o.giro) || o.giro < 1 || typeof o.id !== 'string' || typeof o.completa !== 'boolean') return false
  if (!Array.isArray(o.banks) || !o.banks.every(isBankRiga) || !Array.isArray(o.finale) || !o.finale.every(x => typeof x === 'boolean')) return false
  if (typeof o.nel_server !== 'boolean' || !num(o.latenza_ms) || !str(o.rerank_error) || !(o.merge === null || oneOf(MERGE, o.merge))) return false
  const r = o.rerank
  return r === null || (isObject(r) && isEsito(r.esito) && str(r.errore) && num(r.latenza_ms) && num(r.token))
}

export const parseRigheRecall = (bytes: Uint8Array, name = 'righe.jsonl') => righeJsonl(bytes, name, isRigaRecall)

// corsa.json (§9) ------------------------------------------------------------------------------------------------------

// api_base: il server misurato, il default del catalogo. k: deve coincidere con quello che config e bank danno.
export type CorsaRecall = CorsaBase & { sottocomando: 'recall'; api_base: string; config: RecallConfig; banks: string[]; k: number; domande: string[] }

export function parseCorsaRecall(text: string, name = 'corsa.json'): CorsaRecall {
  const o = parseJson(text)
  if (!isObject(o)) return fail(`${name}: non è un oggetto JSON`)
  if (o.sottocomando !== 'recall') return fail(`${name}: è una corsa di ${String(o.sottocomando)}, non di recall`)
  const config = corsaConfig(o.config, RECALL_KEYS, pickRecall)
  const base = corsaBase(o)
  const { api_base, banks, k, domande } = o
  if (
    !config || !base || typeof api_base !== 'string' || !Array.isArray(banks) || !banks.every(b => typeof b === 'string') || !bankValidi(banks) ||
    !Array.isArray(domande) || !domande.every(x => typeof x === 'string')
  )
    return fail(`${name}: campi mancanti o non validi`)
  if (k !== kDi(config, banks)) return fail(`${name}: k non è quello che config e bank danno (${kDi(config, banks)})`)
  // L'elenco decide righe attese e metriche (decisione A3 su ICH-496).
  if (domande.length !== DOMANDE || new Set(domande).size !== DOMANDE) return fail(`${name}: l'elenco delle domande vuole ${DOMANDE} id diversi`)
  const { data, versione_mod, lanci, dataset, giri } = base
  return { sottocomando: 'recall', data, versione_mod, lanci, api_base, config, banks, k: kDi(config, banks), dataset, giri, domande }
}

// Riferimento (§8) -----------------------------------------------------------------------------------------------------

// Solo la cartella di un'altra corsa recall: per recall non c'è un riferimento di default. Il riferimento usa il suo K
// (decisione A4 su ICH-498).
export type RiferimentoRecall = { nome: string; giri: number; domande: string[]; dataset: Record<string, string>; banks: string[]; k: number; righe: RigaRecall[] }

export function riferimentoCorsaRecall(nome: string, corsaText: string, righe: Uint8Array): RiferimentoRecall {
  const c = parseCorsaRecall(corsaText, `${nome}/corsa.json`)
  return { nome, giri: c.giri, domande: c.domande, dataset: c.dataset, banks: c.banks, k: c.k, righe: parseRigheRecall(righe, `${nome}/righe.jsonl`).righe }
}
