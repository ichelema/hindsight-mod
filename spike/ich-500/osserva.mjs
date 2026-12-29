// Spike ICH-500: il failcheck in shadow nell'uso vero. Uso: bun spike/ich-500/osserva.mjs <ISO di inizio> [ISO di fine]
// Legge i log della mod installata, i transcript di tutta la macchina, i «già mostrati» del legacy e il server; non apre
// sessioni e non scrive niente. Il confronto è per bank e per tutta la macchina: il legacy mostra un'anomalia una volta
// sola, nella prima sessione che capita, anche in claude -p.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { jsonl } from '../ich-499/testo.mjs'
import { PROVA } from '../ich-505/avvii.mjs'
import { DIR, HOME, VERO, leggiJson } from './casi.mjs'
import { attese, avvisiLegacy, percentile } from './testo.mjs'

const [da, a] = process.argv.slice(2).map(Date.parse)
if (!Number.isFinite(da) || (a !== undefined && !Number.isFinite(a))) {
  console.error('uso: bun spike/ich-500/osserva.mjs <ISO di inizio> [ISO di fine]')
  process.exit(2)
}
const fine = a ?? Date.now()
const ORE = 24
const dentro = t => t >= da && t <= fine

// Eventi della mod, una sessione per file: il nome porta i primi 8 caratteri dell'id.
const LOGS = `${realpathSync(`${HOME}/.claude/mods/hindsight-mod`)}/logs`
const sessioni = new Map()
for (const f of readdirSync(LOGS).filter(f => statSync(`${LOGS}/${f}`).mtimeMs >= da)) {
  const id = /-([0-9a-f]{8})(?:-\d+)?\.jsonl$/.exec(f)?.[1]
  const righe = jsonl(`${LOGS}/${f}`)
  const s = sessioni.get(id) ?? { prima: Infinity, eventi: [] }
  s.prima = Math.min(s.prima, ...righe.map(r => Date.parse(r.ts)))
  s.eventi.push(...righe.filter(r => r.event === 'failcheck' && dentro(Date.parse(r.ts))))
  sessioni.set(id, s)
}
const conEventi = [...sessioni.values()].filter(s => s.eventi.length)
const eventi = conEventi.flatMap(s => s.eventi)
const nuove = conEventi.filter(s => s.prima >= da).length

// I record falliti di ogni bank del server.
const record = {}
const banche = await fetch(`${VERO}/banks`).then(r => r.json())
for (const { bank_id } of banche.banks) {
  record[bank_id] = []
  for (;;) {
    const j = await fetch(`${VERO}/banks/${bank_id}/operations?status=failed&limit=100&offset=${record[bank_id].length}`).then(r => r.json())
    if (!j.operations?.length) break
    record[bank_id].push(...j.operations)
    if (record[bank_id].length >= j.total) break
  }
}

// Ogni evento contro il server com'era in quel momento: contano i record già falliti (updated_at) all'inizio del controllo.
const diversi = eventi.filter(e => {
  const t = Date.parse(e.ts) - e.ms
  const sani = e.banks.filter(b => !b.error).map(b => b.bank)
  const allora = Object.fromEntries(sani.map(b => [b, (record[b] ?? []).filter(o => Date.parse(o.updated_at ?? o.created_at) <= t)]))
  return attese(allora, t - ORE * 3_600_000).coppie.length !== e.fresh
})

// Legacy: gli avvisi nei transcript e le coppie nuove del file dei «già mostrati».
const base = `${HOME}/.claude/projects`
const avvisi = readdirSync(base).flatMap(d => {
  if (!statSync(`${base}/${d}`).isDirectory()) return []
  return readdirSync(`${base}/${d}`).filter(f => f.endsWith('.jsonl') && !f.endsWith(`${PROVA}.jsonl`) && statSync(`${base}/${d}/${f}`).mtimeMs >= da)
    .flatMap(f => avvisiLegacy(jsonl(`${base}/${d}/${f}`), x => readFileSync(x, 'utf8')).filter(x => dentro(x.t)))
})
const coppie = f => (leggiJson(f) ?? []).map(([b, t]) => `${b}|${t}`)
const prima = new Set(coppie(`${DIR}/seen.prima.json`))
const legacy = coppie(`${HOME}/.cache/trinity/hs-failcheck-seen.json`).filter(k => !prima.has(k)).sort()
const falliti = attese(Object.fromEntries(Object.entries(record).map(([b, r]) => [b, r.filter(o => dentro(Date.parse(o.updated_at ?? o.created_at)))])), da - ORE * 3_600_000).coppie

console.log(`periodo ${new Date(da).toISOString()} – ${new Date(fine).toISOString()} (${((fine - da) / 3_600_000).toFixed(1)} ore)`)
console.log(`sessioni con eventi ${conEventi.length}, di cui nuove ${nuove}; controlli ${eventi.length}; modi ${[...new Set(eventi.map(e => e.mode))]}`)
const esiti = Object.entries(Object.groupBy(eventi, e => e.outcome)).map(([k, v]) => `${k} ${v.length}`)
console.log(`esiti: ${esiti.join(', ') || 'nessuno'}`)
console.log(`bank con un errore: ${eventi.flatMap(e => e.banks.filter(b => b.error).map(b => `${e.ts} ${b.bank} ${b.error}${b.status ?? ''}`)).join('; ') || 'nessuno'}`)
const riga = (nome, v) => console.log(`  ${nome.padEnd(18)} n=${String(v.length).padStart(4)}  p50=${percentile(v, 50)}  p95=${percentile(v, 95)}  max=${Math.max(...v)}`)
console.log('durata (ms) senza errori, per bank del progetto:')
const sani = eventi.filter(e => e.banks.every(b => !b.error))
for (const [k, v] of Object.entries(Object.groupBy(sani, e => e.banks[0].bank))) riga(k, v.map(e => e.ms))
if (sani.length) riga('tutti', sani.map(e => e.ms))
console.log(`eventi con un conteggio diverso dal server: ${diversi.length}${diversi.map(e => `\n  ${e.ts} fresh=${e.fresh} ${e.banks.map(b => b.bank)}`).join('')}`)
console.log(`coppie fallite sul server nel periodo: ${falliti.length} ${falliti.join(' ')}`)
console.log(`legacy: avvisi nei transcript ${avvisi.length}, coppie nuove segnate ${legacy.length} ${legacy.join(' ')}`)
if (!falliti.length) console.log('UNVERIFIED: nessuna operazione fallita nel periodo, il confronto delle anomalie non vale come parità')
if (!existsSync(`${DIR}/seen.prima.json`)) console.log('ATTENZIONE: manca seen.prima.json, le coppie del legacy comprendono quelle di prima')
const giorni = (fine - da) / 86_400_000
console.log(`soglia (2 giorni e 10 sessioni nuove): ${giorni >= 2 && nuove >= 10 ? 'raggiunta' : 'non ancora'}`)
process.exitCode = diversi.length ? 1 : 0
