// bun test spike/ich-502
import { expect, test } from 'bun:test'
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
