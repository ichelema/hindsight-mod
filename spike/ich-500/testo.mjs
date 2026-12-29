// Spike ICH-500: funzioni pure, provate in testo.test.mjs.

export const TITOLO = '## ⚠️ Hindsight — anomalie rilevate'
const GRAVI = new Set(['retain', 'batch_retain'])

// Gli avvisi del failcheck del legacy in un transcript. hookName distingue l'hook del legacy dal contesto delle mod
// (prompt.submit), che può citare la stessa frase. Un avviso lungo sta in un file, e nel transcript resta l'anteprima:
// leggi(percorso) dà il testo intero.
export function avvisiLegacy(righe, leggi) {
  return righe.flatMap(r => {
    const a = r.attachment
    if (r.type !== 'attachment' || a?.type !== 'hook_additional_context' || a.hookName !== 'UserPromptSubmit') return []
    return [a.content ?? []].flat().map(String).filter(t => t.includes(TITOLO)).map(t => {
      const file = /^<persisted-output>[\s\S]*?saved to: (.+)$/m.exec(t)?.[1]
      return { t: Date.parse(r.timestamp), intero: !file, testo: file ? leggi(file.trim()) : t }
    })
  })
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

// Percentile nearest-rank.
export function percentile(valori, q) {
  const v = [...valori].sort((a, b) => a - b)
  return v.length ? v[Math.max(0, Math.ceil((q / 100) * v.length) - 1)] : null
}

// Le righe che stanno in un testo solo, contate: due righe uguali contro una sono una differenza.
export function differenze(mod, legacy) {
  const conta = t => t.split('\n').reduce((m, r) => m.set(r, (m.get(r) ?? 0) + 1), new Map())
  const [a, b] = [conta(mod), conta(legacy)]
  const oltre = (x, y) => [...x].flatMap(([r, n]) => (n > (y.get(r) ?? 0) ? [{ riga: r.slice(0, 160), volte: n - (y.get(r) ?? 0) }] : []))
  return { soloMod: oltre(a, b), soloLegacy: oltre(b, a) }
}
