import { CATALOG, type Config, type ConfigKey, resolveConfig } from '../config'
import { isObject, oneOf } from '../recall-filter'
import { parseJson } from '../retain-gate'

// Benchmark gate (spec/benchmark/spec.md §5, §8, §9): dataset jev2, file della corsa e riferimento. Solo testi e byte:
// la lettura dei file la fa chi chiama (RunFiles in run.ts).

// Uso sbagliato, dati mancanti o non validi: il comando esce con 2 e il messaggio su stderr (§4).
export class BenchError extends Error {}

// Le chiavi del catalogo che gate legge: le sole ammesse da --set e scritte in corsa.json (§2).
export const GATE_KEYS = ['retain_gate_model', 'retain_gate_timeout', 'retain_window_max_chars', 'retain_jev_enabled', 'retain_jev_threshold', 'retain_jev_timeout'] as const
export type GateKey = (typeof GATE_KEYS)[number]
export type CorsaConfig = Pick<Config, GateKey>

export type Etichetta = 'retain' | 'skip'
export type Meta = 'selezione' | 'controllo'
export type Voce = { id: string; etichetta: Etichetta; meta: Meta }
export type Finestra = Voce & { content: string }

export const DATASET_FILES = ['windows.jsonl', 'retain_labels.jsonl', 'split.json'] as const
export type DatasetFile = { text: string; sha256: string }
export type Jev2Files = Record<(typeof DATASET_FILES)[number], DatasetFile>
export type Jev2 = { finestre: Finestra[]; sha256: Record<string, string> }

const ETICHETTE = ['retain', 'skip'] as const
const METE = ['selezione', 'controllo'] as const
const DATASET_SIZE = 200

export const fail = (msg: string): never => {
  throw new BenchError(msg)
}

// Righe JSON non vuote; windows.jsonl ha gli a capo CRLF, che JSON.parse tratta come spazi.
export function jsonl(name: string, text: string): unknown[] {
  return text
    .split('\n')
    .filter(l => l.trim() !== '')
    .map((l, i) => parseJson(l) ?? fail(`dataset: ${name}, riga ${i + 1} non è JSON`))
}

// Gli id di una lista, senza doppioni.
function unici(name: string, ids: string[]): Set<string> {
  const s = new Set(ids)
  if (s.size !== ids.length) fail(`dataset: ${name} ha id doppi`)
  return s
}

export const stessi = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every(x => b.has(x))

// Controlla che i tre file abbiano gli stessi 200 id, senza doppioni, e ogni id in una sola metà (§5). Le proporzioni
// (67/133, 100/100) non sono un controllo del codice: le guardano i test sui dati veri.
export function readJev2(files: Jev2Files): Jev2 {
  const windows = jsonl('windows.jsonl', files['windows.jsonl'].text).map(o =>
    isObject(o) && typeof o.id === 'string' && typeof o.content === 'string' ? { id: o.id, content: o.content } : fail('dataset: windows.jsonl vuole id e content stringhe'),
  )
  const labelList = jsonl('retain_labels.jsonl', files['retain_labels.jsonl'].text).map(o =>
    isObject(o) && typeof o.id === 'string' && oneOf(ETICHETTE, o.expected_action)
      ? { id: o.id, etichetta: o.expected_action }
      : fail('dataset: retain_labels.jsonl vuole id stringa e expected_action retain o skip'),
  )
  unici('retain_labels.jsonl', labelList.map(l => l.id))
  const labels = new Map(labelList.map(l => [l.id, l.etichetta]))
  const split = parseJson(files['split.json'].text)
  const half = (k: Meta): string[] => {
    const v = isObject(split) ? split[k] : undefined
    return Array.isArray(v) && v.every(x => typeof x === 'string') ? v : fail(`dataset: split.json vuole ${k} come lista di id`)
  }
  const sel = unici('split.json', half('selezione'))
  const con = unici('split.json', half('controllo'))
  if ([...sel].some(id => con.has(id))) fail('dataset: split.json ha un id in tutte e due le metà')
  const ids = unici('windows.jsonl', windows.map(w => w.id))
  const meta = new Set([...sel, ...con])
  if (ids.size !== DATASET_SIZE || !stessi(ids, new Set(labels.keys())) || !stessi(ids, meta))
    fail(`dataset: windows.jsonl, retain_labels.jsonl e split.json non hanno gli stessi ${DATASET_SIZE} id`)
  return {
    finestre: windows.map(w => ({ ...w, etichetta: labels.get(w.id) ?? fail('dataset: etichetta mancante'), meta: sel.has(w.id) ? 'selezione' : 'controllo' })),
    sha256: Object.fromEntries(DATASET_FILES.map(n => [n, files[n].sha256])),
  }
}

// Righe della corsa (§9) ------------------------------------------------------------------------------------------

// Esito di una chiamata (§4, decisione A8): valida, non_valida, timeout e rifiutata (4xx contato) sono esiti di
// produzione; errore è l'esito di produzione con errore delle righe di ICH-194; tecnico (network, 408, 429, 5xx, errori
// sconosciuti) lascia la riga incompleta; chiave è 401 o 403 e ferma la corsa. non_partito: Jev non è partito per lo stop.
export const ESITI = ['valida', 'non_valida', 'timeout', 'rifiutata', 'errore', 'tecnico', 'chiave'] as const
export type Esito = (typeof ESITI)[number]
const PRODUZIONE: readonly Esito[] = ['valida', 'non_valida', 'timeout', 'rifiutata', 'errore']
// Un esito di produzione completa la chiamata e ne conta la latenza; tecnico, chiave e non_partito no.
export const diProduzione = (e: Esito | 'non_partito') => PRODUZIONE.some(x => x === e)
export type Usage = { ingresso: number; uscita: number }
export type GateRiga = {
  esito: Esito
  errore: string | null
  azione: 'retain' | 'skip' | 'uncertain'
  motivo: string
  claims: number | null
  latenza_ms: number | null
  usage: Usage | null
}
export type JevRiga = {
  esito: Esito | 'non_partito'
  errore: string | null
  f1: number | null
  probs: Record<string, number> | null
  latenza_ms: number | null
  model: string | null
  usage: Usage | null
}
export type Riga = { giro: number; id: string; meta: Meta | null; etichetta: Etichetta | null; completa: boolean; gate: GateRiga; jev: JevRiga | null }

export const num = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v))
export const str = (v: unknown) => v === null || typeof v === 'string'
export const usage = (v: unknown) => v === null || (isObject(v) && typeof v.ingresso === 'number' && typeof v.uscita === 'number')

function isRiga(o: unknown): o is Riga {
  if (!isObject(o) || typeof o.giro !== 'number' || !Number.isInteger(o.giro) || o.giro < 1 || typeof o.id !== 'string' || typeof o.completa !== 'boolean') return false
  if (!(o.meta === null || oneOf(METE, o.meta)) || !(o.etichetta === null || oneOf(ETICHETTE, o.etichetta))) return false
  const g = o.gate
  if (!isObject(g) || !oneOf(ESITI, g.esito) || !str(g.errore) || !oneOf(['retain', 'skip', 'uncertain'], g.azione) || typeof g.motivo !== 'string') return false
  if (!num(g.claims) || !num(g.latenza_ms) || !usage(g.usage)) return false
  const j = o.jev
  if (j === null) return true
  return (
    isObject(j) && (oneOf(ESITI, j.esito) || j.esito === 'non_partito') && str(j.errore) && num(j.f1) && num(j.latenza_ms) && str(j.model) && usage(j.usage) &&
    (j.probs === null || (isObject(j.probs) && Object.values(j.probs).every(p => typeof p === 'number')))
  )
}

// righe.jsonl in byte: una coda senza a capo è una riga scritta a metà e non conta (§4). valid è la lunghezza in byte
// fino all'ultimo a capo compreso: la ripresa tronca lì prima di aggiungere.
export function righeJsonl<R>(bytes: Uint8Array, name: string, valida: (o: unknown) => o is R): { righe: R[]; valid: number } {
  const valid = bytes.lastIndexOf(10) + 1
  const righe = new TextDecoder()
    .decode(bytes.subarray(0, valid))
    .split('\n')
    .filter(l => l.trim() !== '')
    .map((l, i) => {
      const o = parseJson(l)
      return valida(o) ? o : fail(`${name}: riga ${i + 1} non valida`)
    })
  return { righe, valid }
}

export const parseRighe = (bytes: Uint8Array, name = 'righe.jsonl') => righeJsonl(bytes, name, isRiga)

// corsa.json (§9, decisione A3): config della corsa, dataset con sha256, giri, gli id con etichetta e metà e i lanci.
export type Lancio = { data: string; versione_mod: string }
// I campi di corsa.json comuni ai sottocomandi.
export type CorsaBase = { data: string; versione_mod: string; lanci: Lancio[]; dataset: Record<string, string>; giri: number }
export type Corsa = CorsaBase & { sottocomando: 'gate'; config: CorsaConfig; finestre: Voce[] }

const isVoce = (v: unknown): v is Voce => isObject(v) && typeof v.id === 'string' && oneOf(ETICHETTE, v.etichetta) && oneOf(METE, v.meta)
const isLancio = (v: unknown): v is Lancio => isObject(v) && typeof v.data === 'string' && typeof v.versione_mod === 'string'

// La config di corsa.json con la stessa validità del catalogo: una chiave mancante o non valida la rende illeggibile.
// null di una chiave «numero o vuoto» è il vuoto scritto dalla corsa: resolveConfig salta null e darebbe il default,
// quindi passa come testo vuoto, che vale vuoto.
export function corsaConfig<C>(v: unknown, keys: readonly ConfigKey[], pick: (c: Config) => C): C | undefined {
  if (!isObject(v)) return undefined
  const r = resolveConfig(Object.fromEntries(keys.map(k => [k, v[k] === null && CATALOG[k].text ? '' : v[k]])), undefined)
  if (!keys.every(k => Object.hasOwn(r.applied.config, k))) return undefined
  return pick(r.config)
}

// I campi comuni di corsa.json, letti dopo il controllo del sottocomando; undefined se uno manca o non è valido.
export function corsaBase(o: Record<string, unknown>): CorsaBase | undefined {
  const { data, versione_mod, lanci, dataset, giri } = o
  if (
    typeof data !== 'string' || typeof versione_mod !== 'string' || !Array.isArray(lanci) || !lanci.every(isLancio) ||
    !isObject(dataset) || !Object.values(dataset).every(s => typeof s === 'string') || typeof giri !== 'number' || !Number.isSafeInteger(giri) || giri < 1
  )
    return undefined
  return { data, versione_mod, lanci, dataset: Object.fromEntries(Object.entries(dataset).map(([k, v]) => [k, String(v)])), giri }
}

export const pickGate = (c: CorsaConfig): CorsaConfig => ({
  retain_gate_model: c.retain_gate_model,
  retain_gate_timeout: c.retain_gate_timeout,
  retain_window_max_chars: c.retain_window_max_chars,
  retain_jev_enabled: c.retain_jev_enabled,
  retain_jev_threshold: c.retain_jev_threshold,
  retain_jev_timeout: c.retain_jev_timeout,
})

export function parseCorsa(text: string, name = 'corsa.json'): Corsa {
  const o = parseJson(text)
  if (!isObject(o)) return fail(`${name}: non è un oggetto JSON`)
  if (o.sottocomando !== 'gate') return fail(`${name}: è una corsa di ${String(o.sottocomando)}, non di gate`)
  const config = corsaConfig(o.config, GATE_KEYS, pickGate)
  const base = corsaBase(o)
  const { finestre } = o
  if (!config || !base || !Array.isArray(finestre) || !finestre.every(isVoce)) return fail(`${name}: campi mancanti o non validi`)
  // L'elenco decide righe attese e metriche (decisione A3): un elenco vuoto o con doppioni darebbe una corsa «completa».
  if (finestre.length !== DATASET_SIZE || new Set(finestre.map(f => f.id)).size !== DATASET_SIZE) return fail(`${name}: l'elenco delle finestre vuole ${DATASET_SIZE} id diversi`)
  // L'ordine dei campi di sempre: la ripresa riscrive corsa.json da qui.
  const { data, versione_mod, lanci, dataset, giri } = base
  return { sottocomando: 'gate', data, versione_mod, lanci, config, dataset, giri, finestre }
}

// Riferimento (§8) ------------------------------------------------------------------------------------------------

// finestre null: il riferimento non ha un elenco suo e usa quello della corsa (righe di ICH-194). dataset null: sha256
// non registrato. jev falso: Jev spento nel riferimento.
export type Riferimento = {
  nome: string
  tipo: 'corsa' | 'ich194'
  modello: string
  jev: boolean
  giri: number
  finestre: Voce[]
  dataset: Record<string, string> | null
  righe: Riga[]
}

export function riferimentoCorsa(nome: string, corsaText: string, righe: Uint8Array): Riferimento {
  const c = parseCorsa(corsaText, `${nome}/corsa.json`)
  return {
    nome,
    tipo: 'corsa',
    modello: c.config.retain_gate_model,
    jev: c.config.retain_jev_enabled,
    giri: c.giri,
    finestre: c.finestre,
    dataset: c.dataset,
    righe: parseRighe(righe, `${nome}/righe.jsonl`).righe,
  }
}

// Modello del gate delle righe di luna di ICH-194: il letterale, non il default del catalogo (decisione A6).
const ICH194_MODEL = 'gpt-5.6-luna'

// Righe di luna di gate.jsonl di ICH-194 convertite con la tabella del §8: Jev solo dove il gate dice retain; model di
// Jev da riepilogo.json (riproduzione_baseline.versioni_jev), solo se la versione è una; nessun usage né tentativo
// fallito. Etichetta e metà vengono dall'elenco della corsa.
export function riferimentoIch194(nome: string, gateText: string, riepilogoText: string, finestre: Voce[]): Riferimento {
  const riepilogo = parseJson(riepilogoText)
  const base = isObject(riepilogo) ? riepilogo.riproduzione_baseline : undefined
  const versioni = isObject(base) ? base.versioni_jev : undefined
  if (!isObject(versioni)) return fail(`${nome}: riepilogo.json senza riproduzione_baseline.versioni_jev`)
  const nomi = Object.keys(versioni)
  const model = nomi.length === 1 ? (nomi[0] ?? null) : null
  const voce = new Map(finestre.map(f => [f.id, f]))
  const righe = jsonl(nome, gateText)
    .filter(o => isObject(o) && o.modello === 'luna')
    .map((o): Riga => {
      if (!isObject(o) || typeof o.giro !== 'number' || !Number.isInteger(o.giro) || typeof o.id !== 'string' || !oneOf(['retain', 'skip', 'uncertain'], o.verdetto) || typeof o.motivo !== 'string' || typeof o.latenza_ms !== 'number')
        return fail(`${nome}: riga di luna senza giro, id, verdetto, motivo o latenza_ms`)
      const nonValida = o.non_valida === true
      const errore = typeof o.errore === 'string' ? o.errore : null
      const fallita = nonValida || errore !== null
      const gate: GateRiga = {
        esito: nonValida ? 'non_valida' : errore !== null ? 'errore' : 'valida',
        errore: nonValida ? (errore ?? 'non_valida') : errore,
        azione: fallita ? 'skip' : o.verdetto,
        motivo: fallita ? 'gate_error' : o.motivo,
        claims: null,
        latenza_ms: o.latenza_ms,
        usage: null,
      }
      const j = isObject(o.jev) ? o.jev : undefined
      const jErr = j && typeof j.errore === 'string' ? j.errore : null
      const f1 = j && typeof j.f1 === 'number' ? j.f1 : null
      const jev: JevRiga | null =
        gate.azione !== 'retain' ? null
        : {
            esito: j && jErr === null && f1 !== null ? 'valida' : 'errore',
            errore: j ? (jErr ?? (f1 === null ? 'f1 assente' : null)) : 'jev assente',
            f1: jErr === null ? f1 : null,
            probs: null,
            latenza_ms: j && typeof j.latenza_ms === 'number' ? j.latenza_ms : null,
            model,
            usage: null,
          }
      const v = voce.get(o.id)
      return { giro: o.giro, id: o.id, meta: v?.meta ?? null, etichetta: v?.etichetta ?? null, completa: true, gate, jev }
    })
  if (righe.length === 0) return fail(`${nome}: nessuna riga di luna`)
  return { nome, tipo: 'ich194', modello: ICH194_MODEL, jev: true, giri: Math.max(...righe.map(r => r.giro)), finestre, dataset: null, righe }
}
