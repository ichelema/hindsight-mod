// Spike ICH-500: il failcheck in shadow nell'uso vero. Uso: bun spike/ich-500/osserva.mjs <ISO di inizio> [ISO di fine]
// Legge i log della mod installata, i transcript di tutta la macchina, i «già mostrati» del legacy e il server; non apre
// sessioni e non scrive niente. Il confronto è per bank e per tutta la macchina: il legacy mostra un'anomalia una volta
// sola, nella prima sessione che capita, anche in claude -p.
// Exit: 0 PASS, 1 FAIL (una differenza), 3 UNVERIFIED (nessuna anomalia vista da tutti e due, o un dato che manca).
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { percentile } from '../ich-194/analisi.ts'
import { HOME } from '../ich-499/comune.mjs'
import { jsonl } from '../ich-499/testo.mjs'
import { PROVA } from '../ich-505/avvii.mjs'
import { DIR, VERO, coppieLegacy, falliti } from './casi.mjs'
import { attese, avvisiLegacy, esito, massimo, minuti, parita, righeAvvisi, somma, unici } from './testo.mjs'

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

// Legacy: gli avvisi nei transcript, una volta sola per uuid (un fork copia le righe della madre), e le coppie nuove del file
// dei «già mostrati». Il legacy toglie dal file le coppie vecchie, un transcript può sparire: vale il numero più alto.
const base = `${HOME}/.claude/projects`
const leggi = f => (existsSync(f) ? readFileSync(f, 'utf8') : null)
const avvisi = unici(readdirSync(base).flatMap(d => {
  if (!statSync(`${base}/${d}`).isDirectory()) return []
  return readdirSync(`${base}/${d}`).filter(f => f.endsWith('.jsonl') && !f.endsWith(`${PROVA}.jsonl`) && statSync(`${base}/${d}/${f}`).mtimeMs >= da)
    .flatMap(f => avvisiLegacy(righeAvvisi(readFileSync(`${base}/${d}/${f}`, 'utf8')), leggi, dentro))
}))
const persi = avvisi.filter(x => x.testo === null).length
const prima = new Set(coppieLegacy(`${DIR}/seen.prima.json`))
const viste = coppieLegacy(`${HOME}/.cache/trinity/hs-failcheck-seen.json`)

// I record falliti di ogni bank del server, letti dopo il file del legacy: una coppia che il legacy ha già segnato c'è di sicuro.
const { banks } = await fetch(`${VERO}/banks`).then(r => r.json())
const record = Object.fromEntries(await Promise.all(banks.map(async b => [b.bank_id, await falliti(VERO, b.bank_id)])))

// Ogni evento contro il server com'era in quel momento: contano i record già falliti (updated_at) all'inizio del controllo.
const diversi = eventi.filter(e => {
  const t = Date.parse(e.ts) - e.ms
  const sani = e.banks.filter(b => !b.error).map(b => b.bank)
  const allora = Object.fromEntries(sani.map(b => [b, (record[b] ?? []).filter(o => Date.parse(o.updated_at ?? o.created_at) <= t)]))
  return attese(allora, t - ORE * 3_600_000).coppie.length !== e.fresh
})

// Le coppie fallite nel periodo; quelle di prima di `da` non si confrontano, il legacy può averle già mostrate. Se ce n'è una
// nello stesso minuto di una del periodo, quel minuto è dubbio.
const limite = da - ORE * 3_600_000
const fallito = o => Date.parse(o.updated_at ?? o.created_at)
const coppie = tieni => attese(Object.fromEntries(Object.entries(record).map(([b, r]) => [b, r.filter(tieni)])), limite).coppie
const nelPeriodo = coppie(o => dentro(fallito(o)))
// Il file del legacy arriva fino a oggi: con una fine passata, le coppie fallite dopo non contano.
const dopo = new Set(coppie(o => fallito(o) > fine))
const legacy = viste.filter(k => !prima.has(k) && !dopo.has(k))
const minuto = k => k.slice(0, k.indexOf('|') + 17)
const segnate = somma(legacy.map(k => new Map([[minuto(k), 1]])))
const note = new Set(Object.entries(record).flatMap(([b, r]) => r.map(o => minuto(`${b}|${o.created_at}`))))
const diPrima = new Set(coppie(o => fallito(o) < da).map(minuto))
const vedeva = (e, bank, created, quando) => {
  const t = Date.parse(e.ts) - e.ms
  return e.banks.some(b => b.bank === bank && !b.error) && quando <= t && created >= t - ORE * 3_600_000
}
const server = nelPeriodo.map(k => {
  const [bank, created] = k.split('|')
  const quando = Math.max(...record[bank].filter(o => o.created_at === created).map(fallito))
  return { k: minuto(k), controllata: eventi.some(e => vedeva(e, bank, Date.parse(created), quando)) }
})
// Per la mod vale l'ora in cui il controllo è partito, come per la finestra: ts è l'ora in cui è finito.
const p = parita(server, massimo(eventi.map(e => minuti(e.text, Date.parse(e.ts) - e.ms, note))),
  massimo([somma(avvisi.map(x => minuti(x.testo, x.t, note))), segnate]), { dubbie: diPrima, persi })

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
console.log(`coppie fallite sul server nel periodo: ${nelPeriodo.length} ${nelPeriodo.join(' ')}`)
console.log(`legacy: avvisi nei transcript ${avvisi.length}, coppie nuove segnate ${legacy.length} ${legacy.join(' ')}`)
if (persi) console.log(`ATTENZIONE: ${persi} avvisi lunghi del legacy senza il file del testo, contano solo le coppie segnate e PASS non è possibile`)
console.log(`anomalie viste da mod e legacy: ${p.confrontate}; mai controllate dalla mod: ${p.mai}`)
for (const nome of ['diverse', 'ambigue']) console.log(`${nome}: ${p[nome].length}${p[nome].map(x => `\n  ${JSON.stringify(x)}`).join('')}`)
if (!existsSync(`${DIR}/seen.prima.json`)) console.log('ATTENZIONE: manca seen.prima.json, le coppie del legacy comprendono quelle di prima')
const giorni = (fine - da) / 86_400_000
console.log(`soglia (2 giorni e 10 sessioni nuove): ${giorni >= 2 && nuove >= 10 ? 'raggiunta' : 'non ancora'}`)
const { nome, exit } = esito(p, { diversi: diversi.length, persi })
const perche = p.ambigue.length || persi ? 'il confronto non è completo (ambigue o avvisi persi)' : 'nessuna anomalia vista da tutti e due'
console.log(`${nome}${nome === 'UNVERIFIED' ? `: ${perche}, non vale come parità` : ''}`)
process.exitCode = exit
