import type { ClockPort, HttpPort } from '../../ports/ports'
import type { Config } from '../config'
import { strip } from '../knowledge-page'
import { choose, prepareQuery } from '../recall'
import { bypass, filterResults, isObject, oneOf } from '../recall-filter'
import { parseJson } from '../retain-gate'
import {
  type CorsaBase,
  corsaBase,
  corsaConfig,
  type DatasetFile,
  diProduzione,
  ESITI,
  type Esito,
  fail,
  jsonl,
  num,
  righeJsonl,
  str,
  type Usage,
  usage,
} from './dataset'
import { classify, type Provider, recording, type Semaphore, tokens } from './gate'

// Benchmark filtro (spec/benchmark/spec.md §6, §8, §9): le 18 domande gold registrate, la riga (query, taglio, filtro e
// scelta di produzione), corsa.json e il riferimento. I file li legge chi chiama.

// Le chiavi del catalogo che query, taglio, filtro e scelta leggono: le sole ammesse da --set e scritte in corsa.json.
// Non recall_min_prompt_chars: la soglia decide se fare il recall, non com'è la query (ICH-497).
export const FILTRO_KEYS = [
  'recall_max_prompt_chars',
  'recall_max_results',
  'recall_result_filter_enabled',
  'recall_result_filter_model',
  'recall_result_filter_timeout',
  'recall_result_filter_threshold',
  'consent_recall_high',
  'consent_recall_medium',
] as const
export type FiltroKey = (typeof FILTRO_KEYS)[number]
export type FiltroConfig = Pick<Config, FiltroKey>

export const pickFiltro = (c: FiltroConfig): FiltroConfig => ({
  recall_max_prompt_chars: c.recall_max_prompt_chars,
  recall_max_results: c.recall_max_results,
  recall_result_filter_enabled: c.recall_result_filter_enabled,
  recall_result_filter_model: c.recall_result_filter_model,
  recall_result_filter_timeout: c.recall_result_filter_timeout,
  recall_result_filter_threshold: c.recall_result_filter_threshold,
  consent_recall_high: c.consent_recall_high,
  consent_recall_medium: c.consent_recall_medium,
})

// Dataset (§6) -------------------------------------------------------------------------------------------------------

export const ESITI_FILE = 'fixtures/hs-golden/esiti.jsonl'
export const GOLD_FILE = 'fixtures/benchmark/gold_questions.json'
export const REGISTRAZIONI = 'fixtures/hs-golden/hindsight-recall'
const DOMANDE = 18

// I campi di una memoria registrata che il filtro legge.
export type Memoria = { text: string; type?: string | null; scores?: unknown }
// pertinente si decide al caricamento, sul testo intero.
export type Domanda = { id: string; prompt: string; risultati: { memoria: Memoria; pertinente: boolean }[] }
export type Gold = { domande: Domanda[]; sha256: Record<string, string> }

const isString = (x: unknown): x is string => typeof x === 'string'

// Le memorie della voce di recall di una registrazione: text non vuoto (senza spazi ai bordi), type stringa o null.
function memorie(nome: string, reg: unknown): Memoria[] {
  const http = isObject(reg) ? reg.http : undefined
  const voce = Array.isArray(http) ? http.find(h => isObject(h) && typeof h.url === 'string' && h.url.endsWith('/memories/recall')) : undefined
  const body = isObject(voce) ? voce.response_body : undefined
  const results = isObject(body) ? body.results : undefined
  if (!Array.isArray(results)) return fail(`dataset: ${nome} non ha una voce di recall con results`)
  return results.map(m =>
    isObject(m) && typeof m.text === 'string' && strip(m.text) !== '' && (m.type === undefined || m.type === null || typeof m.type === 'string')
      ? { text: m.text, type: m.type, scores: m.scores }
      : fail(`dataset: ${nome} ha una memoria con text vuoto o non stringa`),
  )
}

// Pertinenza di una voce di gold_questions.json (§6): un testo è pertinente se almeno max(1, min_hits) pattern di
// expected, in minuscolo, lo trovano in minuscolo. I pattern si compilano qui: uno che non compila è un BenchError.
export function pertinenza(q: unknown, id: string): (text: string) => boolean {
  if (!isObject(q) || !Array.isArray(q.expected) || !q.expected.every(isString) || typeof q.min_hits !== 'number' || !Number.isInteger(q.min_hits))
    return fail(`dataset: gold_questions.json non ha la domanda ${id} con expected e min_hits`)
  const patterns = q.expected.map(p => {
    try {
      return new RegExp(p.toLowerCase())
    } catch {
      return fail(`dataset: gold_questions.json, un pattern di ${id} non è un'espressione regolare`)
    }
  })
  const minimo = Math.max(1, q.min_hits)
  return text => {
    const testo = text.toLowerCase()
    return patterns.filter(p => p.test(testo)).length >= minimo
  }
}

// Le 18 domande: id e file da esiti.jsonl (gruppo gold-trinity, rec vero), prompt e memorie dalla registrazione,
// pattern da gold_questions.json compilati qui. Ogni errore è un BenchError, prima di ogni scrittura.
export async function readGold(fixture: (rel: string) => Promise<DatasetFile>): Promise<Gold> {
  const leggi = (rel: string) => fixture(rel).catch((): never => fail(`dataset illeggibile: ${rel}`))
  const esiti = await leggi(ESITI_FILE)
  const gold = await leggi(GOLD_FILE)
  const voci = jsonl('esiti.jsonl', esiti.text)
    .filter(o => isObject(o) && o.group === 'gold-trinity' && o.rec === true)
    .map(o =>
      isObject(o) && typeof o.id === 'string' && typeof o.file === 'string' && o.file !== '' && !o.file.includes('/')
        ? { id: o.id, file: o.file }
        : fail('dataset: esiti.jsonl vuole id e file (un nome senza /) nelle righe gold-trinity'),
    )
  if (voci.length !== DOMANDE || new Set(voci.map(v => v.id)).size !== DOMANDE) fail(`dataset: esiti.jsonl vuole ${DOMANDE} domande gold-trinity registrate, senza doppioni`)
  const g = parseJson(gold.text)
  const queries = isObject(g) && Array.isArray(g.queries) ? g.queries : fail('dataset: gold_questions.json vuole queries')
  const sha256: Record<string, string> = { 'esiti.jsonl': esiti.sha256, 'gold_questions.json': gold.sha256 }
  const domande: Domanda[] = []
  for (const { id, file } of voci) {
    const pertinente = pertinenza(queries.find(x => isObject(x) && x.id === id), id)
    const reg = await leggi(`${REGISTRAZIONI}/${file}`)
    const r = parseJson(reg.text)
    const prompt = isObject(r) && isObject(r.stdin) ? r.stdin.prompt : undefined
    if (typeof prompt !== 'string') return fail(`dataset: ${file} non ha stdin.prompt`)
    const risultati = memorie(file, r).map(memoria => ({ memoria, pertinente: pertinente(memoria.text) }))
    domande.push({ id, prompt, risultati })
    sha256[`hindsight-recall/${file}`] = reg.sha256
  }
  return { domande, sha256 }
}

// Riga (§6, §9) -------------------------------------------------------------------------------------------------------

export const CLASSI = ['high', 'medium', 'low'] as const
export const DESTINI = ['iniettata', 'proposta', 'caduta'] as const
export type Classe = (typeof CLASSI)[number]
export type Destino = (typeof DESTINI)[number]
// bypass dal punteggio, anche in fail-open; classe dalla risposta valida, null per bypass, fail-open e filtro spento.
export type Risultato = { indice: number; pertinente: boolean; bypass: boolean; classe: Classe | null; destino: Destino }
export type ChiamataFiltro = { esito: Esito; errore: string | null; latenza_ms: number | null; usage: Usage | null }
// filtro null: nessuna chiamata (filtro spento o nessun candidato dopo i bypass).
export type RigaFiltro = { giro: number; id: string; completa: boolean; filtro: ChiamataFiltro | null; risultati: Risultato[] }

// I risultati della domanda tagliati a recall_max_results (§9 del recall, un bank).
export const tagliati = (d: Domanda, cfg: FiltroConfig) => d.risultati.slice(0, cfg.recall_max_results)

// Il filtro chiama Anthropic solo se è acceso e resta un candidato dopo i bypass (spec del recall §10).
export const chiama = (cfg: FiltroConfig, risultati: readonly { memoria: Memoria }[]) =>
  cfg.recall_result_filter_enabled && risultati.some(r => !bypass(r.memoria, cfg.recall_result_filter_threshold))

export type FiltroContext = {
  // La config intera: filterResults legge anche anthropic_api_key.
  cfg: Config
  http: HttpPort
  clock: ClockPort
  slot: Semaphore
  stopped: () => boolean
  stop: (provider: Provider, error: string) => void
  riga: (r: RigaFiltro) => Promise<void>
  grezza: (g: object) => Promise<void>
}

// Una riga: query del §4 (senza la soglia), taglio, filtro e scelta di produzione. Il posto nel semaforo si prende prima
// della chiamata e si rende al suo ritorno; dopo il posto la riga ricontrolla lo stop. Una riga senza chiamata non
// prende il posto e non scrive risposte grezze.
export async function filtroRow(ctx: FiltroContext, d: Domanda, giro: number): Promise<void> {
  const { cfg } = ctx
  const { query } = prepareQuery(cfg, strip(d.prompt))
  const risultati = tagliati(d, cfg)
  const posto = chiama(cfg, risultati)
  if (posto) {
    await ctx.slot.take()
    if (ctx.stopped()) {
      ctx.slot.give()
      return
    }
  }
  const rec = recording(ctx.http)
  const f = await filterResults(rec.http, ctx.clock, cfg, query, risultati.map(r => r.memoria))
  // Il segno della chiamata è classifier_model: una latenza 0 è legittima.
  const esito = f.classifier_model === null ? null : classify(f.classifier_error)
  // Lo stop prima di rendere il posto: la riga che lo prende lo vede già.
  if (esito === 'chiave') ctx.stop('anthropic', f.classifier_error ?? '')
  if (posto) ctx.slot.give()

  let filtro: ChiamataFiltro | null = null
  if (esito !== null) {
    const risposta = esito === 'timeout' ? null : rec.seen.risposta
    const errore = f.classifier_error
    await ctx.grezza({ giro, id: d.id, fornitore: 'anthropic', richiesta: rec.seen.richiesta, stato: risposta?.stato ?? null, corpo: risposta?.corpo ?? null, latenza_ms: f.classifier_latency_ms, esito, errore })
    const body = risposta && risposta.stato >= 200 && risposta.stato < 300 ? parseJson(risposta.corpo) : undefined
    filtro = { esito, errore, latenza_ms: f.classifier_latency_ms, usage: tokens(isObject(body) ? body.usage : undefined, 'input_tokens', 'output_tokens') }
  }
  // Classe dalla confidence della risposta valida; le low non tornano da filterResults: sono i candidati non
  // classificati high né medium. Destino per identità della memoria.
  const valida = esito === 'valida'
  const confidence = new Map([...f.auto, ...f.ask].map(r => [r.memory, r.confidence]))
  const { injected, toAsk } = choose(f.auto, f.ask, cfg)
  await ctx.riga({
    giro,
    id: d.id,
    completa: filtro === null || diProduzione(filtro.esito),
    filtro,
    risultati: risultati.map(({ memoria, pertinente }, indice): Risultato => {
      const b = bypass(memoria, cfg.recall_result_filter_threshold)
      return {
        indice,
        pertinente,
        bypass: b,
        classe: !valida || b ? null : (confidence.get(memoria) ?? 'low'),
        destino: injected.some(x => x.memory === memoria) ? 'iniettata' : toAsk.some(x => x.memory === memoria) ? 'proposta' : 'caduta',
      }
    }),
  })
}

// Il destino ricalcolato con la config della corsa e la scelta di produzione (§8): una riga senza chiamata o con un
// esito diverso da valida ha tutti i risultati automatici; altrimenti automatici bypass e high, da chiedere le medium.
// Le righe non hanno il testo: ogni memoria del dataset ne ha uno non vuoto (controllo di readGold), quindi un testo
// fisso dà la stessa scelta.
export function ridestina(r: RigaFiltro, cfg: FiltroConfig): RigaFiltro {
  const tutti = r.filtro === null || r.filtro.esito !== 'valida'
  const voci = r.risultati.map(x => ({ memory: { text: 'memoria' }, x }))
  const auto = voci.filter(v => tutti || v.x.bypass || v.x.classe === 'high')
  const ask = tutti ? [] : voci.filter(v => !v.x.bypass && v.x.classe === 'medium')
  const { injected, toAsk } = choose(auto, ask, cfg)
  return { ...r, risultati: voci.map((v): Risultato => ({ ...v.x, destino: injected.includes(v) ? 'iniettata' : toAsk.includes(v) ? 'proposta' : 'caduta' })) }
}

// Un candidato di ICH-194, o un risultato di righe.jsonl senza il destino; gli altri campi restano leggibili.
const isCandidato = (v: unknown): v is Record<string, unknown> & Omit<Risultato, 'destino'> =>
  isObject(v) && typeof v.indice === 'number' && Number.isInteger(v.indice) && typeof v.pertinente === 'boolean' && typeof v.bypass === 'boolean' &&
  (v.classe === null || oneOf(CLASSI, v.classe))

const isRisultato = (v: unknown): v is Risultato => isCandidato(v) && oneOf(DESTINI, v.destino)

function isRigaFiltro(o: unknown): o is RigaFiltro {
  if (!isObject(o) || typeof o.giro !== 'number' || !Number.isInteger(o.giro) || o.giro < 1 || typeof o.id !== 'string' || typeof o.completa !== 'boolean') return false
  if (!Array.isArray(o.risultati) || !o.risultati.every(isRisultato)) return false
  const f = o.filtro
  return f === null || (isObject(f) && oneOf(ESITI, f.esito) && str(f.errore) && num(f.latenza_ms) && usage(f.usage))
}

export const parseRigheFiltro = (bytes: Uint8Array, name = 'righe.jsonl') => righeJsonl(bytes, name, isRigaFiltro)

// corsa.json (§9) ------------------------------------------------------------------------------------------------------

export type CorsaFiltro = CorsaBase & { sottocomando: 'filtro'; config: FiltroConfig; domande: string[] }

export function parseCorsaFiltro(text: string, name = 'corsa.json'): CorsaFiltro {
  const o = parseJson(text)
  if (!isObject(o)) return fail(`${name}: non è un oggetto JSON`)
  if (o.sottocomando !== 'filtro') return fail(`${name}: è una corsa di ${String(o.sottocomando)}, non di filtro`)
  const config = corsaConfig(o.config, FILTRO_KEYS, pickFiltro)
  const base = corsaBase(o)
  const { domande } = o
  if (!config || !base || !Array.isArray(domande) || !domande.every(isString)) return fail(`${name}: campi mancanti o non validi`)
  // L'elenco decide righe attese e metriche (decisione A3).
  if (domande.length !== DOMANDE || new Set(domande).size !== DOMANDE) return fail(`${name}: l'elenco delle domande vuole ${DOMANDE} id diversi`)
  const { data, versione_mod, lanci, dataset, giri } = base
  return { sottocomando: 'filtro', data, versione_mod, lanci, config, dataset, giri, domande }
}

// Riferimento (§8) -----------------------------------------------------------------------------------------------------

// domande: l'elenco della corsa per le righe di ICH-194. dataset null: sha256 non registrato. max_results: K del
// riferimento, per l'avviso.
export type RiferimentoFiltro = {
  nome: string
  tipo: 'corsa' | 'ich194'
  giri: number
  domande: string[]
  dataset: Record<string, string> | null
  max_results: number
  righe: RigaFiltro[]
}

export function riferimentoCorsaFiltro(nome: string, corsaText: string, righe: Uint8Array, cfg: FiltroConfig): RiferimentoFiltro {
  const c = parseCorsaFiltro(corsaText, `${nome}/corsa.json`)
  return {
    nome,
    tipo: 'corsa',
    giri: c.giri,
    domande: c.domande,
    dataset: c.dataset,
    max_results: c.config.recall_max_results,
    righe: parseRigheFiltro(righe, `${nome}/righe.jsonl`).righe.map(r => ridestina(r, cfg)),
  }
}

// I risultati delle righe di ICH-194: tagliati a 3 come oggi, come il modello del gate in A6.
const ICH194_MAX_RESULTS = 3

// Righe di un modello di filtro.jsonl di ICH-194 convertite con la tabella del §8: fallito → esito di produzione con
// errore (fail-open), la latenza conta; destino ricalcolato con la config della corsa; nessun usage né tentativo fallito.
export function riferimentoFiltroIch194(nome: string, testo: string, domande: string[], modello: string, cfg: FiltroConfig): RiferimentoFiltro {
  const righe = jsonl(nome, testo)
    .filter(o => isObject(o) && o.modello === modello)
    .map((o): RigaFiltro => {
      if (
        !isObject(o) || typeof o.giro !== 'number' || !Number.isInteger(o.giro) || o.giro < 1 || typeof o.domanda !== 'string' || typeof o.latenza_ms !== 'number' ||
        typeof o.fallito !== 'boolean' || !Array.isArray(o.candidati) || !o.candidati.every(isCandidato)
      )
        return fail(`${nome}: riga di ${modello} senza giro, domanda, latenza_ms, fallito o candidati validi`)
      const filtro: ChiamataFiltro = { esito: o.fallito ? 'errore' : 'valida', errore: o.fallito ? 'fallito' : null, latenza_ms: o.latenza_ms, usage: null }
      const risultati = o.candidati.map((c): Risultato => ({ indice: c.indice, pertinente: c.pertinente, bypass: c.bypass, classe: c.classe, destino: 'caduta' }))
      return ridestina({ giro: o.giro, id: o.domanda, completa: true, filtro, risultati }, cfg)
    })
  if (righe.length === 0) return fail(`${nome}: nessuna riga di ${modello}`)
  return { nome, tipo: 'ich194', giri: Math.max(...righe.map(r => r.giro)), domande, dataset: null, max_results: ICH194_MAX_RESULTS, righe }
}
