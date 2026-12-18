// Spike ICH-774, passo 3: classifica le risposte del filtro registrate da filtro.ts, senza usare parse della mod.
// Uso: bun spike/ich-774/classifica.mjs <dir con insiemi.jsonl e risposte.jsonl> [etichetta]
// Le etichette sono quelle che Haiku vede (campo etichette, da ADR 0039 0..n-1); le righe senza il campo usano le
// posizioni nei risultati (indici), come la mod prima di ADR 0039.
// Su stdout solo numeri, indici, enum e caratteristiche anonime dei candidati (lunghezza, type, bank, somiglianza):
// mai testi di memorie né del modello. Il tasso di json è per insieme e solo sulle risposte HTTP 200.
import { readFileSync } from 'node:fs'

const [dir, solo] = process.argv.slice(2)
if (!dir) {
  console.error('uso: bun spike/ich-774/classifica.mjs <dir> [etichetta]')
  process.exit(2)
}
const jsonl = f => readFileSync(`${dir}/${f}`, 'utf8').split('\n').filter(l => l.trim() !== '').map(l => JSON.parse(l))
// L'ultima riga di ogni id: candidati.ts --solo aggiunge le query rifatte.
const insiemi = new Map(jsonl('insiemi.jsonl').map(s => [s.id, s]))
const righe = jsonl('risposte.jsonl').filter(r => solo === undefined || r.etichetta === solo)

const CONF = ['low', 'medium', 'high']
const REASONS = ['directly_actionable', 'generic_or_redundant', 'irrelevant', 'plausible_but_uncertain', 'specific_constraint', 'specific_history', 'specific_preference', 'tangential']
const cp = s => [...s].length
const parola = s => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 0))
const jaccard = (a, b) => {
  const x = parola(a)
  const y = parola(b)
  let i = 0
  for (const w of x) if (y.has(w)) i++
  return x.size + y.size === 0 ? 0 : i / (x.size + y.size - i)
}
const sigla = b => (b === 'hindsight-mod' ? 'H' : b === 'trinity-project' ? 'T' : '?')
const tryJson = t => {
  try {
    return { ok: true, v: JSON.parse(t) }
  } catch {
    return { ok: false }
  }
}

// I candidati di una riga: quelli dell'insieme, del bank o della variante, come in filtro.ts.
function candidati(r) {
  const s = insiemi.get(r.insieme)
  if (s === undefined) return []
  if (r.variante === null) return s.risultati
  if (r.variante.startsWith('bank:')) return s.un_bank[r.variante.slice(5)] ?? []
  // senza_bypass: i risultati con scores.reranker sotto la soglia di default (0.8).
  return s.risultati.filter(m => !(typeof m.scores?.reranker === 'number' && Number.isFinite(m.scores.reranker) && m.scores.reranker >= 0.8))
}

// Caratteristiche anonime di un candidato: lunghezza, type, bank, somiglianza massima con un altro, a capo, motivo [n].
function scheda(cands, i) {
  const m = cands[i]
  if (m === undefined) return `[${i}] fuori dai candidati`
  let max = 0
  let con = null
  cands.forEach((o, j) => {
    if (j === i) return
    const v = jaccard(m.text, o.text)
    if (v > max) [max, con] = [v, j]
  })
  return `[${i}] cp=${cp(m.text)} type=${m.type ?? 'null'} bank=${sigla(m.bank)} simile=${max.toFixed(2)}${con === null ? '' : `@${con}`} a_capo=${m.text.includes('\n')} motivo_n=${/\[\d+\]/.test(m.text)}`
}

const mostrate = r => r.etichette ?? r.indici
// La posizione nei risultati dell'insieme (risultati di candidati.ts) di un'etichetta; undefined se non è un candidato
// o se la riga usa la lista di un solo bank.
function posizione(r, etichetta) {
  const k = r.indici[mostrate(r).indexOf(etichetta)]
  if (k === undefined || r.variante?.startsWith('bank:')) return undefined
  if (r.variante !== 'senza_bypass') return k
  const s = insiemi.get(r.insieme)
  return s?.risultati.flatMap((m, i) => (typeof m.scores?.reranker === 'number' && Number.isFinite(m.scores.reranker) && m.scores.reranker >= 0.8 ? [] : [i]))[k]
}

// Classe di una risposta, indipendente da parse: la prima regola violata, con i dettagli.
function classe(r) {
  if (r.risposta === null) return { classe: 'nessuna_risposta' }
  const { stato, corpo } = r.risposta
  if (stato < 200 || stato > 299) return { classe: `http_${stato}` }
  const d = tryJson(corpo)
  if (!d.ok || d.v === null || typeof d.v !== 'object' || Array.isArray(d.v)) return { classe: 'corpo_non_json' }
  const blocchi = Array.isArray(d.v.content) ? d.v.content.map(b => b?.type ?? '?') : null
  const info = { stop_reason: d.v.stop_reason ?? null, blocchi, token_uscita: d.v.usage?.output_tokens ?? null }
  if (d.v.stop_reason === 'refusal') return { classe: 'refusal', ...info }
  const blocco = Array.isArray(d.v.content) ? d.v.content.find(b => b?.type === 'text') : undefined
  if (typeof blocco?.text !== 'string') return { classe: 'nessun_testo', ...info }
  const t = tryJson(blocco.text)
  if (!t.ok) {
    const s = blocco.text
    return { classe: 'testo_non_json', ...info, testo: { cp: cp(s), inizia_graffa: s.trimStart().startsWith('{'), finisce_graffa: s.trimEnd().endsWith('}'), fence: s.includes('```') } }
  }
  const v = t.v
  const chiavi = v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v) : null
  if (chiavi === null || chiavi.length !== 1 || chiavi[0] !== 'classifications') return { classe: 'radice_fuori_schema', ...info, chiavi }
  const list = v.classifications
  if (!Array.isArray(list)) return { classe: 'classifications_non_lista', ...info }
  const voci = list.map(c => {
    const ok = c !== null && typeof c === 'object' && !Array.isArray(c)
    const k = ok ? Object.keys(c).sort().join(',') : typeof c
    return {
      index: ok ? c.index : undefined,
      confidence: ok ? c.confidence : undefined,
      reason: ok ? c.reason : undefined,
      schema: ok && k === 'confidence,index,reason' && typeof c.index === 'number' && CONF.includes(c.confidence) && REASONS.includes(c.reason),
      chiavi: k,
    }
  })
  const fuori = voci.filter(x => !x.schema)
  const dati = voci.map(x => x.index)
  const viste = mostrate(r)
  const mancanti = viste.filter(i => !dati.includes(i))
  const inPiu = dati.filter(i => !viste.includes(i))
  const doppi = dati.filter((i, j) => dati.indexOf(i) !== j)
  const dettagli = { ...info, voci: voci.length, inviati: viste.length, etichette: viste, indici: dati, mancanti, in_piu: inPiu, doppi }
  if (fuori.length > 0) return { classe: 'voce_fuori_schema', ...dettagli, fuori: fuori.map(x => `${x.chiavi}|${x.index}|${x.confidence}|${x.reason}`) }
  if (mancanti.length > 0 && inPiu.length === 0 && doppi.length === 0) return { classe: 'voci_mancanti', ...dettagli }
  if (inPiu.length > 0 || doppi.length > 0 || mancanti.length > 0) return { classe: 'indici_diversi', ...dettagli }
  return { classe: 'valida', ...dettagli }
}

// Riepilogo per etichetta e gruppo ----------------------------------------------------------------------------------
const chiave = r => `${r.etichetta} ${r.gruppo}`
const gruppi = new Map()
for (const r of righe) {
  const g = gruppi.get(chiave(r)) ?? { chiamate: 0, http200: 0, json: 0, altri: {} }
  g.chiamate++
  if (r.risposta?.stato === 200) g.http200++
  if (r.classifier_error === 'json') g.json++
  else if (r.classifier_error !== null) g.altri[r.classifier_error] = (g.altri[r.classifier_error] ?? 0) + 1
  gruppi.set(chiave(r), g)
}
console.log('## Riepilogo (tasso di json sulle risposte HTTP 200)')
for (const [k, g] of gruppi) console.log(`${k}: chiamate=${g.chiamate} http200=${g.http200} json=${g.json} tasso=${g.http200 === 0 ? '-' : ((100 * g.json) / g.http200).toFixed(1)}% altri=${JSON.stringify(g.altri)}`)

// Per insieme e variante ---------------------------------------------------------------------------------------------
console.log('\n## Per insieme (json/HTTP 200)')
const perInsieme = new Map()
for (const r of righe) {
  const k = `${r.etichetta} ${r.gruppo} ${r.insieme} ${r.variante ?? '-'}`
  const g = perInsieme.get(k) ?? { n: 0, json: 0, r }
  if (r.risposta?.stato === 200) g.n++
  if (r.classifier_error === 'json') g.json++
  perInsieme.set(k, g)
}
for (const [k, g] of [...perInsieme].sort()) {
  const s = insiemi.get(g.r.insieme)
  console.log(`${k}: ${g.json}/${g.n} fonte=${s?.fonte} fallita_ICH503=${s?.fallita} origine=${g.r.banks.map(sigla).join('')}`)
}

// Le risposte rifiutate ----------------------------------------------------------------------------------------------
console.log('\n## Risposte rifiutate (classifier_error json)')
const classi = {}
for (const r of righe.filter(x => x.classifier_error === 'json')) {
  const c = classe(r)
  classi[c.classe] = (classi[c.classe] ?? 0) + 1
  const cands = candidati(r)
  const coinvolti = [...new Set([...(c.mancanti ?? []), ...(c.doppi ?? []), ...(c.in_piu ?? [])])]
  console.log(`${r.etichetta} ${r.gruppo} ${r.insieme} ${r.variante ?? '-'} giro=${r.giro}: ${JSON.stringify(c)}`)
  // La scheda vuole la posizione nella lista della riga: per le etichette 0..n-1 passa da indici.
  for (const e of coinvolti) {
    const k = r.indici[mostrate(r).indexOf(e)]
    console.log(`    etichetta ${e}: ${k === undefined ? 'nessun candidato' : scheda(cands, k)}`)
  }
}
console.log(`classi: ${JSON.stringify(classi)}`)

// Le risposte valide, per confronto ------------------------------------------------------------------------------------
const valide = righe.filter(x => x.classifier_error === null && x.risposta !== null).map(classe)
const pct = (a, p) => {
  const s = a.filter(x => typeof x === 'number').sort((x, y) => x - y)
  return s.length === 0 ? '-' : s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]
}
console.log(`\n## Risposte valide: ${valide.length}, token in uscita p50=${pct(valide.map(v => v.token_uscita), 50)} p95=${pct(valide.map(v => v.token_uscita), 95)}, blocchi=${JSON.stringify(Object.fromEntries([...new Set(valide.map(v => JSON.stringify(v.blocchi)))].map(b => [b, valide.filter(v => JSON.stringify(v.blocchi) === b).length])))}`)

// Gli insiemi di G1: caratteristiche anonime dei candidati -----------------------------------------------------------
console.log('\n## Insiemi di G1')
const g1 = new Set(righe.filter(r => r.gruppo === 'G1').map(r => r.insieme))
for (const id of [...g1].sort()) {
  const s = insiemi.get(id)
  if (s === undefined) continue
  console.log(`${id} fonte=${s.fonte} fallita_ICH503=${s.fallita} uguale_ICH503=${s.uguale}`)
  s.risultati.forEach((_, i) => console.log(`    ${scheda(s.risultati, i)}`))
}

// Prima e dopo la correzione: confidence più frequente per memoria (posizione nei risultati dell'insieme) -------------
const modali = rs => {
  const conta = new Map()
  for (const r of rs) {
    if (r.classifier_error !== null || r.risposta === null) continue
    const d = tryJson(r.risposta.corpo)
    const t = d.ok ? tryJson(d.v.content?.find(b => b?.type === 'text')?.text ?? '') : { ok: false }
    if (!t.ok) continue
    for (const c of t.v.classifications) {
      const p = posizione(r, c.index)
      if (p === undefined) continue
      const k = `${r.insieme}[${p}]`
      const m = conta.get(k) ?? {}
      m[c.confidence] = (m[c.confidence] ?? 0) + 1
      conta.set(k, m)
    }
  }
  return new Map([...conta].map(([k, m]) => [k, Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]]))
}
const tutte = jsonl('risposte.jsonl')
const prima = modali(tutte.filter(r => r.etichetta === 'base' && r.gruppo !== 'G3'))
const dopo = modali(tutte.filter(r => r.etichetta === 'dopo'))
if (dopo.size > 0) {
  console.log('\n## Classificazioni prima e dopo (confidence più frequente per memoria)')
  let uguali = 0
  let confrontate = 0
  for (const [k, v] of [...dopo].sort()) {
    const p = prima.get(k)
    if (p === undefined) continue
    confrontate++
    if (p === v) uguali++
    else console.log(`${k}: prima=${p} dopo=${v}`)
  }
  console.log(`uguali ${uguali} su ${confrontate}`)
}
