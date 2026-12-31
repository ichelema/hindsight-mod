// Spike ICH-502: il retain in shadow, letto dal log di debug della mod. Solo numeri e id, mai testi.
// Uso: bun spike/ich-502/shadow.mjs <ISO di inizio> [ISO di fine] --n <retain_every_n_turns> [--logs <cartella>]
//      [--server <url>] [--senza-server]
// --n: il valore di /config per tutto il periodo. Il log porta i nomi delle chiavi, non i valori: senza --n la cadenza
// non si controlla. Anche i timeout del gate e di Jev e i bank del recall sono quelli di /config adesso, con --logs i default.
// Default: i log della mod installata e il server vero in lettura (nessun documento con l'id di una sessione).
// Exit: 0 PASS, 1 FAIL (cadenza sbagliata, un evento di live o un documento), 3 UNVERIFIED (soglia non raggiunta, nessun
// gate controllato, documenti non cercati, non letti tutti, o di prima e riscritti), 2 uso sbagliato o dati che non si leggono.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { resolveConfig } from '../../hindsight-mod/src/core/config.ts'
import { percentile } from '../ich-194/analisi.ts'

const config = opzioni => resolveConfig(opzioni, undefined).config
// Quanto può durare il lavoro staccato di un gate nel caso peggiore (spec/retain/spec.md §15): un recall per bank, il
// completamento e il gate con lo stesso timeout, Jev, e 10 s per il resto. Con i default 95 s.
export const volo = c => ((Math.max(1, c.recall_banks.length) + 2) * c.retain_gate_timeout + c.retain_jev_timeout + 10) * 1000
const VOLO_MS = volo(config({}))
export const SOGLIA = { ore: 48, sessioni: 10, valutazioni: 30 }
const ts = e => Date.parse(e?.ts)
const SOLO_LIVE = ['retain_result', 'retain_question', 'retain_consent', 'invalidate_question', 'invalidate_consent']

// Il turno che avvia il gate non scrive niente e retain_gate arriva alla fine del lavoro staccato: l'ordine delle righe
// non dice a quale turno appartiene un gate. La cadenza si controlla quindi sui totali di un tratto, cioè le righe fra
// due punti in cui il contatore riparte (session_start, session_end, la pagina di avvio) o può aver perso un gate (config:
// un reload).
// noto: il contatore all'inizio del tratto vale 0. dubbio: una riga che toglie il significato ai totali. recenti: i
// throttling che possono avere accanto un gate ancora in volo alla fine del tratto. La fine è session_end, se c'è,
// altrimenti l'ultima riga: un config o un session_start possono venire da un processo nuovo, dopo la morte di quello del
// tratto.
const NON_NOTI = ['retain_every_n_turns', 'retain_gate_timeout', 'retain_jev_timeout', 'debug_log_enabled']
// La knowledge page di un avvio o di /clear: la mod la scrive per un id nuovo, non dopo un reload o --resume.
const pagina = e => e.event === 'knowledge_page' && ['startup', 'clear'].includes(e.source)
export function tratti(eventi, voloMs = VOLO_MS) {
  const out = []
  let t
  const apri = noto => out.push((t = { noto, dubbio: false, turni: [], gate: 0, errori: 0, ultimo: 0 }))
  const vuoto = () => t.turni.length + t.gate === 0
  apri(false)
  for (const e of eventi) {
    if (e.event === 'session_start' || e.event === 'session_end') {
      if (e.event === 'session_end') t.ultimo = ts(e)
      if (vuoto()) t.noto = true
      else apri(true)
    } else if (pagina(e)) {
      if (vuoto()) t.noto = true
    } else if (e.event === 'config') {
      if (!vuoto()) apri(false)
      if (e.applied?.project?.some(k => NON_NOTI.includes(k))) t.dubbio = true
    } else if (e.event === 'retain_error') t.dubbio = true
    else if (e.event === 'retain_gate') t.gate++
    else if (e.event === 'retain_skip' && e.reason === 'throttling') t.turni.push(ts(e))
    else if (e.event === 'retain_skip' && e.reason === 'gate_error') t.errori++
    t.ultimo = ts(e)
  }
  return out.filter(x => x.turni.length + x.gate > 0).map(({ turni, ultimo, ...x }) => ({ ...x, throttling: turni.length, recenti: turni.filter(x => x > ultimo - voloMs).length }))
}

// ok, perso (torna se l'ultimo gate del tratto non ha lasciato la sua riga), fail, unverified.
// Con W finestre ed E errori il contatore finisce a c = W − E, e ogni errore può far toccare di nuovo un multiplo di n:
// i gate partiti stanno fra floor(c/n) e floor(c/n) + E. In quel margine sta anche una mod che non toglie 1 dopo un errore:
// un tratto con errori può solo fallire, il «contatore − 1» si prova in laboratorio leggendo lo store.
// I gate si sovrappongono (ADR 0010): alla fine del tratto possono mancarne diversi, non più di quanti ne partono fra i
// throttling recenti. Un gate ripartito per un errore, senza throttling in mezzo, non ne aggiunge: è già nel margine E di
// torna. Con più di un gate mancante la cadenza non è provata e non è smentita.
export function cadenza(t, n) {
  if (!n || !t.noto || t.dubbio) return 'unverified'
  const torna = persi => {
    const partiti = t.gate + persi
    const minimo = Math.floor((t.throttling + partiti - t.errori) / n)
    return partiti >= minimo && partiti <= minimo + t.errori
  }
  const inVolo = n > 1 ? Math.floor(t.recenti / (n - 1)) + 1 : 0
  let persi = 0
  while (persi <= inVolo && !torna(persi)) persi++
  if (persi > inVolo) return 'fail'
  if (t.errori > 0 || persi > 1) return 'unverified'
  return persi === 0 ? 'ok' : 'perso'
}

const conta = xs => Object.fromEntries([...Map.groupBy(xs, x => x)].map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]))
const tempi = xs => ({ n: xs.length, p50: percentile(xs, 50), p95: percentile(xs, 95) })

// sessioni: [{ id, nuova, eventi, incompleta? }] con gli eventi del periodo in ordine di ts. incompleta: una riga del log
// non si legge, quindi la sessione non conta per la soglia né per la cadenza.
export function riassunto(sessioni, n, voloMs) {
  const valutazioni = xs => xs.flatMap(s => s.eventi.filter(e => e.event === 'retain_gate'))
  const integre = sessioni.filter(s => !s.incompleta)
  const gate = valutazioni(sessioni)
  const skip = sessioni.flatMap(s => s.eventi.filter(e => e.event === 'retain_skip'))
  const pezzi = sessioni.flatMap(s => tratti(s.eventi, voloMs).map(t => ({ id: s.id, ...t, esito: s.incompleta ? 'unverified' : cadenza(t, n) })))
  return {
    valutate: integre.filter(s => s.nuova && valutazioni([s]).length > 0).length,
    valutazioni: gate.length,
    valide: valutazioni(integre).length,
    decisioni: conta(gate.map(g => g.decision)),
    ritiri: conta(gate.flatMap(g => g.invalidate ?? [])),
    motivi: conta(gate.map(g => `${g.action}/${g.reason}`)),
    errori: conta(gate.flatMap(g => g.error ?? [])),
    duplicati: gate.filter(g => g.duplicates > 0).length,
    salti: conta(skip.map(s => s.reason)),
    // Come la baseline (doc/baseline-legacy/analizza-log.mjs): il gate senza le chiamate in errore, Jev solo con
    // un punteggio. Gli errori di tutti e due stanno in errori.
    gate_ms: tempi(gate.filter(g => !g.error && Number.isFinite(g.latency_ms)).map(g => g.latency_ms)),
    jev_ms: tempi(gate.filter(g => Number.isFinite(g.jev_score) && Number.isFinite(g.jev_latency_ms)).map(g => g.jev_latency_ms)),
    solo_live: conta(sessioni.flatMap(s => s.eventi.filter(e => SOLO_LIVE.includes(e.event) || (e.event.startsWith('retain') && e.mode === 'live')).map(e => e.event))),
    pezzi,
  }
}

// documenti: gli id scritti e riscritti trovati da documentiDi e le sue ricerche non riuscite, null se nessuno li ha cercati
// o l'elenco dei bank non si legge. Un documento trovato resta un FAIL anche se altre ricerche non sono riuscite.
export function esito(r, { ore, documenti }) {
  const controllati = r.pezzi.filter(p => p.esito === 'ok' || p.esito === 'perso').reduce((s, p) => s + p.gate, 0)
  const falliti = r.pezzi.filter(p => p.esito === 'fail')
  const soglia = ore >= SOGLIA.ore && r.valutate >= SOGLIA.sessioni && r.valide >= SOGLIA.valutazioni
  if (falliti.length || Object.keys(r.solo_live).length || documenti?.scritti.length) return { exit: 1, testo: 'FAIL', controllati, soglia }
  if (controllati === 0 || !soglia || !documenti || documenti.riscritti.length || documenti.errori.length) return { exit: 3, testo: 'UNVERIFIED', controllati, soglia }
  return { exit: 0, testo: 'PASS', controllati, soglia }
}

// Nuova è una sessione nata nel periodo, e la prova è la pagina di avvio. session_start no: lo scrive anche la ripresa di una
// sessione vecchia, e il giorno nel nome del file (UTC) può essere quello della ripresa, se $.session.usage() non risponde.
// Un giorno di prima, invece, esclude la nascita nel periodo. La pagina arriva dopo la nascita, di solito entro pochi secondi:
// il margine lascia fuori una sessione nata poco prima dell'inizio.
const MARGINE_MS = 10 * 60_000
const GIORNO_MS = 24 * 3_600_000

function leggi(logs, da, a) {
  const per = new Map()
  // Tutte le parti di ogni sessione attiva nel periodo: la prima di un log ruotato può essere ferma da prima.
  const parti = readdirSync(logs).flatMap(f => {
    const [, giorno, id, parte] = /-(\d{4}-\d\d-\d\d)-([0-9a-f]{8})(-\d+)?\.jsonl$/.exec(f) ?? []
    return id ? [{ f, id, giorno: Date.parse(giorno), prima: !parte, viva: statSync(`${logs}/${f}`).mtimeMs >= da }] : []
  })
  const vive = new Set(parti.filter(p => p.viva).map(p => p.id))
  for (const { f, id, giorno, prima } of parti.filter(p => vive.has(p.id))) {
    const s = per.get(id) ?? { righe: [], incompleta: false, inizio: false, giorno }
    s.inizio ||= prima
    s.giorno = Math.min(s.giorno, giorno)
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
  return [...per].map(([id, { righe, incompleta, inizio, giorno }]) => {
    const eventi = righe.toSorted((x, y) => ts(x) - ts(y))
    const primo = eventi.findIndex(e => e.event.startsWith('retain'))
    const prima = primo < 0 ? eventi : eventi.slice(0, primo)
    const nuova = inizio && prima.some(pagina) && ts(eventi[0]) >= da + MARGINE_MS && giorno + GIORNO_MS > da
    return { id, incompleta, nuova, eventi: eventi.filter(e => ts(e) >= da && ts(e) <= a) }
  })
}

// Il server non registra le richieste: una POST della mod si riconosce dal document_id, <id della sessione>-<12 hex>. Una
// POST ripetuta riscrive il documento e sposta solo updated_at, ma lo sposta anche un cambio di tag: un documento di prima
// riscritto nel periodo non è una prova contro la mod, e toglie solo il PASS.
async function documentiDi(server, ids, da, a) {
  const base = `${server}/v1/default/banks`
  const json = async url => {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!r.ok) throw new Error(`http ${r.status} da ${url}`)
    return r.json()
  }
  const [scritti, riscritti, errori] = [new Set(), new Set(), []]
  for (const { bank_id } of (await json(base)).banks) for (const campo of ['created_at', 'updated_at']) {
    let cursor
    try {
      do {
        const q = new URLSearchParams({ time_field: campo, start_date: new Date(da).toISOString(), end_date: new Date(a + 1).toISOString(), limit: '1000', ...(cursor ? { cursor } : {}) })
        const r = await json(`${base}/${encodeURIComponent(bank_id)}/documents?${q}`)
        for (const d of r.items) {
          if (!/^[0-9a-f-]{36}-[0-9a-f]{12}$/.test(d.id) || !ids.has(d.id.slice(0, 8))) continue
          // Un documento del periodo sta di solito in tutte e due le ricerche: se una fallisce resta l'altra.
          const scritto = campo === 'created_at' || Date.parse(d.created_at) >= da
          ;(scritto ? scritti : riscritti).add(`${bank_id}/${d.id}`)
        }
        cursor = r.next_cursor
      } while (cursor)
    } catch (e) {
      errori.push(`${bank_id} per ${campo} (${e.message})`)
    }
  }
  return { scritti: [...scritti], riscritti: [...riscritti], errori }
}

async function main() {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: { n: { type: 'string' }, logs: { type: 'string' }, server: { type: 'string', default: 'http://127.0.0.1:8888' }, 'senza-server': { type: 'boolean', default: false } },
  })
  const ora = Date.now()
  const [da, a = ora] = positionals.map(Date.parse)
  if (!(da < a) || a > ora || positionals.length > 2) throw new Error('il periodo vuole un inizio, e una fine dopo l\'inizio e non nel futuro')
  const n = o.n === undefined ? null : Number(o.n)
  if (n !== null && !(Number.isInteger(n) && n >= 1)) throw new Error('--n vuole un intero da 1 in su')
  const adesso = config(o.logs === undefined ? (JSON.parse(readFileSync(`${process.env.HOME}/.claude/settings.json`, 'utf8')).pluginConfigs?.['hindsight-mod@inline']?.options ?? {}) : {})
  if (n !== null && o.logs === undefined && adesso.retain_every_n_turns !== n) throw new Error(`--n ${n}, ma in /config retain_every_n_turns vale ${adesso.retain_every_n_turns}`)
  const logs = o.logs ?? `${realpathSync(`${process.env.HOME}/.claude/mods/hindsight-mod`)}/logs`
  const lette = leggi(logs, da, a)
  const incompleti = lette.filter(s => s.incompleta).map(s => s.id)
  const sessioni = lette.filter(s => s.eventi.some(e => e.event.startsWith('retain')))
  const r = riassunto(sessioni, n, volo(adesso))
  let [documenti, cercati] = [null, 'non cercati']
  if (!o['senza-server'])
    try {
      // Tutte le sessioni con un log, anche senza righe del retain: la riga che manca può essere proprio quella.
      documenti = await documentiDi(o.server, new Set(lette.map(s => s.id)), da, a)
      cercati = `${documenti.scritti.join(', ') || '0'}; di prima, riscritti nel periodo: ${documenti.riscritti.join(', ') || '0'}${documenti.errori.length ? `; elenco incompleto, non letti: ${documenti.errori.join(', ')}` : ''}`
    } catch (e) {
      cercati = `non letti (${e.message})`
    }
  const ore = (a - da) / 3_600_000
  const e = esito(r, { ore, documenti })
  console.log(`periodo ${new Date(da).toISOString()} – ${new Date(a).toISOString()} (${ore.toFixed(1)} ore)`)
  console.log(`sessioni con eventi del retain ${sessioni.length}, nuove con almeno una valutazione ${r.valutate}; valutazioni ${r.valutazioni}, per la soglia ${r.valide}`)
  for (const k of ['decisioni', 'ritiri', 'motivi', 'errori', 'salti', 'gate_ms', 'jev_ms', 'solo_live']) console.log(`${k}: ${JSON.stringify(r[k])}`)
  console.log(`valutazioni con un duplicato: ${r.duplicati}`)
  console.log(`cadenza, tratti: ${JSON.stringify(conta(r.pezzi.map(p => p.esito)))}; gate nei tratti controllati: ${e.controllati} su ${r.valutazioni}${n === null ? ' (manca --n)' : ''}; un gate resta in volo al massimo ${volo(adesso) / 1000} s`)
  for (const p of r.pezzi.filter(p => p.esito === 'fail')) console.log(`  FAIL ${p.id}: throttling ${p.throttling}, gate ${p.gate}, errori ${p.errori}`)
  console.log(`sessioni con una riga che non si legge, fuori da soglia e cadenza: ${incompleti.join(', ') || '0'}`)
  console.log(`documenti scritti dalle sessioni con un log: ${cercati}`)
  console.log(`soglia (${SOGLIA.ore} ore, ${SOGLIA.sessioni} sessioni nuove con una valutazione, ${SOGLIA.valutazioni} valutazioni): ${e.soglia ? 'raggiunta' : 'non ancora'}`)
  console.log(e.testo)
  return e.exit
}

if (import.meta.main)
  process.exit(
    await main().catch(e => {
      // Senza dati non c'è un FAIL: un errore di lettura o di uso è 2.
      console.error(`shadow: ${e.message}\nuso: bun spike/ich-502/shadow.mjs <ISO di inizio> [ISO di fine] --n <retain_every_n_turns> [--logs <cartella>] [--server <url>] [--senza-server]`)
      return 2
    }),
  )
