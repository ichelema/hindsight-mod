import { diProduzione, type Etichetta, type Esito, type Riga, type Voce } from './dataset'

// Metriche del benchmark gate (spec/benchmark/spec.md §5, §8): per giro, poi mediana dei giri colonna per colonna.
// Le uncertain restano fuori dalla precisione e contano come mancate nella copertura (ICH-170, ICH-186, ADR 0015).

// Percentile a rango più vicino: il valore in posizione ceil(p/100 · n), da 1, della lista ordinata; vuota → assente.
export function percentile(xs: readonly number[], p: number): number | null {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))] ?? null
}

// Mediana dei giri: percentile 50 dei valori presenti; senza valori è assente.
export const mediana = (xs: readonly (number | null)[]) => percentile(xs.filter((x): x is number => x !== null), 50)

export const COLONNE = ['finestre', 'precisione', 'copertura', 'tp', 'retain', 'falsi_retain', 'uncertain', 'jev_rejected', 'non_valide', 'timeout', 'errori'] as const
export type Colonne = Record<(typeof COLONNE)[number], number | null>
export type Punto = { precisione: number | null; copertura: number | null; retain: number | null }
export const PARTI = ['tutto', 'selezione', 'controllo'] as const
export type Parte = (typeof PARTI)[number]
export type PuntoCurva = { soglia: number } & Record<Parte, Punto>
export type Latenza = { p50: number | null; p95: number | null; n: number }

// La griglia delle soglie: i/100 come divisione, non come somma di passi da 0,01.
const GRIGLIA = Array.from({ length: 101 }, (_, i) => i / 100)
const EPS = 1e-12

// Un insieme di righe da misurare: l'elenco di corsa.json (decisione A3), i giri chiesti e Jev acceso o spento.
export type Insieme = { finestre: readonly Voce[]; giri: number; jev: boolean; righe: readonly Riga[] }

// Per ogni giro con tutti gli id dell'elenco, l'ultimo tentativo completo di ogni id, nell'ordine dell'elenco.
// Un giro con una riga mancante è incompleto e resta fuori dalle metriche di qualità.
export function completi<R extends { giro: number; id: string; completa: boolean }>(ids: readonly string[], giri: number, tentativi: readonly R[]): { giro: number; righe: R[] }[] {
  const ultimo = new Map<string, R>()
  for (const r of tentativi) if (r.completa) ultimo.set(`${r.giro}\t${r.id}`, r)
  const out: { giro: number; righe: R[] }[] = []
  for (let giro = 1; giro <= giri; giro++) {
    const righe = ids.map(id => ultimo.get(`${giro}\t${id}`))
    if (righe.every((r): r is R => r !== undefined)) out.push({ giro, righe })
  }
  return out
}

export const giriCompleti = (ins: Insieme) => completi(ins.finestre.map(f => f.id), ins.giri, ins.righe)

// Azione finale con la soglia (null: senza Jev). F1 strettamente minore della soglia → jev_rejected; un esito di
// produzione di Jev diverso da valida → gate_error (spec del retain §9). jev dice se l'esito di Jev conta nella riga.
function finale(r: Riga, soglia: number | null): { azione: string; motivo: string; jev: Esito | 'non_partito' | null } {
  const g = r.gate
  if (soglia === null || g.azione !== 'retain' || r.jev === null) return { azione: g.azione, motivo: g.motivo, jev: null }
  const j = r.jev
  if (j.esito !== 'valida' || j.f1 === null) return { azione: 'skip', motivo: 'gate_error', jev: j.esito }
  return j.f1 < soglia ? { azione: 'skip', motivo: 'jev_rejected', jev: j.esito } : { azione: 'retain', motivo: g.motivo, jev: j.esito }
}

export const pct1 = (n: number, d: number) => (d === 0 ? null : Math.round((1000 * n) / d) / 10)

type Conti = { finestre: number; tp: number; retain: number; daSalvare: number; uncertain: number; jev_rejected: number; non_valide: number; timeout: number; errori: number }

function conta(righe: readonly Riga[], etichetta: ReadonlyMap<string, Etichetta>, soglia: number | null): Conti {
  const c: Conti = { finestre: righe.length, tp: 0, retain: 0, daSalvare: 0, uncertain: 0, jev_rejected: 0, non_valide: 0, timeout: 0, errori: 0 }
  for (const r of righe) {
    const f = finale(r, soglia)
    const daSalvare = etichetta.get(r.id) === 'retain'
    if (daSalvare) c.daSalvare++
    if (f.azione === 'retain') {
      c.retain++
      if (daSalvare) c.tp++
    }
    if (f.azione === 'uncertain') c.uncertain++
    if (f.motivo === 'jev_rejected') c.jev_rejected++
    const esiti = [r.gate.esito, f.jev]
    if (esiti.includes('non_valida')) c.non_valide++
    if (esiti.includes('timeout')) c.timeout++
    if (esiti.includes('rifiutata') || esiti.includes('errore')) c.errori++
  }
  return c
}

// Colonne di un giro: precisione e copertura in percentuale con un decimale, già arrotondate nel giro.
function colonne(c: Conti): Colonne {
  return {
    finestre: c.finestre,
    precisione: pct1(c.tp, c.retain),
    copertura: pct1(c.tp, c.daSalvare),
    tp: c.tp,
    retain: c.retain,
    falsi_retain: c.retain - c.tp,
    uncertain: c.uncertain,
    jev_rejected: c.jev_rejected,
    non_valide: c.non_valide,
    timeout: c.timeout,
    errori: c.errori,
  }
}

const mediane = (giri: readonly Colonne[]): Colonne => {
  const out: Colonne = { finestre: null, precisione: null, copertura: null, tp: null, retain: null, falsi_retain: null, uncertain: null, jev_rejected: null, non_valide: null, timeout: null, errori: null }
  for (const k of COLONNE) out[k] = mediana(giri.map(g => g[k]))
  return out
}

const parte = (righe: readonly Riga[], meta: ReadonlyMap<string, string>, p: Parte) => (p === 'tutto' ? righe : righe.filter(r => meta.get(r.id) === p))

type Giri = { giro: number; righe: Riga[] }[]

// Una vista (senza Jev: soglia null) su una parte, mediana dei giri completi.
function vista(giri: Giri, ins: Insieme, soglia: number | null, p: Parte): Colonne {
  const etichetta = new Map(ins.finestre.map(f => [f.id, f.etichetta]))
  const meta = new Map(ins.finestre.map(f => [f.id, f.meta]))
  return mediane(giri.map(g => colonne(conta(parte(g.righe, meta, p), etichetta, soglia))))
}

// Precisione e copertura come rapporti esatti (da 0 a 1), mediana dei giri, senza arrotondare: per la scelta della soglia.
export function esatte(ins: Insieme, soglia: number, p: Parte): { precisione: number | null; copertura: number | null } {
  const etichetta = new Map(ins.finestre.map(f => [f.id, f.etichetta]))
  const meta = new Map(ins.finestre.map(f => [f.id, f.meta]))
  const giri = giriCompleti(ins).map(g => conta(parte(g.righe, meta, p), etichetta, soglia))
  return {
    precisione: mediana(giri.map(c => (c.retain === 0 ? null : c.tp / c.retain))),
    copertura: mediana(giri.map(c => (c.daSalvare === 0 ? null : c.tp / c.daSalvare))),
  }
}

// ADR 0015 su selezione: tra le soglie con precisione e copertura presenti e copertura almeno pari alla minima
// (tolleranza 1e-12) vince la precisione più alta, poi la copertura più alta, poi la soglia più bassa.
export function scegliSoglia(ins: Insieme, minima: number | null): number | null {
  if (minima === null) return null
  let best: { soglia: number; precisione: number; copertura: number } | undefined
  for (const soglia of GRIGLIA) {
    const { precisione, copertura } = esatte(ins, soglia, 'selezione')
    if (precisione === null || copertura === null || copertura < minima - EPS) continue
    const pari = best !== undefined && Math.abs(precisione - best.precisione) <= EPS
    if (!best || precisione > best.precisione + EPS || (pari && copertura > best.copertura + EPS)) best = { soglia, precisione, copertura }
  }
  return best?.soglia ?? null
}

export function latenza(xs: readonly (number | null)[]): Latenza {
  const v = xs.filter((x): x is number => x !== null)
  return { p50: percentile(v, 50), p95: percentile(v, 95), n: v.length }
}

// Latenze su ogni chiamata con un esito di produzione, in tutti i tentativi; mai network, 408, 429 o 5xx (§8).
export function latenze(righe: readonly Riga[]): { gate: Latenza; jev: Latenza } {
  return {
    gate: latenza(righe.filter(r => diProduzione(r.gate.esito)).map(r => r.gate.latenza_ms)),
    jev: latenza(righe.flatMap(r => (r.jev && diProduzione(r.jev.esito) ? [r.jev.latenza_ms] : []))),
  }
}

export type Misura = {
  giri_completi: number[]
  senza_jev: Colonne
  // Jev spento: vista con Jev e curva assenti.
  con_jev: Colonne | null
  curva: PuntoCurva[] | null
  latenze: { gate: Latenza; jev: Latenza }
}

export function misura(ins: Insieme, soglia: number): Misura {
  const giri = giriCompleti(ins)
  const punto = (s: number, p: Parte): Punto => {
    const c = vista(giri, ins, s, p)
    return { precisione: c.precisione, copertura: c.copertura, retain: c.retain }
  }
  return {
    giri_completi: giri.map(g => g.giro),
    senza_jev: vista(giri, ins, null, 'tutto'),
    con_jev: ins.jev ? vista(giri, ins, soglia, 'tutto') : null,
    curva: ins.jev ? GRIGLIA.map(s => ({ soglia: s, tutto: punto(s, 'tutto'), selezione: punto(s, 'selezione'), controllo: punto(s, 'controllo') })) : null,
    latenze: latenze(ins.righe),
  }
}

// Le colonne con Jev a una soglia su una parte: i numeri della soglia scelta su selezione, controllo e tutto.
export const conJev = (ins: Insieme, soglia: number, p: Parte): Colonne => vista(giriCompleti(ins), ins, soglia, p)
