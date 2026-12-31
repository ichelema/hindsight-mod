// bun test spike/ich-502
import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { cadenza, esito, riassunto, tratti, volo } from './shadow.mjs'

const ev = (event, altro = {}) => ({ event, mode: 'shadow', ...altro })
const start = ev('session_start')
const config = (project = []) => ev('config', { applied: { project } })
const thr = ev('retain_skip', { reason: 'throttling' })
const gate = (altro = {}) => ev('retain_gate', { action: 'skip', reason: 'substantive', decision: 'skip', latency_ms: 1000, error: null, ...altro })
const errore = [gate({ decision: 'error', error: 'http 404' }), ev('retain_skip', { reason: 'gate_error' })]
const ORA = 3_600_000
// Un evento ogni passo secondi, se non ha già il suo ts.
const T0 = Date.parse('2026-12-31T08:00:00Z')
const orari = (eventi, passo = 600) => eventi.map((e, k) => ({ ts: new Date(T0 + k * passo * 1000).toISOString(), ...e }))
const esiti = (eventi, { nuova = true, passo, n = 3, voloMs } = {}) => tratti(orari(eventi, passo), nuova, voloMs).map(t => cadenza(t, n))
const a = (secondi, e) => ({ ...e, ts: new Date(T0 + secondi * 1000).toISOString() })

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

// La stessa mod con orari veri: turni ogni 3–120 s, gate da 2 s al limite voloMs, e il log tagliato in un momento qualsiasi
// o chiuso con dei gate in volo: dalla fine della sessione, da un reload o da un processo morto e ripreso più tardi.
const CHIUSURE = [() => [], ora => [[ora, ev('session_end')]], ora => [[ora, config()]], ora => [[ora + ORA, start]], ora => [[ora + ORA, config()]]]
function simulaTempo({ turni, caso, errori, voloMs = 95_000, chiusura = 0 }) {
  const righe = []
  const gateInVolo = []
  let [ora, count] = [T0, 0]
  const scrivi = (quando, eventi) => righe.push(...eventi.map(e => ({ ...e, ts: new Date(quando).toISOString() })))
  const finisci = fino => {
    for (const g of gateInVolo.filter(g => g.fine <= fino).sort((a, b) => a.fine - b.fine)) {
      gateInVolo.splice(gateInVolo.indexOf(g), 1)
      scrivi(g.fine, g.errore ? errore : [gate()])
      if (g.errore) count = Math.max(0, count - 1)
    }
  }
  scrivi(ora, [start])
  for (let k = 0; k < turni; k++) {
    ora += 3000 + caso() * 117_000
    finisci(ora)
    if (++count % 3 === 0) gateInVolo.push({ fine: ora + 2000 + caso() * (voloMs - 2000), errore: caso() < errori })
    else scrivi(ora, [thr])
  }
  finisci(Infinity)
  const taglio = Math.floor(T0 + caso() * (ora + voloMs + 5000 - T0))
  return [...righe.filter(e => Date.parse(e.ts) <= taglio), ...CHIUSURE[chiusura](taglio).map(([quando, e]) => ({ ...e, ts: new Date(quando).toISOString() }))]
}

test('la mod giusta non dà mai fail, con il log tagliato mentre i gate sono in volo', () => {
  const caso = seme(82)
  const visti = new Set()
  for (let i = 0; i < 30000; i++) {
    const voloMs = [95_000, 30_000, 300_000][i % 3]
    const e = esiti(simulaTempo({ turni: 1 + Math.floor(caso() * 25), caso, errori: [0, 0.2, 0.6][i % 7 % 3], voloMs, chiusura: i % 5 }), { voloMs })
    expect(e).not.toContain('fail')
    e.forEach(x => visti.add(x))
  }
  expect([...visti].sort()).toEqual(['ok', 'perso', 'unverified'])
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
})

test('gate mancanti: ancora in volo se i turni sono fitti, fail se il gate ha avuto il tempo di finire', () => {
  const sei = [start, ...Array(6).fill(thr)]
  expect(esiti(sei, { passo: 5 })).toEqual(['unverified'])
  expect(esiti(sei, { passo: 600 })).toEqual(['fail'])
  // Turni fitti, ma la sessione è andata avanti: i gate non sono più in volo.
  expect(esiti([...sei.map((e, k) => ({ ...e, ts: new Date(T0 + k * 5000).toISOString() })), { ...ev('failcheck'), ts: new Date(T0 + ORA).toISOString() }])).toEqual(['fail'])
  // Turni fitti ma troppi gate mancanti per il tempo di volo.
  expect(esiti([start, ...Array(60).fill(thr)], { passo: 5 })).toEqual(['fail'])
})

test('il limite di un gate in volo viene dai timeout di /config', () => {
  const predefiniti = { recall_banks: ['auto', 'core'], retain_gate_timeout: 20, retain_jev_timeout: 5 }
  expect(volo(predefiniti)).toBe(95_000)
  expect(volo({ ...predefiniti, retain_gate_timeout: 60 })).toBe(255_000)
  expect(volo({ ...predefiniti, retain_jev_timeout: 65 })).toBe(155_000)
  expect(volo({ ...predefiniti, recall_banks: ['a', 'b', 'c', 'd'] })).toBe(135_000)
  expect(volo({ ...predefiniti, recall_banks: [] })).toBe(75_000)
  // Due gate mancanti, partiti nei 50 s iniziali, e la sessione ancora viva a 150 s.
  const lenti = [a(0, start), ...[10, 15, 25, 30, 45, 50].map(s => a(s, thr)), a(150, ev('failcheck'))]
  expect(esiti(lenti)).toEqual(['fail'])
  expect(esiti(lenti, { voloMs: volo({ ...predefiniti, retain_gate_timeout: 60 }) })).toEqual(['unverified'])
})

test('la fine del tratto è session_end, non la sua ultima riga; un config o un session_start non provano che era vivo', () => {
  const sei = [a(0, start), ...[5, 10, 15, 20, 25, 30].map(s => a(s, thr))]
  expect(esiti([...sei, a(600, ev('session_end'))])).toEqual(['fail'])
  expect(esiti([...sei, a(40, ev('session_end'))])).toEqual(['unverified'])
  // Un processo morto a 30 s e ripreso a 600: nella maggior parte delle REPL la ripresa comincia con config.
  for (const e of [config(), start]) expect(esiti([...sei, a(600, e)])).toEqual(['unverified'])
  expect(esiti(sei)).toEqual(['unverified'])
})

test('gli errori non coprono i gate mancanti di adesso', () => {
  const primi = [a(0, start), a(2, thr), a(3, thr), ...[5, 8, 11].flatMap(s => errore.map(e => a(s, e))), a(15, gate())]
  expect(esiti([...primi, ...Array.from({ length: 16 }, (_, k) => a(600 + 600 * k, thr)), a(10_500, ev('failcheck'))])).toEqual(['fail'])
})

test('un gate di troppo è sempre un fail, anche con i turni fitti', () => {
  expect(esiti([start, thr, thr, gate(), gate()], { passo: 5 })).toEqual(['fail'])
})

test('un gate che finisce dopo un config non fa fallire nessuno dei due tratti', () => {
  expect(esiti([start, thr, thr, thr, config(), gate(), thr, gate()], { passo: 5 })).toEqual(['perso', 'unverified'])
  expect(esiti([start, ...Array(6).fill(thr), config(), gate(), gate()], { passo: 5 })).toEqual(['unverified', 'unverified'])
})

test('senza un n dichiarato la cadenza non si controlla, con un altro n vale quello', () => {
  expect(esiti([start, thr, thr, gate()], { n: null })).toEqual(['unverified'])
  expect(esiti([start, gate(), gate(), gate()], { n: 1 })).toEqual(['ok'])
  expect(esiti([start, gate(), gate(), gate()])).toEqual(['fail'])
  expect(esiti([start, thr, gate(), thr, gate()], { n: 2 })).toEqual(['ok'])
})

test('un reload chiude il tratto e quello dopo non si controlla', () => {
  expect(esiti([start, config(), config(), thr, thr, gate(), thr, config(), thr, gate()])).toEqual(['ok', 'unverified'])
})

test('dopo session_end o session_start il contatore riparte da zero', () => {
  expect(esiti([start, thr, thr, gate(), thr, ev('session_end'), start, config(), thr, thr, gate()])).toEqual(['ok', 'ok'])
  expect(esiti([config(), thr, ev('session_end'), config(), thr, thr, gate()], { nuova: false })).toEqual(['unverified', 'ok'])
})

test('sessione già aperta, n dal file di progetto o retain_error: non si controlla', () => {
  expect(esiti([thr, gate(), thr, thr, gate()], { nuova: false })).toEqual(['unverified'])
  for (const k of ['retain_every_n_turns', 'retain_gate_timeout', 'retain_jev_timeout', 'debug_log_enabled']) expect(esiti([start, config([k]), thr, thr, gate()])).toEqual(['unverified'])
  for (const k of ['mental_models_inject_ids', 'knowledge_page_mode']) expect(esiti([start, config([k]), thr, thr, gate()])).toEqual(['ok'])
  expect(esiti([start, thr, thr, ev('retain_error', { where: 'gate' })])).toEqual(['unverified'])
})

test('riassunto: conteggi e tempi del gate senza le chiamate in errore', () => {
  const s = { id: 'aaaaaaaa', nuova: true, eventi: [start, thr, thr, gate({ latency_ms: 10, decision: 'save', jev_score: 0.7, jev_latency_ms: 5, duplicates: 0, invalidate: 'ask' }), thr, thr, ...errore, gate({ latency_ms: 30, duplicates: 2 })] }
  const r = riassunto([{ ...s, eventi: orari(s.eventi) }, { id: 'bbbbbbbb', nuova: false, eventi: orari([gate({ latency_ms: 20 })]) }], 3)
  expect(r).toMatchObject({ valutate: 1, valutazioni: 4, decisioni: { skip: 2, save: 1, error: 1 }, ritiri: { ask: 1 }, errori: { 'http 404': 1 }, duplicati: 1, gate_ms: { n: 3, p50: 20, p95: 30 }, jev_ms: { n: 1, p50: 5, p95: 5 }, solo_live: {} })
})

test('i tempi di Jev usano lo stesso campione della baseline: solo le risposte con un punteggio', () => {
  const valida = gate({ jev_score: 0.7, jev_latency_ms: 150 })
  const scaduta = gate({ decision: 'error', error: 'jev: timeout', jev_score: null, jev_latency_ms: 5000 })
  const r = riassunto([{ id: 'aaaaaaaa', nuova: true, eventi: orari([valida, scaduta]) }], 3)
  expect(r).toMatchObject({ jev_ms: { n: 1, p50: 150, p95: 150 }, errori: { 'jev: timeout': 1 } })
})

test('esito: a vuoto mai PASS, un evento di live o un documento è FAIL', () => {
  const sessione = i => ({ id: `${i}`.padStart(8, '0'), nuova: true, eventi: orari([start, thr, thr, gate(), thr, thr, gate(), thr, thr, gate()]) })
  const dieci = Array.from({ length: 10 }, (_, i) => sessione(i))
  const niente = { scritti: [], riscritti: [], errori: [] }
  expect(esito(riassunto(dieci, 3), { ore: 48, documenti: niente })).toEqual({ exit: 0, testo: 'PASS', controllati: 30, soglia: true })
  expect(esito(riassunto(dieci, 3), { ore: 47, documenti: niente }).exit).toBe(3)
  expect(esito(riassunto(dieci, 3), { ore: 48, documenti: null }).exit).toBe(3)
  expect(esito(riassunto(dieci.slice(1), 3), { ore: 48, documenti: niente }).exit).toBe(3)
  expect(esito(riassunto(dieci.map(s => ({ ...s, eventi: orari([start, thr, thr]) })), 3), { ore: 48, documenti: niente }).exit).toBe(3)
  expect(esito(riassunto(dieci, 3), { ore: 48, documenti: { ...niente, scritti: ['b/x'] } }).exit).toBe(1)
  // Una ricerca non riuscita toglie il PASS, non il FAIL.
  expect(esito(riassunto(dieci, 3), { ore: 48, documenti: { ...niente, errori: ['x'] } }).exit).toBe(3)
  expect(esito(riassunto(dieci, 3), { ore: 48, documenti: { ...niente, scritti: ['b/x'], errori: ['x'] } }).exit).toBe(1)
  expect(esito(riassunto([...dieci, { id: 'cccccccc', nuova: true, eventi: orari([ev('retain_result', { mode: 'live' })]) }], 3), { ore: 48, documenti: niente }).exit).toBe(1)
})

// La CLI vera, con log finti e un server finto che ha i documenti nel bank b. rotta: le ricerche che danno 503. Il campione passa la soglia: 10 sessioni nuove da 3
// valutazioni, un turno ogni 10 minuti. Il periodo dura da 49 a 73 ore e comincia a mezzanotte UTC, quindi il giorno nel nome
// dei file basta a dire che una sessione è nata dentro.
const iso = ms => new Date(ms).toISOString()
const GIORNO = 24 * ORA
const DA = Math.floor((Date.now() - 49 * ORA) / GIORNO) * GIORNO
const cartelle = []
afterAll(() => cartelle.forEach(d => rmSync(d, { recursive: true, force: true })))
const righe = (eventi, inizio) => eventi.map((e, k) => JSON.stringify({ ts: iso(inizio + k * 600_000), ...e })).join('\n') + '\n'
const id = i => i.toString(16).padStart(8, '0')
const nome = (i, nata = DA) => `hindsight-mod-${iso(nata).slice(0, 10)}-${id(i)}.jsonl`
const campione = () => Object.fromEntries(Array.from({ length: 10 }, (_, i) => [nome(i), righe([start, thr, thr, gate(), thr, thr, gate(), thr, thr, gate()], DA + (i + 1) * ORA)]))
async function cli(file, args = ['--n', '3'], documenti = [], vecchi = [], { inizio = DA, banche = ['b'], rotta = () => false } = {}) {
  const dir = mkdtempSync(`${tmpdir()}/ich502-`)
  cartelle.push(dir)
  for (const [nome, testo] of Object.entries(file)) writeFileSync(`${dir}/${nome}`, testo)
  for (const nome of vecchi) utimesSync(`${dir}/${nome}`, new Date(DA - ORA), new Date(DA - ORA))
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const { pathname, searchParams: q } = new URL(req.url)
      if (documenti === null) return new Response('', { status: 503 })
      if (pathname === '/v1/default/banks') return Response.json({ banks: banche.map(bank_id => ({ bank_id })) })
      const bank = pathname.split('/').at(-2)
      if (rotta(bank, q)) return new Response('', { status: 503 })
      const quando = d => d[q.get('time_field') ?? 'updated_at']
      const dentro = d => quando(d) >= q.get('start_date') && (!q.has('end_date') || quando(d) < q.get('end_date'))
      // Una pagina per documento, come con un limite di 1.
      const [items, k] = [bank === 'b' ? documenti.filter(dentro) : [], Number(q.get('cursor') ?? 0)]
      return Response.json({ items: items.slice(k, k + 1), next_cursor: k + 1 < items.length ? `${k + 1}` : null })
    },
  })
  const p = Bun.spawn(['bun', `${import.meta.dirname}/shadow.mjs`, iso(inizio), ...args, '--logs', dir, '--server', `http://127.0.0.1:${server.port}`], { stdout: 'pipe', stderr: 'pipe' })
  const [out, err, exit] = [await new Response(p.stdout).text(), await new Response(p.stderr).text(), await p.exited]
  server.stop(true)
  return { exit, out, err }
}
const documento = (i, creato, scritto = creato) => ({ id: `${id(i)}-0000-4000-8000-000000000000-0123456789ab`, created_at: iso(creato), updated_at: iso(scritto) })

test('CLI: documenti cercati e assenti danno PASS, non cercati o non letti UNVERIFIED', async () => {
  expect((await cli(campione())).exit).toBe(0)
  expect(await cli(campione(), ['--n', '3', '--senza-server'])).toMatchObject({ exit: 3, out: expect.stringContaining('non cercati') })
  expect(await cli(campione(), undefined, null)).toMatchObject({ exit: 3, out: expect.stringContaining('non letti') })
})

test('CLI: una fine nel futuro o prima dell\'inizio è un uso sbagliato', async () => {
  expect((await cli(campione(), [iso(Date.now() + ORA)])).exit).toBe(2)
  expect((await cli(campione(), [iso(DA)])).exit).toBe(2)
})

test('CLI: un documento della sessione conta solo dentro il periodo', async () => {
  const fine = DA + 48.5 * ORA
  expect((await cli(campione(), [iso(fine), '--n', '3'], [documento(1, fine - ORA)])).exit).toBe(1)
  expect((await cli(campione(), [iso(fine), '--n', '3'], [documento(1, fine)])).exit).toBe(1)
  expect((await cli(campione(), [iso(fine), '--n', '3'], [documento(1, fine + 1000)])).exit).toBe(0)
})

test('CLI: il documento di una sessione senza nessuna riga del retain è un FAIL', async () => {
  const muta = righe([start, config(), ev('session_end')], DA + ORA)
  expect((await cli({ ...campione(), [nome(99)]: muta })).exit).toBe(0)
  expect(await cli({ ...campione(), [nome(99)]: muta }, undefined, [documento(99, DA + 2 * ORA)])).toMatchObject({ exit: 1, out: expect.stringContaining(`b/${id(99)}`) })
})

test('CLI: un documento di prima riscritto nel periodo toglie il PASS, senza essere un FAIL', async () => {
  const fine = DA + 48.5 * ORA
  const con = d => cli(campione(), [iso(fine), '--n', '3'], [d])
  // updated_at si muove anche per un cambio di tag: una riscrittura non prova una POST della mod.
  expect(await con(documento(1, DA - ORA, DA + ORA))).toMatchObject({ exit: 3, out: expect.stringContaining(`riscritti nel periodo: b/${id(1)}`) })
  expect((await con(documento(1, DA - 2 * ORA, DA - ORA))).exit).toBe(0)
  expect((await con(documento(1, DA + ORA, DA + 2 * ORA))).exit).toBe(1)
  // Creato nel periodo e riscritto dopo: conta come creato.
  expect((await con(documento(1, DA + ORA, fine + 1000))).exit).toBe(1)
  // L'id di una sessione senza log non dice niente sulla mod.
  expect((await con(documento(77, DA + ORA))).exit).toBe(0)
})

test('CLI: una ricerca che fallisce non nasconde un documento già trovato', async () => {
  const con = (rotta, documenti = [], banche) => cli(campione(), undefined, documenti, [], { rotta, banche })
  const per = campo => (_, q) => q.get('time_field') === campo
  const dentro = documento(1, DA + ORA)
  const trovato = expect.stringContaining(`con un log: b/${id(1)}`)
  // Il documento è nel periodo per created_at e per updated_at: basta una delle due ricerche.
  for (const campo of ['created_at', 'updated_at']) {
    expect(await con(per(campo), [dentro])).toMatchObject({ exit: 1, out: trovato })
    expect(await con(per(campo), [dentro])).toMatchObject({ out: expect.stringContaining(`non letti: b per ${campo} (http 503`) })
    expect(await con(per(campo))).toMatchObject({ exit: 3, out: expect.stringContaining('non letti: b per') })
  }
  // Una pagina dopo la prima, e un bank diverso da quello del documento.
  expect(await con((_, q) => q.has('cursor'), [dentro, documento(2, DA + ORA)])).toMatchObject({ exit: 1, out: trovato })
  for (const banche of [['a', 'b'], ['b', 'a']]) expect(await con(bank => bank === 'a', [dentro], banche)).toMatchObject({ exit: 1, out: trovato })
  // Un documento di prima e riscritto resta scritto nel rapporto.
  expect(await con(per('created_at'), [documento(1, DA - ORA, DA + ORA)])).toMatchObject({ exit: 3, out: expect.stringContaining(`riscritti nel periodo: b/${id(1)}`) })
  // Il documento trovato da tutte e due le ricerche si scrive una volta sola.
  expect(await con(undefined, [dentro])).toMatchObject({ exit: 1, out: expect.stringMatching(new RegExp(`con un log: b/${dentro.id}; `)) })
})

test('CLI: un log vuoto, a metà o con una riga rotta esclude la sua sessione, non è un FAIL', async () => {
  const intera = righe([start, thr, thr, gate(), thr, thr, thr, thr, thr], DA + ORA)
  for (const testo of ['', '{"ts":"2026-', intera.replace(/\n/, '\n{"ts":\n'), intera.replace(/"ts":"[^"]*"/, '"ts":"ieri"'), intera.replace('"event"', '"evento"')]) {
    // In più alle dieci sessioni buone: resta il loro PASS. Al posto di una delle dieci: la soglia non c'è più.
    expect(await cli({ ...campione(), [nome(99)]: testo })).toMatchObject({ exit: 0, out: expect.stringContaining(id(99)) })
    expect((await cli({ ...campione(), [nome(1)]: testo })).exit).toBe(3)
    expect((await cli({ ...campione(), [nome(99)]: testo }, undefined, [documento(99, DA + ORA)])).exit).toBe(1)
  }
  // Le valutazioni di una sessione esclusa non fanno raggiungere la soglia: qui le altre dieci ne hanno 10 su 30.
  const corti = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [nome(i), righe([start, thr, thr, gate()], DA + (i + 1) * ORA)]))
  const venti = righe([start, ...Array(20).fill([thr, thr, gate()]).flat()], DA + ORA)
  expect(await cli({ ...corti, [nome(99)]: `${venti}{\n` })).toMatchObject({ exit: 3, out: expect.stringContaining('valutazioni 30, per la soglia 10') })
  expect(await cli({ ...corti, [nome(99)]: venti })).toMatchObject({ exit: 0, out: expect.stringContaining('valutazioni 30, per la soglia 30') })
  // Quello che segue l'ultimo a capo è una riga che la mod sta scrivendo.
  expect(await cli({ ...campione(), [nome(1)]: `${campione()[nome(1)]}{"ts":"2026-` })).toMatchObject({ exit: 0, out: expect.stringContaining('fuori da soglia e cadenza: 0') })
})

test('CLI: una cartella che manca o un\'opzione sconosciuta danno 2, mai 1', async () => {
  expect((await cli(campione(), ['--boh'])).exit).toBe(2)
  const p = Bun.spawnSync(['bun', `${import.meta.dirname}/shadow.mjs`, iso(DA), '--logs', '/non/esiste', '--senza-server'])
  expect(p.exitCode).toBe(2)
})

test('CLI: senza --n la cadenza non è controllata, e l\'esito dice quanti gate lo sono', async () => {
  expect(await cli(campione(), [])).toMatchObject({ exit: 3, out: expect.stringContaining('gate nei tratti controllati: 0 su 30') })
  expect(await cli(campione())).toMatchObject({ exit: 0, out: expect.stringContaining('gate nei tratti controllati: 30 su 30') })
  expect((await cli(campione(), ['--n', '2'])).exit).toBe(1)
  for (const n of ['0', '2.5', 'tre']) expect((await cli(campione(), ['--n', n])).exit).toBe(2)
})

test('CLI: una sessione è nuova solo se il log ne mostra l\'inizio prima del retain', async () => {
  const pagina = source => ev('knowledge_page', { mode: 'live', source })
  const turni = [thr, thr, gate(), thr, thr, gate(), thr, thr, gate()]
  const con = eventi => cli({ ...campione(), [nome(1)]: righe(eventi, DA + 2 * ORA) })
  // Quasi tutte le REPL vere: session_start manca, la knowledge page no.
  for (const source of ['startup', 'clear']) expect((await con([config(), pagina(source), ...turni])).exit).toBe(0)
  // Il log acceso a sessione aperta: senza una prova dell'inizio, o con quella di una compattazione, o arrivata dopo.
  for (const eventi of [[config(), ...turni], [config(), pagina('compact'), ...turni], [config(), ...turni, pagina('startup')]]) expect((await con(eventi)).exit).toBe(3)
  // I due throttling prima del gate sono di quando il log era spento.
  expect((await cli({ ...campione(), [nome(99)]: righe([config(), gate()], DA + ORA) })).exit).toBe(0)
  expect((await cli({ ...campione(), [nome(99)]: righe([start, gate()], DA + ORA) })).exit).toBe(1)
})

test('CLI: una sessione nata prima del periodo e ripresa non è nuova, ma la sua cadenza si controlla', async () => {
  const pagina = source => ev('knowledge_page', { mode: 'live', source })
  const turni = [thr, thr, gate(), thr, thr, gate(), thr, thr, gate()]
  const { [nome(1)]: _, ...nove } = campione()
  const con = (file, opz) => cli({ ...nove, ...file }, undefined, [], [], opz)
  const nuove = k => expect.stringContaining(`nuove con almeno una valutazione ${k};`)
  // Il log era spento quando è nata: la ripresa scrive session_start, ma il nome del file porta il giorno della nascita.
  const ripresa = righe([start, config(), ...turni], DA + 2 * ORA)
  const vecchia = { [nome(1, DA - GIORNO)]: ripresa }
  expect(await con(vecchia)).toMatchObject({ exit: 3, out: nuove(9) })
  expect(await con(vecchia)).toMatchObject({ out: expect.stringContaining('gate nei tratti controllati: 30 su 30') })
  expect(await con({ [nome(1)]: ripresa })).toMatchObject({ exit: 0, out: nuove(10) })
  // Con due file vale il giorno più vecchio, in qualunque ordine la cartella li elenchi (qui dipende da quale nasce prima).
  for (const altro of [DA - GIORNO, DA + GIORNO]) {
    const due = [[nome(1, Math.min(DA, altro)), ripresa], [nome(1, Math.max(DA, altro)), righe([ev('session_end')], DA + 5 * ORA)]]
    for (const file of [due, due.toReversed()]) expect(await con(Object.fromEntries(file))).toMatchObject({ out: nuove(altro < DA ? 9 : 10) })
  }
  // Nel giorno in cui comincia il periodo il nome non dice se la sessione è nata prima o dopo: serve la knowledge page.
  const aGiornoIniziato = { inizio: DA + 60_000 }
  expect(await con({ [nome(1)]: ripresa }, aGiornoIniziato)).toMatchObject({ exit: 3, out: nuove(0) })
  for (const source of ['startup', 'clear']) expect(await con({ [nome(1)]: righe([start, pagina(source), ...turni], DA + 2 * ORA) }, aGiornoIniziato)).toMatchObject({ out: nuove(1) })
  expect(await con({ [nome(1)]: righe([start, pagina('compact'), ...turni, pagina('startup')], DA + 2 * ORA) }, aGiornoIniziato)).toMatchObject({ out: nuove(0) })
})

test('CLI senza --logs: n e i timeout vengono da /config', async () => {
  // Una sessione in più, con due gate ancora in volo dopo 100 s.
  const lenta = [[0, start], ...[10, 15, 25, 30, 45, 50].map(s => [s, thr]), [150, ev('failcheck')]].map(([s, e]) => JSON.stringify({ ts: iso(DA + ORA + s * 1000), ...e })).join('\n') + '\n'
  const casa = (options, file = { ...campione(), [nome(99)]: lenta }) => {
    const home = mkdtempSync(`${tmpdir()}/ich502-`)
    cartelle.push(home)
    mkdirSync(`${home}/.claude/mods/hindsight-mod/logs`, { recursive: true })
    for (const [nome, testo] of Object.entries(file)) writeFileSync(`${home}/.claude/mods/hindsight-mod/logs/${nome}`, testo)
    if (options) writeFileSync(`${home}/.claude/settings.json`, JSON.stringify({ pluginConfigs: { 'hindsight-mod@inline': { options } } }))
    const p = Bun.spawnSync(['bun', `${import.meta.dirname}/shadow.mjs`, iso(DA), '--n', '3', '--senza-server'], { env: { ...process.env, HOME: home } })
    return { exit: p.exitCode, out: `${p.stdout}${p.stderr}` }
  }
  expect(casa({})).toMatchObject({ exit: 1, out: expect.stringContaining('in volo al massimo 95 s') })
  expect(casa({ retain_gate_timeout: 60 })).toMatchObject({ exit: 3, out: expect.stringContaining('in volo al massimo 255 s') })
  // Un valore che la mod ignora vale il default, come nella mod.
  expect(casa({ retain_gate_timeout: -1, retain_every_n_turns: 2.5 })).toMatchObject({ exit: 1, out: expect.stringContaining('in volo al massimo 95 s') })
  expect(casa({ retain_every_n_turns: 2 })).toMatchObject({ exit: 2, out: expect.stringContaining('vale 2') })
  expect(casa(null).exit).toBe(2)
})

test('CLI: PASS con pochi gate controllati, ma il numero è scritto', async () => {
  // Nove sessioni con il valore di n dal progetto: passano la soglia, non la cadenza.
  const dubbie = Object.entries(campione()).map(([k, v], i) => [k, i === 0 ? v : v.replace('\n', `\n${JSON.stringify({ ts: iso(DA + (i + 1) * ORA), ...config(['retain_every_n_turns']) })}\n`)])
  expect(await cli(Object.fromEntries(dubbie))).toMatchObject({ exit: 0, out: expect.stringContaining('gate nei tratti controllati: 3 su 30') })
})

test('CLI: una sessione vecchia con il log ruotato non è nuova', async () => {
  const [primo, resto] = Object.entries(campione()).slice(0, 1)[0]
  const altre = Object.fromEntries(Object.entries(campione()).slice(1))
  const seguito = primo.replace('.jsonl', '-2.jsonl')
  // La prima parte è di prima del periodo e il suo file non cambia più.
  const dir = { ...altre, [primo]: righe([start, thr], DA - 5 * ORA), [seguito]: resto }
  expect((await cli(dir, undefined, [], [primo])).exit).toBe(3)
  // La prima parte non c'è: l'inizio non è provato.
  expect((await cli({ ...altre, [seguito]: resto })).exit).toBe(3)
  // Tutte e due le parti dentro il periodo: è nuova.
  expect((await cli({ ...altre, [primo]: righe([start], DA + ORA), [seguito]: righe([thr, thr, gate(), thr, thr, gate(), thr, thr, gate()], DA + 2 * ORA) })).exit).toBe(0)
})
