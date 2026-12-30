// Spike ICH-502: il retain in shadow, letto dal log di debug della mod. Solo numeri e id, mai testi.
// Uso: bun spike/ich-502/shadow.mjs <ISO di inizio> [ISO di fine] [--logs <cartella>] [--server <url>] [--senza-server]
// Default: i log della mod installata e il server vero in lettura (nessun documento con l'id di una sessione in shadow).
// Exit: 0 PASS, 1 FAIL (cadenza sbagliata, un evento di live o un documento), 3 UNVERIFIED (soglia non raggiunta, nessun
// gate controllato o documenti non cercati), 2 uso sbagliato o dati che non si leggono.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { percentile } from '../ich-194/analisi.ts'

export const N = 3
export const SOGLIA = { ore: 48, sessioni: 10, valutazioni: 30 }
const SOLO_LIVE = ['retain_result', 'retain_question', 'retain_consent', 'invalidate_question', 'invalidate_consent']

// Il turno che avvia il gate non scrive niente e retain_gate arriva alla fine del lavoro staccato: l'ordine delle righe
// non dice a quale turno appartiene un gate. La cadenza si controlla quindi sui totali di un tratto, cioè le righe fra
// due punti in cui il contatore riparte (session_start, session_end) o può aver perso un gate (config: un reload).
// noto: il contatore all'inizio del tratto vale 0. dubbio: una riga che toglie il significato ai totali.
export function tratti(eventi, nuova) {
  const out = []
  let t
  const apri = noto => out.push((t = { noto, dubbio: false, throttling: 0, gate: 0, errori: 0 }))
  const vuoto = () => t.throttling + t.gate === 0
  apri(nuova)
  for (const e of eventi) {
    if (e.event === 'session_start' || e.event === 'session_end') {
      if (vuoto()) t.noto = true
      else apri(true)
    } else if (e.event === 'config') {
      if (!vuoto()) apri(false)
      if (e.applied?.project?.includes('retain_every_n_turns')) t.dubbio = true
    } else if (e.event === 'retain_error') t.dubbio = true
    else if (e.event === 'retain_gate') t.gate++
    else if (e.event === 'retain_skip' && e.reason === 'throttling') t.throttling++
    else if (e.event === 'retain_skip' && e.reason === 'gate_error') t.errori++
  }
  return out.filter(x => x.throttling + x.gate > 0)
}

// ok, perso (torna solo se l'ultimo gate del tratto non ha lasciato la sua riga), fail, unverified.
// Con W finestre ed E errori il contatore finisce a c = W − E, e ogni errore può far toccare di nuovo un multiplo di n:
// i gate partiti stanno fra floor(c/n) e floor(c/n) + E. In quel margine sta anche una mod che non toglie 1 dopo un errore:
// un tratto con errori può solo fallire, il «contatore − 1» si prova in laboratorio leggendo lo store.
export function cadenza(t, n = N) {
  if (!t.noto || t.dubbio) return 'unverified'
  const torna = persi => {
    const partiti = t.gate + persi
    const minimo = Math.floor((t.throttling + partiti - t.errori) / n)
    return partiti >= minimo && partiti <= minimo + t.errori
  }
  if (!torna(0) && !torna(1)) return 'fail'
  if (t.errori > 0) return 'unverified'
  return torna(0) ? 'ok' : 'perso'
}

const conta = xs => Object.fromEntries([...Map.groupBy(xs, x => x)].map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]))
const tempi = xs => ({ n: xs.length, p50: percentile(xs, 50), p95: percentile(xs, 95) })

// sessioni: [{ id, nuova, eventi, incompleta? }] con gli eventi del periodo in ordine di ts. incompleta: una riga del log
// non si legge, quindi la sessione non conta per la soglia né per la cadenza.
export function riassunto(sessioni) {
  const gate = sessioni.flatMap(s => s.eventi.filter(e => e.event === 'retain_gate'))
  const skip = sessioni.flatMap(s => s.eventi.filter(e => e.event === 'retain_skip'))
  const pezzi = sessioni.flatMap(s => tratti(s.eventi, s.nuova).map(t => ({ id: s.id, ...t, esito: s.incompleta ? 'unverified' : cadenza(t) })))
  return {
    valutate: sessioni.filter(s => s.nuova && !s.incompleta && s.eventi.some(e => e.event === 'retain_gate')).length,
    valutazioni: gate.length,
    decisioni: conta(gate.map(g => g.decision)),
    ritiri: conta(gate.flatMap(g => g.invalidate ?? [])),
    motivi: conta(gate.map(g => `${g.action}/${g.reason}`)),
    errori: conta(gate.flatMap(g => g.error ?? [])),
    duplicati: gate.filter(g => g.duplicates > 0).length,
    salti: conta(skip.map(s => s.reason)),
    // Come la baseline (doc/baseline-legacy/analizza-log.mjs): il gate senza le chiamate in errore, Jev con tutte.
    gate_ms: tempi(gate.filter(g => !g.error && Number.isFinite(g.latency_ms)).map(g => g.latency_ms)),
    jev_ms: tempi(gate.filter(g => Number.isFinite(g.jev_latency_ms)).map(g => g.jev_latency_ms)),
    solo_live: conta(sessioni.flatMap(s => s.eventi.filter(e => SOLO_LIVE.includes(e.event) || (e.event.startsWith('retain') && e.mode === 'live')).map(e => e.event))),
    pezzi,
  }
}

// documenti: gli id trovati, null se nessuno li ha cercati o letti.
export function esito(r, { ore, documenti }) {
  const controllati = r.pezzi.filter(p => p.esito === 'ok' || p.esito === 'perso').reduce((s, p) => s + p.gate, 0)
  const falliti = r.pezzi.filter(p => p.esito === 'fail')
  if (falliti.length || Object.keys(r.solo_live).length || documenti?.length) return { exit: 1, testo: 'FAIL', controllati }
  const soglia = ore >= SOGLIA.ore && r.valutate >= SOGLIA.sessioni && r.valutazioni >= SOGLIA.valutazioni
  if (controllati === 0 || !soglia || documenti === null) return { exit: 3, testo: 'UNVERIFIED', controllati }
  return { exit: 0, testo: 'PASS', controllati }
}

const ts = e => Date.parse(e?.ts)

function leggi(logs, da, a) {
  const per = new Map()
  for (const f of readdirSync(logs).filter(f => f.endsWith('.jsonl') && statSync(`${logs}/${f}`).mtimeMs >= da)) {
    const id = /-([0-9a-f]{8})(?:-\d+)?\.jsonl$/.exec(f)?.[1]
    if (!id) continue
    const s = per.get(id) ?? { righe: [], incompleta: false }
    // Il log è vivo: quello che segue l'ultimo a capo è una riga che la mod sta scrivendo.
    const testi = readFileSync(`${logs}/${f}`, 'utf8').split('\n').slice(0, -1)
    for (const l of testi) {
      let e
      try {
        e = JSON.parse(l)
      } catch {}
      if (typeof e?.event === 'string' && Number.isFinite(ts(e))) s.righe.push(e)
      else s.incompleta = true
    }
    if (testi.length === 0) s.incompleta = true
    per.set(id, s)
  }
  return [...per].map(([id, { righe, incompleta }]) => {
    const eventi = righe.toSorted((x, y) => ts(x) - ts(y))
    return { id, incompleta, nuova: ts(eventi[0]) >= da, eventi: eventi.filter(e => ts(e) >= da && ts(e) <= a) }
  })
}

// Il server non registra le richieste: una POST della mod si riconosce dal document_id, <id della sessione>-<12 hex>.
async function documentiDi(server, ids, da, a) {
  const base = `${server}/v1/default/banks`
  const json = async url => {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!r.ok) throw new Error(`http ${r.status} da ${url}`)
    return r.json()
  }
  const trovati = []
  for (const { bank_id } of (await json(base)).banks) {
    let cursor
    do {
      const q = new URLSearchParams({ time_field: 'created_at', start_date: new Date(da).toISOString(), end_date: new Date(a + 1).toISOString(), limit: '1000', ...(cursor ? { cursor } : {}) })
      const r = await json(`${base}/${encodeURIComponent(bank_id)}/documents?${q}`)
      for (const d of r.items) if (/^[0-9a-f-]{36}-[0-9a-f]{12}$/.test(d.id) && ids.has(d.id.slice(0, 8))) trovati.push(`${bank_id}/${d.id}`)
      cursor = r.next_cursor
    } while (cursor)
  }
  return trovati
}

async function main() {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: { logs: { type: 'string' }, server: { type: 'string', default: 'http://127.0.0.1:8888' }, 'senza-server': { type: 'boolean', default: false } },
  })
  const ora = Date.now()
  const [da, a = ora] = positionals.map(Date.parse)
  if (!(da < a) || a > ora || positionals.length > 2) throw new Error('il periodo vuole un inizio, e una fine dopo l\'inizio e non nel futuro')
  const logs = o.logs ?? `${realpathSync(`${process.env.HOME}/.claude/mods/hindsight-mod`)}/logs`
  const lette = leggi(logs, da, a)
  const incompleti = lette.filter(s => s.incompleta).map(s => s.id)
  const sessioni = lette.filter(s => s.eventi.some(e => e.event.startsWith('retain')))
  const r = riassunto(sessioni)
  let [documenti, cercati] = [null, 'non cercati']
  if (!o['senza-server'])
    try {
      // Anche le sessioni incomplete: la riga che non si legge può essere del retain.
      documenti = await documentiDi(o.server, new Set([...sessioni.map(s => s.id), ...incompleti]), da, a)
      cercati = documenti.join(', ') || '0'
    } catch (e) {
      cercati = `non letti (${e.message})`
    }
  const ore = (a - da) / 3_600_000
  const e = esito(r, { ore, documenti })
  console.log(`periodo ${new Date(da).toISOString()} – ${new Date(a).toISOString()} (${ore.toFixed(1)} ore)`)
  console.log(`sessioni con eventi del retain ${sessioni.length}, nuove con almeno una valutazione ${r.valutate}; valutazioni ${r.valutazioni}`)
  for (const k of ['decisioni', 'ritiri', 'motivi', 'errori', 'salti', 'gate_ms', 'jev_ms', 'solo_live']) console.log(`${k}: ${JSON.stringify(r[k])}`)
  console.log(`valutazioni con un duplicato: ${r.duplicati}`)
  console.log(`cadenza, tratti: ${JSON.stringify(conta(r.pezzi.map(p => p.esito)))}; gate nei tratti controllati: ${e.controllati}`)
  for (const p of r.pezzi.filter(p => p.esito === 'fail')) console.log(`  FAIL ${p.id}: throttling ${p.throttling}, gate ${p.gate}, errori ${p.errori}`)
  console.log(`sessioni con una riga che non si legge, fuori da soglia e cadenza: ${incompleti.join(', ') || '0'}`)
  console.log(`documenti scritti da sessioni in shadow: ${cercati}`)
  console.log(`soglia (${SOGLIA.ore} ore, ${SOGLIA.sessioni} sessioni nuove con una valutazione, ${SOGLIA.valutazioni} valutazioni): ${ore >= SOGLIA.ore && r.valutate >= SOGLIA.sessioni && r.valutazioni >= SOGLIA.valutazioni ? 'raggiunta' : 'non ancora'}`)
  console.log(e.testo)
  return e.exit
}

if (import.meta.main)
  process.exit(
    await main().catch(e => {
      // Senza dati non c'è un FAIL: un errore di lettura o di uso è 2.
      console.error(`shadow: ${e.message}\nuso: bun spike/ich-502/shadow.mjs <ISO di inizio> [ISO di fine] [--logs <cartella>] [--server <url>] [--senza-server]`)
      return 2
    }),
  )
