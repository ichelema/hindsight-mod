// Spike ICH-505: lettura degli avvii di sessione da un transcript e degli eventi della mod. Funzioni pure, provate in
// avvii.test.mjs.
import { HEADER, cp, sha } from '../ich-499/comune.mjs'

const VICINI_MS = 60_000 // il massimo di ensure-up con il server fermo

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

// Ogni evento knowledge_page va a un solo avvio: il più vicino con la stessa origine.
export function conEventi(lista, eventi) {
  for (const { text, ...e } of eventi) {
    const distanza = k => Math.abs(Date.parse(e.ts) - k.t)
    const [k] = lista.filter(k => k.source === e.source && distanza(k) < VICINI_MS).sort((a, b) => distanza(a) - distanza(b))
    k?.eventi.push({ ...e, hash: text ? sha(text) : null })
  }
  return lista
}

// Chi ha dato il blocco: i due testi sono uguali, quindi decidono l'evento injected della mod e l'interruttore del
// legacy. Si confronta la lunghezza, calcolata prima della redazione del log: l'hash del log può essere di un testo redatto.
export const autore = (k, legacy) => (k.eventi.some(e => e.outcome === 'injected' && k.blocchi.some(b => b.chars === e.chars)) ? 'mod' : legacy && k.blocchi.length ? 'legacy' : 'nessuno')
