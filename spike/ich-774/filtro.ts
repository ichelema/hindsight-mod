// Spike ICH-774, passo 2: rigioca la funzione vera filterResults sugli insiemi di candidati.ts e registra la risposta
// grezza di Anthropic. Uso:
//   bun spike/ich-774/filtro.ts <dir> <piano> <etichetta> [--conta]
// - piano base: G1 (due bank, 5 candidati inviati, × 4), GB (due bank con un buco negli indici inviati: le fallite di
//   ICH-503 × 10, le altre × 5) e G3 (le query di GB, un bank alla volta con 5 risultati come recall() a un bank, × 2),
//   alternati in ordine casuale con seed fisso;
// - piano g2: sugli insiemi di GB con almeno un json (etichetta base), gli stessi candidati senza i bypass, × 5;
// - piano dopo: G1 e GB come in base, per la misura dopo la correzione.
// --conta stampa il numero di chiamate senza farle. Chiave nell'ambiente: HINDSIGHT_ANTHROPIC_API_KEY.
// Uscita: righe aggiunte a <dir>/risposte.jsonl (0600). La porta registra solo la risposta di Anthropic, non la
// richiesta, che contiene prompt e memorie. Su stdout solo conteggi ed esiti.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { bunHttp } from '../../bench/main'
import { resolveConfig } from '../../hindsight-mod/src/core/config'
import { bypass, filterResults } from '../../hindsight-mod/src/core/recall-filter'
import type { ClockPort, HttpPort } from '../../hindsight-mod/src/ports/ports'

const RIPETI = { fallita: 10, altra: 4, buco: 5, unBank: 2, g2: 5 }
const SEED = 774

const [dir, piano, etichetta] = process.argv.slice(2)
const conta = process.argv.includes('--conta')
if (!dir || !existsSync(`${dir}/insiemi.jsonl`) || !['base', 'g2', 'dopo'].includes(piano ?? '') || !etichetta || etichetta.startsWith('--')) {
  console.error('uso: bun spike/ich-774/filtro.ts <dir con insiemi.jsonl> base|g2|dopo <etichetta> [--conta]')
  process.exit(2)
}
const key = (process.env.HINDSIGHT_ANTHROPIC_API_KEY ?? '').trim()
if (!conta && key === '') {
  console.error('manca HINDSIGHT_ANTHROPIC_API_KEY')
  process.exit(2)
}

const clock: ClockPort = {
  now: async () => Date.now(),
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  after: (ms, fn) => {
    const t = setTimeout(fn, ms)
    return { cancel: () => clearTimeout(t) }
  },
  every: (ms, fn) => {
    const t = setInterval(fn, ms)
    return { cancel: () => clearInterval(t) }
  },
}
const cfg = { ...resolveConfig({}, undefined).config, anthropic_api_key: key }
const base = bunHttp(cfg.recall_result_filter_timeout * 1000)

type Candidato = { text: string; type: string | null | undefined; scores: unknown; bank: string }
type Insieme = { id: string; fonte: string; fallita: boolean | null; query: string; banks: { bank: string; errore: string | null }[]; merge: string; risultati: Candidato[]; inviati: number; un_bank: Record<string, Candidato[] | null> }
// L'ultima riga di ogni id: candidati.ts --solo aggiunge le query rifatte.
const insiemi: Insieme[] = [
  ...new Map(readFileSync(`${dir}/insiemi.jsonl`, 'utf8').split('\n').filter(l => l.trim() !== '').map(l => JSON.parse(l) as Insieme).map(s => [s.id, s])).values(),
]

// Gli indici che filterResults manda al filtro: le posizioni dei risultati non in bypass.
const threshold = resolveConfig({}, undefined).config.recall_result_filter_threshold
const indici = (l: readonly Candidato[]) => l.flatMap((m, i) => (bypass(m, threshold) ? [] : [i]))
const buco = (l: readonly Candidato[]) => {
  const ix = indici(l)
  return ix.length > 0 && !ix.every((v, j) => v === (ix[0] ?? 0) + j)
}
// Due bank senza errori e rerank di Voyage riuscito; lo stesso elenco di risultati una volta sola (L01 e Gq18 possono
// essere la stessa domanda).
const visti = new Set<string>()
const dueBank = insiemi.filter(s => {
  const k = JSON.stringify(s.risultati.map(m => m.text))
  if (s.merge !== 'voyage' || !s.banks.every(b => b.errore === null) || visti.has(k)) return false
  visti.add(k)
  return true
})
// G1 (criterio della issue): 5 candidati inviati, quindi nessun bypass e nessun buco. GB: indici inviati con un buco,
// come i 3 insiemi falliti in ICH-503 (il conteggio di ICH-503 dava 5 inviati perché il fail-open azzera routing.bypass).
const g1 = dueBank.filter(s => s.inviati === 5)
const gb = dueBank.filter(s => buco(s.risultati))

type Chiamata = { gruppo: 'G1' | 'GB' | 'G2' | 'G3'; insieme: string; variante: string | null; giro: number; query: string; risultati: Candidato[] }
const piani: Chiamata[] = []
const ripeti = (c: Omit<Chiamata, 'giro'>, n: number) => {
  for (let giro = 1; giro <= n; giro++) piani.push({ ...c, giro })
}
if (piano === 'base' || piano === 'dopo') {
  for (const s of g1) ripeti({ gruppo: 'G1', insieme: s.id, variante: null, query: s.query, risultati: s.risultati }, RIPETI.altra)
  for (const s of gb) ripeti({ gruppo: 'GB', insieme: s.id, variante: null, query: s.query, risultati: s.risultati }, s.fallita ? RIPETI.fallita : RIPETI.buco)
}
if (piano === 'base')
  for (const s of gb)
    for (const [bank, lista] of Object.entries(s.un_bank))
      if (lista !== null && lista.length > 0) ripeti({ gruppo: 'G3', insieme: s.id, variante: `bank:${bank}`, query: s.query, risultati: lista }, RIPETI.unBank)
// G2: gli insiemi di GB con almeno un json, senza i risultati in bypass: stessi candidati, indici 0..n-1 contigui.
if (piano === 'g2') {
  const righe = existsSync(`${dir}/risposte.jsonl`) ? readFileSync(`${dir}/risposte.jsonl`, 'utf8').split('\n').filter(l => l.trim() !== '').map(l => JSON.parse(l)) : []
  const conJson = new Set(righe.filter(r => r.etichetta === 'base' && r.gruppo === 'GB' && r.classifier_error === 'json').map(r => r.insieme))
  for (const s of gb.filter(x => conJson.has(x.id)))
    ripeti({ gruppo: 'G2', insieme: s.id, variante: 'senza_bypass', query: s.query, risultati: s.risultati.filter(m => !bypass(m, threshold)) }, RIPETI.g2)
}

// mulberry32 e Fisher-Yates: stesso seed, stesso ordine.
let seed = SEED
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
for (let i = piani.length - 1; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1))
  const a = piani[i]
  const b = piani[j]
  if (a !== undefined && b !== undefined) [piani[i], piani[j]] = [b, a]
}

const perGruppo = (g: string) => piani.filter(c => c.gruppo === g).length
console.log(`piano=${piano} etichetta=${etichetta} insiemi_G1=${g1.length} insiemi_GB=${gb.length} (fallite in ICH-503: ${gb.filter(s => s.fallita).map(s => s.id).join(',')}) chiamate=${piani.length} G1=${perGruppo('G1')} GB=${perGruppo('GB')} G2=${perGruppo('G2')} G3=${perGruppo('G3')}`)
if (conta) process.exit(0)

let n = 0
for (const c of piani) {
  n++
  // La risposta della sola chiamata ad Anthropic; null se non è arrivata (timeout o rete).
  let risposta: { stato: number; corpo: string } | null = null
  // Le etichette [n] che Haiku vede nel messaggio USER: solo i numeri, non il testo. Prima di ADR 0039 sono le posizioni
  // nei risultati, dopo sono 0..n-1.
  let etichette: number[] | null = null
  const http: HttpPort = {
    fetch: async (url, init) => {
      const user: string = JSON.parse(init?.body ?? '{}').messages?.[0]?.content ?? ''
      etichette = [...(user.split('\n## Memorie da classificare\n')[1] ?? '').matchAll(/(?:^|\n)\[(\d+)\] \(/g)].map(m => Number(m[1]))
      const r = await base.fetch(url, init)
      risposta = { stato: r.status, corpo: r.text }
      return r
    },
  }
  const f = await filterResults(http, clock, cfg, c.query, c.risultati)
  const indici = c.risultati.flatMap((m, i) => (bypass(m, cfg.recall_result_filter_threshold) ? [] : [i]))
  const riga = {
    etichetta,
    gruppo: c.gruppo,
    insieme: c.insieme,
    variante: c.variante,
    giro: c.giro,
    n_risultati: c.risultati.length,
    indici,
    etichette,
    banks: c.risultati.map(m => m.bank),
    classifier_candidates: f.classifier_candidates,
    classifier_error: f.classifier_error,
    classifier_latency_ms: f.classifier_latency_ms,
    routing: f.routing,
    risposta,
  }
  appendFileSync(`${dir}/risposte.jsonl`, `${JSON.stringify(riga)}\n`, { mode: 0o600 })
  console.log(`${n}/${piani.length} ${c.gruppo} ${c.insieme} ${c.variante ?? '-'} giro=${c.giro} inviati=${indici.length} errore=${f.classifier_error ?? '-'} ms=${f.classifier_latency_ms ?? '-'}`)
  // Chiave rifiutata: nessuna chiamata dopo.
  if (f.classifier_error === 'http 401' || f.classifier_error === 'http 403') {
    console.error(`chiave rifiutata (${f.classifier_error}): fermo`)
    process.exit(1)
  }
}
