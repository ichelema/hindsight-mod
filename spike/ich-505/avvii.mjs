// Spike ICH-505: lettura degli avvii di sessione da un transcript e degli eventi della mod. Funzioni pure, provate in
// avvii.test.mjs.
import { randomUUID } from 'node:crypto'
import { HEADER, cp, sha } from '../ich-499/testo.mjs'

// Le sessioni di prova si riconoscono dall'ultimo gruppo dell'id, e osserva le salta. Non dal primo: i suoi 8 caratteri
// danno il nome al log della mod, e due prove dello stesso giorno finirebbero nello stesso file.
export const PROVA = '5a5a05050505'
export const idProva = () => randomUUID().slice(0, 24) + PROVA

const VICINI_MS = 60_000 // il massimo di ensure-up con il server fermo
const INSIEME_MS = 1000 // avvii così vicini possono avere gli eventi mescolati: tra evento e avvio passano fino a 314 ms

// Gli avvii di un transcript. L'origine viene da hookName (SessionStart:<source>) delle righe hook_success; il contesto
// aggiunto arriva dopo, in una riga hook_additional_context senza origine, che chiude l'avvio. Le righe prima di `da` (ms)
// e quelle ereditate da una sessione madre (uuid) si scartano una per una, prima di raggruppare: un blocco nuovo non può
// finire in un avvio vecchio.
export function avvii(rows, { da = 0, ereditate = new Set() } = {}) {
  const out = []
  let chiuso = true
  for (const r of rows) {
    const a = r.attachment
    const t = Date.parse(r.timestamp)
    if (r.type !== 'attachment' || a?.hookEvent !== 'SessionStart' || t < da || ereditate.has(r.uuid)) continue
    const source = /^SessionStart:(\w+)/.exec(a.hookName ?? '')?.[1]
    const ultimo = out.at(-1)
    if (chiuso || (source && ultimo.source && source !== ultimo.source) || t - ultimo.t > VICINI_MS) out.push({ t, source, blocchi: [], errori: 0, eventi: [] })
    const k = out.at(-1)
    k.source ??= source
    chiuso = a.type === 'hook_additional_context'
    if (/error|cancel/i.test(a.type)) k.errori++
    for (const testo of [a.content ?? ''].flat().map(String)) {
      const n = testo.split(HEADER).length - 1
      for (let i = 0; i < n; i++) k.blocchi.push({ chars: cp(testo), hash: sha(testo) })
    }
  }
  return out
}

// Ogni evento knowledge_page va a un solo avvio: il più vicino con la stessa origine. Se altri avvii sono a meno di
// INSIEME_MS da quello o dall'evento, va a uno ancora senza evento, meglio se con il blocco lungo uguale. Un evento in più
// resta al più vicino, e si vede come doppio.
// Limiti accettati (provati nei test): con avvii a INSIEME_MS o più ed eventi in anticipo di altrettanto un avvio ne ha due e
// l'altro nessuno, un FAIL falso; tra avvii vicini, anche in catena, un evento doppio copre un evento perso.
export function conEventi(lista, eventi) {
  for (const { text, ...e } of eventi) {
    const distanza = k => Math.abs(Date.parse(e.ts) - k.t)
    const vicini = lista.filter(k => k.source === e.source && distanza(k) < VICINI_MS).sort((a, b) => distanza(a) - distanza(b))
    const liberi = vicini.filter(k => k.eventi.length === 0 && Math.min(Math.abs(k.t - vicini[0].t), distanza(k)) < INSIEME_MS)
    const k = liberi.find(k => (k.blocchi[0]?.chars ?? 0) === e.chars) ?? liberi[0] ?? vicini[0]
    k?.eventi.push({ ...e, hash: text ? sha(text) : null })
  }
  return lista
}

// Gli avvii di una sessione e dei suoi subagenti, con i loro eventi. Un subagente che si compatta scrive l'evento nel log
// della sessione e l'avvio nel suo transcript: senza i suoi avvii, l'evento finirebbe a un avvio della sessione.
export const avviiSessione = (rows, subagenti, eventi, opzioni) => conEventi([rows, ...subagenti].flatMap(r => avvii(r, opzioni)), eventi)

// Chi ha dato il blocco: i due testi sono uguali, quindi decidono l'evento injected della mod e l'interruttore del
// legacy. Si confronta la lunghezza, calcolata prima della redazione del log: l'hash del log può essere di un testo redatto.
export const autore = (k, legacy) => (k.eventi.some(e => e.outcome === 'injected' && k.blocchi.some(b => b.chars === e.chars)) ? 'mod' : legacy && k.blocchi.length ? 'legacy' : 'nessuno')

const INIETTA = ['startup', 'clear', 'compact']
const LENTA_MS = 5000
export const ORE = 48
export const SESSIONI = 10

// Cosa non va in un avvio vero con la mod in live e il legacy spento; [] se va bene. `attese`: il progetto ha pagine sue.
export function anomalie(k, attese) {
  const perche = []
  if (k.blocchi.length > 1) perche.push('due blocchi')
  if (k.errori) perche.push('errore di un hook')
  if (!INIETTA.includes(k.source)) {
    if (k.blocchi.length || k.eventi.length) perche.push('pagine con resume o fork')
    return perche
  }
  const e = k.eventi.at(-1)
  if (k.eventi.length !== 1) perche.push(`${k.eventi.length} eventi della mod`)
  // no_target: l'elenco delle pagine è vuoto, cioè il progetto ha scelto «nessuna pagina» (ADR 0040).
  const voluto = e?.outcome === 'no_target' || (e?.outcome === 'empty' && !attese)
  if (k.blocchi.length === 0 && !voluto) perche.push('nessun blocco')
  if (k.blocchi.length > 0 && autore(k, false) !== 'mod') perche.push('blocco non dato dalla mod')
  if (e?.wait_ms > LENTA_MS) perche.push(`attesa ${e.wait_ms} ms`)
  return perche
}

// Il criterio dell'osservazione: FAIL con un'anomalia, IN CORSO finché mancano ore o sessioni, poi PASS.
export const verdetto = ({ anomalie: n, sessioni, ore }) => (n > 0 ? 'FAIL' : ore < ORE || sessioni < SESSIONI ? 'IN CORSO' : 'PASS')
