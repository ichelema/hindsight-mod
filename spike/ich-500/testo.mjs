// Spike ICH-500: funzioni pure, provate in testo.test.mjs.
import { json } from '../ich-499/testo.mjs'

export const TITOLO = '## ⚠️ Hindsight — anomalie rilevate'
const GRAVI = new Set(['retain', 'batch_retain'])

// Gli avvisi del failcheck del legacy in un transcript. hookName distingue l'hook del legacy dal contesto delle mod
// (prompt.submit), che può citare la stessa frase. Un avviso lungo sta in un file, e nel transcript resta l'anteprima:
// leggi(percorso) dà il testo intero, o null se il file non c'è più. Un avviso fuori periodo non si legge.
export function avvisiLegacy(righe, leggi, dentro = () => true) {
  return righe.flatMap(r => {
    const a = r.attachment
    if (r.type !== 'attachment' || a?.type !== 'hook_additional_context' || a.hookName !== 'UserPromptSubmit' || !dentro(Date.parse(r.timestamp))) return []
    return [a.content ?? []].flat().map(String).filter(t => t.includes(TITOLO)).map(t => {
      const file = /^<persisted-output>[\s\S]*?saved to: (.+)$/m.exec(t)?.[1]
      return { uuid: r.uuid, t: Date.parse(r.timestamp), intero: !file, testo: file ? leggi(file.trim()) : t }
    })
  })
}

// Le sole righe di un transcript che possono portare un avviso: le altre non si interpretano, un transcript arriva a 48 MB.
export const righeAvvisi = testo => json(testo.split('\n').filter(l => l.includes('anomalie rilevate')).join('\n'))

// Una riga di transcript copiata da un fork ha lo stesso uuid della madre: conta una volta.
export const unici = avvisi => [...new Map(avvisi.map(x => [x.uuid, x])).values()]

// Le anomalie di un avviso per bank e minuto di nascita (UTC): la riga porta solo hh:mm, e il giorno è quello che cade nelle
// 24 ore prima di t. Nello stesso minuto del giorno dopo ne vanno bene due: vale quello di ieri se il server lo conosce
// (note: le chiavi bank|minuto dei suoi record), perché un'anomalia nata in questo minuto di solito non è ancora fallita.
const GIORNO = 86_400_000
export function minuti(testo, t, note = new Set()) {
  const out = new Map()
  for (const [, bank, ora] of (testo ?? '').matchAll(/^- \S+ \[bank: ([^,\]]+), (\d{2}:\d{2})\]/gm)) {
    const [ieri, oggi] = [t - GIORNO, t].map(x => `${bank}|${new Date(x).toISOString().slice(0, 11)}${ora}`)
    const inizio = Date.parse(`${oggi.slice(bank.length + 1)}Z`)
    const k = inizio > t || (inizio + 60_000 > t && note.has(ieri)) ? ieri : oggi
    out.set(k, (out.get(k) ?? 0) + 1)
  }
  return out
}
const unisci = f => mappe => mappe.reduce((m, x) => (x.forEach((n, k) => m.set(k, f(m.get(k) ?? 0, n))), m), new Map())
export const somma = unisci((a, b) => a + b)
export const massimo = unisci(Math.max)

// Il confronto dell'uso vero, per bank e minuto. server: una voce per coppia fallita, controllata se almeno un controllo
// della mod la poteva vedere; a quel prompt gira anche il legacy, quindi devono averla mostrata tutti e due. Una coppia mai
// controllata non è una differenza (il legacy avvisa anche in claude -p), ma non prova niente. ambigue: nello stesso minuto
// ci sono coppie controllate e no, e i conteggi non dicono quali sono state mostrate. Lo stesso vale per le chiavi dubbie, i
// minuti con una coppia fallita prima del periodo: server non la conta e gli avvisi sì, quindi un numero più alto non è una
// differenza, uno più basso sì. E, con un avviso perso, per quello che manca al legacy.
export function parita(server, mod, legacy, { dubbie = new Set(), persi = 0 } = {}) {
  const per = new Map()
  for (const { k, controllata } of server) {
    const x = per.get(k) ?? { tot: 0, si: 0 }
    per.set(k, { tot: x.tot + 1, si: x.si + (controllata ? 1 : 0) })
  }
  const [diverse, ambigue] = [[], []]
  let [confrontate, mai] = [0, 0]
  for (const k of new Set([...per.keys(), ...mod.keys(), ...legacy.keys()])) {
    const { tot, si } = per.get(k) ?? { tot: 0, si: 0 }
    const [m, l] = [mod.get(k) ?? 0, legacy.get(k) ?? 0]
    const riga = { k, server: tot, controllate: si, mod: m, legacy: l }
    const dubbia = dubbie.has(k)
    if (m < si || (l < si && !persi) || (!dubbia && Math.max(m, l) > tot)) diverse.push(riga)
    else if (si > 0 && (dubbia || Math.min(m, l) < tot)) ambigue.push(riga)
    else confrontate += si
    mai += tot - si
  }
  return { confrontate, mai, ambigue, diverse }
}

// PASS vuole almeno un'anomalia vista da mod e legacy e nessun dubbio. diversi: eventi con un conteggio diverso dal server;
// persi: avvisi del legacy che non si leggono più.
export function esito(p, { diversi = 0, persi = 0 } = {}) {
  if (diversi || p.diverse.length) return { nome: 'FAIL', exit: 1 }
  return p.confrontate && !p.ambigue.length && !persi ? { nome: 'PASS', exit: 0 } : { nome: 'UNVERIFIED', exit: 3 }
}

const ms = v => (typeof v === 'string' ? Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(v) ? v : `${v}Z`) : NaN)

// Le coppie [bank, created] che un failcheck deve segnalare, calcolate dai record del server senza il codice della mod:
// nate e aggiornate dentro la finestra. grave: almeno un retain nella coppia.
export function attese(perBank, limite) {
  const out = new Map()
  let senzaData = 0
  for (const [bank, records] of Object.entries(perBank)) for (const o of records) {
    const nato = ms(o.created_at)
    if (Number.isNaN(nato)) {
      senzaData++
      continue
    }
    const agg = ms(o.updated_at)
    if (nato < limite || (Number.isNaN(agg) ? nato : agg) < limite) continue
    const k = `${bank}|${o.created_at}`
    out.set(k, (out.get(k) ?? false) || GRAVI.has(o.task_type))
  }
  const gravi = [...out.values()].filter(Boolean).length
  return { coppie: [...out.keys()].sort(), gravi, manutenzione: out.size - gravi, senzaData }
}

// Le righe che stanno in un testo solo, contate: due righe uguali contro una sono una differenza.
export function differenze(mod, legacy) {
  const conta = t => t.split('\n').reduce((m, r) => m.set(r, (m.get(r) ?? 0) + 1), new Map())
  const [a, b] = [conta(mod), conta(legacy)]
  const oltre = (x, y) => [...x].flatMap(([r, n]) => (n > (y.get(r) ?? 0) ? [{ riga: r.slice(0, 160), volte: n - (y.get(r) ?? 0) }] : []))
  return { soloMod: oltre(a, b), soloLegacy: oltre(b, a) }
}
