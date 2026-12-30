// bun test spike/ich-502
import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { cadenza, esito, riassunto, tratti } from './shadow.mjs'

const ev = (event, altro = {}) => ({ event, mode: 'shadow', ...altro })
const start = ev('session_start')
const config = (project = []) => ev('config', { applied: { project } })
const thr = ev('retain_skip', { reason: 'throttling' })
const gate = (altro = {}) => ev('retain_gate', { action: 'skip', reason: 'substantive', decision: 'skip', latency_ms: 1000, error: null, ...altro })
const errore = [gate({ decision: 'error', error: 'http 404' }), ev('retain_skip', { reason: 'gate_error' })]
const esiti = (eventi, nuova = true) => tratti(eventi, nuova).map(t => cadenza(t))

// Il contatore di src/core/retain.ts: il gate finisce da 0 a 2 turni dopo, la mod rotta salta il decremento o usa un
// altro n. Le righe sono nell'ordine in cui la mod le scrive.
function simula({ turni, n = 3, decremento = true, caso, ritardo = 2, errori = 0.2 }) {
  const righe = [start]
  const inVolo = []
  let count = 0
  const finisci = t => {
    for (const g of inVolo.filter(g => g.fine <= t)) {
      inVolo.splice(inVolo.indexOf(g), 1)
      if (caso() < errori) {
        righe.push(...errore)
        if (decremento) count = Math.max(0, count - 1)
      } else righe.push(gate())
    }
  }
  for (let t = 0; t < turni; t++) {
    finisci(t - 1)
    count++
    if (count % n === 0) inVolo.push({ fine: t + Math.floor(caso() * (ritardo + 1)) })
    else righe.push(thr)
    finisci(t)
  }
  finisci(Infinity)
  return righe
}
// Generatore con seme: la prova dà sempre lo stesso esito.
const seme = s => () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)

test('la mod giusta non dà mai fail, con gate in ritardo ed errori', () => {
  const caso = seme(502)
  for (let i = 0; i < 3000; i++) expect(esiti(simula({ turni: 1 + Math.floor(caso() * 20), caso }))).not.toContain('fail')
})

test('una mod con un altro n si vede', () => {
  const caso = seme(7)
  const rotte = opz => Array.from({ length: 300 }, () => esiti(simula({ turni: 18, caso, ...opz }))).filter(e => e.includes('fail')).length
  expect(rotte({ n: 2, errori: 0 })).toBe(300)
  expect(rotte({ n: 4, errori: 0 })).toBe(300)
})

test('un tratto con errori non vale mai ok: i totali non vedono un decremento mancante', () => {
  expect(esiti(simula({ turni: 18, caso: seme(1), decremento: false, errori: 1, ritardo: 0 }))).toEqual(['unverified'])
  expect(esiti([start, thr, thr, ...errore, gate()])).toEqual(['unverified'])
  expect(esiti([start, ...Array(10).fill(thr), ...errore])).toEqual(['fail'])
})

test('un gate non visto alla fine del tratto è «perso», non un fail', () => {
  expect(esiti([start, thr, thr, thr])).toEqual(['perso'])
  expect(esiti([start, thr, thr, thr, thr, thr, thr])).toEqual(['fail'])
})

test('un reload chiude il tratto e quello dopo non si controlla', () => {
  expect(esiti([start, config(), config(), thr, thr, gate(), thr, config(), thr, gate()])).toEqual(['ok', 'unverified'])
})

test('dopo session_end o session_start il contatore riparte da zero', () => {
  expect(esiti([start, thr, thr, gate(), thr, ev('session_end'), start, config(), thr, thr, gate()])).toEqual(['ok', 'ok'])
  expect(esiti([config(), thr, ev('session_end'), config(), thr, thr, gate()], false)).toEqual(['unverified', 'ok'])
})

test('sessione già aperta, n dal file di progetto o retain_error: non si controlla', () => {
  expect(esiti([thr, gate(), thr, thr, gate()], false)).toEqual(['unverified'])
  expect(esiti([start, config(['retain_every_n_turns']), thr, gate()])).toEqual(['unverified'])
  expect(esiti([start, thr, thr, ev('retain_error', { where: 'gate' })])).toEqual(['unverified'])
})

test('riassunto: conteggi e tempi del gate senza le chiamate in errore', () => {
  const s = { id: 'aaaaaaaa', nuova: true, eventi: [start, thr, thr, gate({ latency_ms: 10, decision: 'save', jev_latency_ms: 5, duplicates: 0, invalidate: 'ask' }), thr, thr, ...errore, gate({ latency_ms: 30, duplicates: 2 })] }
  const r = riassunto([s, { id: 'bbbbbbbb', nuova: false, eventi: [gate({ latency_ms: 20 })] }])
  expect(r).toMatchObject({ valutate: 1, valutazioni: 4, decisioni: { skip: 2, save: 1, error: 1 }, ritiri: { ask: 1 }, errori: { 'http 404': 1 }, duplicati: 1, gate_ms: { n: 3, p50: 20, p95: 30 }, jev_ms: { n: 1, p50: 5, p95: 5 }, solo_live: {} })
})

test('esito: a vuoto mai PASS, un evento di live o un documento è FAIL', () => {
  const sessione = i => ({ id: `${i}`.padStart(8, '0'), nuova: true, eventi: [start, thr, thr, gate(), thr, thr, gate(), thr, thr, gate()] })
  const dieci = Array.from({ length: 10 }, (_, i) => sessione(i))
  expect(esito(riassunto(dieci), { ore: 48, documenti: [] })).toEqual({ exit: 0, testo: 'PASS', controllati: 30 })
  expect(esito(riassunto(dieci), { ore: 47, documenti: [] }).exit).toBe(3)
  expect(esito(riassunto(dieci), { ore: 48, documenti: null }).exit).toBe(3)
  expect(esito(riassunto(dieci.slice(1)), { ore: 48, documenti: [] }).exit).toBe(3)
  expect(esito(riassunto(dieci.map(s => ({ ...s, eventi: [start, thr, thr] }))), { ore: 48, documenti: [] }).exit).toBe(3)
  expect(esito(riassunto(dieci), { ore: 48, documenti: ['b/x'] }).exit).toBe(1)
  expect(esito(riassunto([...dieci, { id: 'cccccccc', nuova: true, eventi: [ev('retain_result', { mode: 'live' })] }]), { ore: 48, documenti: [] }).exit).toBe(1)
})

// La CLI vera, con log finti e un server finto che ha un solo bank. Il campione passa la soglia: 10 sessioni nuove da 3
// valutazioni, un turno ogni 10 minuti, in un periodo di 49 ore.
const ORA = 3_600_000
const iso = ms => new Date(ms).toISOString()
const DA = Date.now() - 49 * ORA
const cartelle = []
afterAll(() => cartelle.forEach(d => rmSync(d, { recursive: true, force: true })))
const righe = (eventi, inizio) => eventi.map((e, k) => JSON.stringify({ ts: iso(inizio + k * 600_000), ...e })).join('\n') + '\n'
const id = i => i.toString(16).padStart(8, '0')
const campione = () => Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`hindsight-mod-2026-12-31-${id(i)}.jsonl`, righe([start, thr, thr, gate(), thr, thr, gate(), thr, thr, gate()], DA + (i + 1) * ORA)]))
async function cli(file, args = [], documenti = []) {
  const dir = mkdtempSync(`${tmpdir()}/ich502-`)
  cartelle.push(dir)
  for (const [nome, testo] of Object.entries(file)) writeFileSync(`${dir}/${nome}`, testo)
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const { pathname, searchParams: q } = new URL(req.url)
      if (documenti === null) return new Response('', { status: 503 })
      if (pathname === '/v1/default/banks') return Response.json({ banks: [{ bank_id: 'b' }] })
      const dentro = d => d.created_at >= q.get('start_date') && (!q.has('end_date') || d.created_at < q.get('end_date'))
      return Response.json({ items: documenti.filter(dentro) })
    },
  })
  const p = Bun.spawn(['bun', `${import.meta.dirname}/shadow.mjs`, iso(DA), ...args, '--logs', dir, '--server', `http://127.0.0.1:${server.port}`], { stdout: 'pipe', stderr: 'pipe' })
  const [out, err, exit] = [await new Response(p.stdout).text(), await new Response(p.stderr).text(), await p.exited]
  server.stop(true)
  return { exit, out, err }
}
const documento = (i, quando) => ({ id: `${id(i)}-0000-4000-8000-000000000000-0123456789ab`, created_at: iso(quando) })

test('CLI: documenti cercati e assenti danno PASS, non cercati o non letti UNVERIFIED', async () => {
  expect((await cli(campione())).exit).toBe(0)
  expect(await cli(campione(), ['--senza-server'])).toMatchObject({ exit: 3, out: expect.stringContaining('non cercati') })
  expect(await cli(campione(), [], null)).toMatchObject({ exit: 3, out: expect.stringContaining('non letti') })
})

test('CLI: una fine nel futuro o prima dell\'inizio è un uso sbagliato', async () => {
  expect((await cli(campione(), [iso(Date.now() + ORA)])).exit).toBe(2)
  expect((await cli(campione(), [iso(DA)])).exit).toBe(2)
})

test('CLI: un documento della sessione conta solo dentro il periodo', async () => {
  const fine = DA + 48.5 * ORA
  expect((await cli(campione(), [iso(fine)], [documento(1, fine - ORA)])).exit).toBe(1)
  expect((await cli(campione(), [iso(fine)], [documento(1, fine)])).exit).toBe(1)
  expect((await cli(campione(), [iso(fine)], [documento(1, fine + 1000)])).exit).toBe(0)
})

test('CLI: un log vuoto, a metà o con una riga rotta esclude la sua sessione, non è un FAIL', async () => {
  const nome = i => `hindsight-mod-2026-12-31-${id(i)}.jsonl`
  const intera = righe([start, thr, thr, gate(), thr, thr, thr, thr, thr], DA + ORA)
  for (const testo of ['', '{"ts":"2026-', intera.replace(/\n/, '\n{"ts":\n'), intera.replace(/"ts":"[^"]*"/, '"ts":"ieri"'), intera.replace('"event"', '"evento"')]) {
    // In più alle dieci sessioni buone: resta il loro PASS. Al posto di una delle dieci: la soglia non c'è più.
    expect(await cli({ ...campione(), [nome(99)]: testo })).toMatchObject({ exit: 0, out: expect.stringContaining(id(99)) })
    expect((await cli({ ...campione(), [nome(1)]: testo })).exit).toBe(3)
    expect((await cli({ ...campione(), [nome(99)]: testo }, [], [documento(99, DA + ORA)])).exit).toBe(1)
  }
  // Quello che segue l'ultimo a capo è una riga che la mod sta scrivendo.
  expect(await cli({ ...campione(), [nome(1)]: `${campione()[nome(1)]}{"ts":"2026-` })).toMatchObject({ exit: 0, out: expect.stringContaining('fuori da soglia e cadenza: 0') })
})

test('CLI: una cartella che manca o un\'opzione sconosciuta danno 2, mai 1', async () => {
  expect((await cli(campione(), ['--boh'])).exit).toBe(2)
  const p = Bun.spawnSync(['bun', `${import.meta.dirname}/shadow.mjs`, iso(DA), '--logs', '/non/esiste', '--senza-server'])
  expect(p.exitCode).toBe(2)
})
