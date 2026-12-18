// Spike ICH-774, passo 1: gli insiemi di candidati del filtro con due bank, con il percorso vero di recall().
// Uso: bun spike/ich-774/candidati.ts <cartella privata sotto ~/.claude/tmp/> <cartella delle prove di ICH-503>
// Prima: il proxy in sola lettura (bun spike/ich-503/proxy.ts <dir>/proxy) e, se c'è, <dir>/prompt.jsonl di
// spike/ich-503/prompt-veri.mjs. Chiavi nell'ambiente: VOYAGE_API_KEY.
// Query, in quest'ordine:
// - log: le chiamate di ICH-503 con due bank e 5 candidati inviati (n_results - routing.bypass), fallite e passate. Per
//   le fallite il log ha i primi 300 code point dei 5 candidati: lo script li confronta con quelli di oggi (match);
// - veri: i prompt veri di questo repo (progetto hindsight-mod), l'unico con due bank;
// - gold: le 18 domande di fixtures/benchmark/gold_questions.json.
// Ogni query segue recall(): strip, soglia di recall_min_prompt_chars, prepareQuery, payload, searchBank sui due bank
// attraverso il proxy, multiRecall con Voyage (taglio a max_n compreso). Per il controllo a un bank (G3) la lista di
// ogni bank, tagliata a 5 come farebbe recall() con recall_max_results=5, senza multiRecall.
// Uscita: <dir>/insiemi.jsonl (0600) con i testi delle memorie: la cartella resta privata e si cancella a fine issue.
// Su stdout solo conteggi.
import { appendFileSync, chmodSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { bunHttp } from '../../bench/main'
import { resolveConfig } from '../../hindsight-mod/src/core/config'
import { cp, strip } from '../../hindsight-mod/src/core/knowledge-page'
import { multiRecall } from '../../hindsight-mod/src/core/multibank'
import { type Memory, payload, prepareQuery, searchBank } from '../../hindsight-mod/src/core/recall'
import { bypass } from '../../hindsight-mod/src/core/recall-filter'
import type { ClockPort } from '../../hindsight-mod/src/ports/ports'

const BANKS = ['hindsight-mod', 'trinity-project'] as const
const PROXY = 'http://127.0.0.1:18897/v1/default'
const LOG_TEXT_CHARS = 300

const [dir, ich503] = process.argv.slice(2)
if (!dir || !dir.startsWith(`${process.env.HOME}/.claude/tmp/`) || !ich503 || !existsSync(ich503)) {
  console.error('uso: bun spike/ich-774/candidati.ts <cartella sotto ~/.claude/tmp/> <cartella delle prove di ICH-503>')
  process.exit(2)
}
const voyage = (process.env.VOYAGE_API_KEY ?? '').trim()
if (voyage === '') {
  console.error('manca VOYAGE_API_KEY')
  process.exit(2)
}
chmodSync(dir, 0o700)
const out = `${dir}/insiemi.jsonl`
// --solo <id,id>: rifà solo quelle query (per esempio dopo un timeout) e aggiunge le righe; chi legge tiene l'ultima.
const soloArg = process.argv.indexOf('--solo')
const solo = soloArg === -1 ? null : new Set((process.argv[soloArg + 1] ?? '').split(','))
if (solo === null && existsSync(out)) {
  console.error(`${out} esiste già: lo script non lo sovrascrive (usa --solo <id,...> per rifare alcune query)`)
  process.exit(2)
}
if (solo === null) writeFileSync(out, '', { mode: 0o600 })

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
const cfg = { ...resolveConfig({}, undefined).config, api_base: PROXY, voyage_api_key: voyage }
const http = bunHttp(Math.max(cfg.recall_timeout, cfg.recall_rerank_timeout) * 1000)
const logText = (text: string) => cp(strip(text)).slice(0, LOG_TEXT_CHARS).join('')

// Query ---------------------------------------------------------------------------------------------------------------

type Query = { id: string; fonte: 'log' | 'veri' | 'gold'; prompt: string; fallita?: boolean; attesi?: string[] }
const queries: Query[] = []

// Eventi recall dei log di ICH-503: due bank e 5 candidati inviati.
for (const prova of readdirSync(ich503).sort()) {
  const logs = `${ich503}/${prova}/logs`
  if (!existsSync(logs)) continue
  for (const f of readdirSync(logs).sort())
    for (const l of readFileSync(`${logs}/${f}`, 'utf8').split('\n')) {
      if (!l.includes('"event":"recall"')) continue
      const e = JSON.parse(l)
      if (e.event !== 'recall' || !Array.isArray(e.banks) || e.banks.length < 2) continue
      const inviati = e.n_results - (e.routing?.bypass ?? 0)
      if (inviati !== 5 || typeof e.query !== 'string') continue
      const fallita = e.classifier_error === 'json'
      // La stessa query in più prove: una volta sola, fallita se è fallita almeno una volta.
      const prima = queries.find(x => x.prompt === e.query)
      if (prima !== undefined) {
        if (fallita && !prima.fallita) Object.assign(prima, { fallita, attesi: (e.injected ?? []).map((m: { text: string }) => m.text) })
        continue
      }
      queries.push({
        id: `L${String(queries.length + 1).padStart(2, '0')}`,
        fonte: 'log',
        prompt: e.query,
        fallita,
        ...(fallita ? { attesi: (e.injected ?? []).map((m: { text: string }) => m.text) } : {}),
      })
    }
}
const nLog = queries.length

if (existsSync(`${dir}/prompt.jsonl`))
  for (const l of readFileSync(`${dir}/prompt.jsonl`, 'utf8').split('\n')) {
    if (l.trim() === '') continue
    const r = JSON.parse(l)
    if (r.progetto === 'hindsight-mod') queries.push({ id: `V${r.id}`, fonte: 'veri', prompt: r.text })
  }

const gold = JSON.parse(readFileSync(`${import.meta.dir}/../../fixtures/benchmark/gold_questions.json`, 'utf8'))
for (const q of gold.queries) queries.push({ id: `G${q.id}`, fonte: 'gold', prompt: q.query })

// Insiemi -------------------------------------------------------------------------------------------------------------

type Candidato = { text: string; type: string | null | undefined; scores: unknown; bank: string }
const conta = { saltate: 0, errori_bank: 0, per_inviati: {} as Record<string, number>, fallite: 0, fallite_uguali: 0 }

for (const q of queries) {
  if (solo !== null && !solo.has(q.id)) continue
  const prompt = strip(q.prompt)
  if (cp(prompt).length < cfg.recall_min_prompt_chars) {
    conta.saltate++
    continue
  }
  const { query } = prepareQuery(cfg, prompt)
  const body = payload(cfg, query, await clock.now())
  // Le ricerche una volta sola: multiRecall e il controllo a un bank leggono le stesse liste.
  const found = await Promise.all(BANKS.map(b => searchBank(http, clock, cfg, b, body)))
  const banks = BANKS.map((bank, i) => {
    const f = found[i]
    return { bank, errore: typeof f === 'string' ? f : null, n: typeof f === 'string' ? null : f.length }
  })
  if (banks.some(b => b.errore !== null)) conta.errori_bank++

  // Bank di origine: multiRecall restituisce gli stessi oggetti che riceve.
  const origine = new Map<Memory, string>()
  found.forEach((f, i) => {
    if (typeof f !== 'string') for (const m of f) origine.set(m, BANKS[i] ?? '?')
  })
  const candidato = (m: Memory): Candidato => ({ text: m.text, type: m.type, scores: m.scores, bank: origine.get(m) ?? '?' })
  const merged = await multiRecall(http, clock, cfg, query, BANKS.map((name, i) => ({ name, search: () => Promise.resolve(found[i] ?? []) })))
  const risultati = merged.results.map(candidato)
  const inviati = risultati.filter(m => !bypass(m, cfg.recall_result_filter_threshold)).length
  conta.per_inviati[inviati] = (conta.per_inviati[inviati] ?? 0) + 1

  const unBank = Object.fromEntries(BANKS.map((b, i) => {
    const f = found[i]
    return [b, typeof f === 'string' ? null : f.slice(0, 5).map(candidato)]
  }))

  // Le fallite di ICH-503: stessi 5 candidati, nello stesso ordine, confrontati sui primi 300 code point.
  let uguale: boolean | null = null
  if (q.attesi !== undefined) {
    conta.fallite++
    uguale = q.attesi.length === risultati.length && q.attesi.every((t, i) => t === logText(risultati[i]?.text ?? ''))
    if (uguale) conta.fallite_uguali++
  }
  const riga = { id: q.id, fonte: q.fonte, fallita: q.fallita ?? null, uguale, query, banks, merge: merged.event.merge, rerank_error: merged.event.rerank_error ?? null, risultati, inviati, un_bank: unBank }
  appendFileSync(out, `${JSON.stringify(riga)}\n`)
  console.log(`${q.id} ${q.fonte} banks=${banks.map(b => `${b.bank}:${b.errore ?? b.n}`).join(',')} merge=${riga.merge} risultati=${risultati.length} inviati=${inviati} origine=${risultati.map(m => (m.bank === 'hindsight-mod' ? 'H' : m.bank === 'trinity-project' ? 'T' : '?')).join('')}${uguale === null ? '' : ` uguale=${uguale}`}`)
}

console.log(`query=${queries.length} (log=${nLog}) saltate=${conta.saltate} errori_bank=${conta.errori_bank} per_inviati=${JSON.stringify(conta.per_inviati)} fallite_ICH503=${conta.fallite} uguali_a_ICH503=${conta.fallite_uguali}`)
