// ICH-194: metriche del benchmark (divisione di jev2, gate, soglia di Jev, filtro). Solo funzioni pure.
// Definizioni di ICH-170 e ICH-186 (doc/baseline-legacy.md §2): le `uncertain` restano fuori dalla
// precisione e contano come mancate nella copertura.
import { createHash } from 'node:crypto'

export type Azione = 'retain' | 'skip'
export type Verdetto = Azione | 'uncertain'
export type Etichetta = { id: string; expected_action: Azione }

export type Jev = { f1?: number; latenza_ms: number; errore?: string }
export type RigaGate = {
  id: string
  verdetto: Verdetto
  motivo: string
  latenza_ms: number
  errore?: string
  non_valida?: boolean
  jev?: Jev
}

// Percentile a rango più vicino, come analizza-gate.mjs della baseline.
export function percentile(xs: number[], p: number): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!
}

export function mediana(xs: (number | null)[]): number | null {
  return percentile(xs.filter((x): x is number => x !== null), 50)
}

const hex = (s: string) => createHash('sha256').update(s).digest('hex')

// Divisione stabile in due metà da 100: dentro ogni classe gli id si ordinano per sha256 e si
// alternano. I `retain` (67) partono dalla selezione, gli `skip` (133) dal controllo.
export function dividi(etichette: Etichetta[]): { selezione: string[]; controllo: string[] } {
  const selezione: string[] = []
  const controllo: string[] = []
  for (const [classe, primaSelezione] of [['retain', true], ['skip', false]] as const) {
    const ids = etichette
      .filter(e => e.expected_action === classe)
      .map(e => e.id)
      .sort((a, b) => (hex(`ich194:${a}`) < hex(`ich194:${b}`) ? -1 : 1))
    ids.forEach((id, i) => ((i % 2 === 0) === primaSelezione ? selezione : controllo).push(id))
  }
  return { selezione: selezione.sort(), controllo: controllo.sort() }
}

export type RegolaJev = { soglia: number; timeout_ms: number }

// Jev gira solo sui `retain`: errore o tempo oltre il timeout → skip gate_error; sotto soglia → skip jev_rejected.
export function conJev(r: RigaGate, { soglia, timeout_ms }: RegolaJev): RigaGate {
  if (r.verdetto !== 'retain') return r
  const j = r.jev
  if (!j || j.errore || j.f1 === undefined || j.latenza_ms > timeout_ms)
    return { ...r, verdetto: 'skip', motivo: 'gate_error', errore: j?.errore ?? (j ? 'jev_timeout' : 'jev_assente') }
  return j.f1 < soglia ? { ...r, verdetto: 'skip', motivo: 'jev_rejected' } : r
}

export type MetricheGate = {
  finestre: number
  precisione: number | null
  copertura: number | null
  tp: number
  retain: number
  falsi_retain: number
  uncertain: number
  non_valide: number
  errori: number
  jev_respinte: number
  p50_ms: number | null
  p95_ms: number | null
}

const pct1 = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : null)

export function metricheGate(righe: RigaGate[], attese: Map<string, Azione>): MetricheGate {
  const retain = righe.filter(r => r.verdetto === 'retain')
  const tp = retain.filter(r => attese.get(r.id) === 'retain').length
  const daSalvare = righe.filter(r => attese.get(r.id) === 'retain').length
  // Latenza della sola chiamata del gate, come nella baseline; un errore di Jev non la cambia.
  const lat = righe.map(r => r.latenza_ms)
  return {
    finestre: righe.length,
    precisione: pct1(tp, retain.length),
    copertura: pct1(tp, daSalvare),
    tp,
    retain: retain.length,
    falsi_retain: retain.length - tp,
    uncertain: righe.filter(r => r.verdetto === 'uncertain').length,
    non_valide: righe.filter(r => r.non_valida).length,
    errori: righe.filter(r => r.errore && !r.non_valida).length,
    jev_respinte: righe.filter(r => r.motivo === 'jev_rejected').length,
    p50_ms: percentile(lat, 50),
    p95_ms: percentile(lat, 95),
  }
}

// Mediana per colonna sui giri, come la tabella della baseline.
export function medianaGiri(giri: MetricheGate[]): MetricheGate {
  const k = Object.keys(giri[0]!) as (keyof MetricheGate)[]
  return Object.fromEntries(k.map(c => [c, mediana(giri.map(g => g[c]))])) as MetricheGate
}

// Rapporti esatti (da 0 a 1) su una metà, mediana dei giri: la scelta della soglia non usa arrotondamenti.
export function medianeEsatte(giri: RigaGate[][], ids: Set<string>, attese: Map<string, Azione>, regola: RegolaJev) {
  const r = giri.map(g => {
    const righe = g.filter(x => ids.has(x.id)).map(x => conJev(x, regola))
    const retain = righe.filter(x => x.verdetto === 'retain')
    const tp = retain.filter(x => attese.get(x.id) === 'retain').length
    const daSalvare = righe.filter(x => attese.get(x.id) === 'retain').length
    return { precisione: retain.length ? tp / retain.length : null, copertura: daSalvare ? tp / daSalvare : null, retain: retain.length }
  })
  return { precisione: mediana(r.map(x => x.precisione)), copertura: mediana(r.map(x => x.copertura)), retain: mediana(r.map(x => x.retain)) }
}

// Nella curva precisione e copertura sono percentuali con un decimale, come nel rapporto.
export type PuntoSoglia = { soglia: number; precisione: number | null; copertura: number | null; retain: number | null }
export type SceltaSoglia = { soglia: number | null; copertura_minima: number | null; curva: PuntoSoglia[] }

const EPS = 1e-12
const r1 = (x: number | null) => (x === null ? null : Math.round(x * 1000) / 10)

// ADR 0015: sulla metà data, per ogni soglia della griglia, mediana dei giri di precisione e copertura;
// vince la precisione più alta con copertura >= copertura_minima (rapporto esatto, da 0 a 1); a parità
// la copertura più alta, poi la soglia più bassa.
export function scegliSoglia(
  giri: RigaGate[][],
  ids: Set<string>,
  attese: Map<string, Azione>,
  copertura_minima: number | null,
  timeout_ms: number,
  griglia: number[] = Array.from({ length: 101 }, (_, i) => i / 100),
): SceltaSoglia {
  const esatte = griglia.map(soglia => ({ soglia, ...medianeEsatte(giri, ids, attese, { soglia, timeout_ms }) }))
  let best: (typeof esatte)[number] | undefined
  for (const p of esatte) {
    if (p.precisione === null || p.copertura === null) continue
    if (copertura_minima !== null && p.copertura < copertura_minima - EPS) continue
    const pari = best && Math.abs(p.precisione - best.precisione!) <= EPS
    if (!best || p.precisione > best.precisione! + EPS || (pari && p.copertura > best.copertura! + EPS)) best = p
  }
  return {
    soglia: best?.soglia ?? null,
    copertura_minima: r1(copertura_minima),
    curva: esatte.map(p => ({ soglia: p.soglia, precisione: r1(p.precisione), copertura: r1(p.copertura), retain: p.retain })),
  }
}

// Filtro del recall --------------------------------------------------------------------------------

export type Classe = 'high' | 'medium' | 'low'
export type Candidato = { id: string; pertinente: boolean; bypass: boolean; classe?: Classe }
export type EsitoFiltro = { iniettate: Candidato[]; proposte: Candidato[]; cadute: Candidato[] }

// Routing del legacy (PLAYBOOK.md A.6): bypass e high entrano; se non entra niente, i medium diventano
// la domanda di consenso; il resto cade. Filtro fallito → entra tutto (fail-open).
export function instrada(candidati: Candidato[], fallito: boolean): EsitoFiltro {
  if (fallito) return { iniettate: candidati, proposte: [], cadute: [] }
  const iniettate = candidati.filter(c => c.bypass || c.classe === 'high')
  const medium = candidati.filter(c => !c.bypass && c.classe === 'medium')
  const proposte = iniettate.length ? [] : medium
  return { iniettate, proposte, cadute: candidati.filter(c => !iniettate.includes(c) && !proposte.includes(c)) }
}

export type MetricheFiltro = {
  domande: number
  iniettate: number
  iniettate_pertinenti: number
  pertinenti_perse: number
  domande_di_consenso: number
  medium_proposte: number
  proposte_pertinenti: number
  domande_senza_pertinenti_iniettate: number
  fail_open: number
}

export function metricheFiltro(casi: { candidati: Candidato[]; fallito: boolean }[]): MetricheFiltro {
  const m: MetricheFiltro = {
    domande: casi.length, iniettate: 0, iniettate_pertinenti: 0, pertinenti_perse: 0, domande_di_consenso: 0,
    medium_proposte: 0, proposte_pertinenti: 0, domande_senza_pertinenti_iniettate: 0, fail_open: 0,
  }
  for (const c of casi) {
    const e = instrada(c.candidati, c.fallito)
    m.iniettate += e.iniettate.length
    m.iniettate_pertinenti += e.iniettate.filter(x => x.pertinente).length
    m.pertinenti_perse += e.cadute.filter(x => x.pertinente).length
    m.domande_di_consenso += e.proposte.length ? 1 : 0
    m.medium_proposte += e.proposte.length
    m.proposte_pertinenti += e.proposte.filter(x => x.pertinente).length
    m.domande_senza_pertinenti_iniettate += e.iniettate.some(x => x.pertinente) ? 0 : 1
    m.fail_open += c.fallito ? 1 : 0
  }
  return m
}
