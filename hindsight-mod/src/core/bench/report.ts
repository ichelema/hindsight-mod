import { CATALOG } from '../config'
import { type Corsa, type CorsaConfig, type Riferimento, type Riga, stessi, type Usage } from './dataset'
import type { GateProvider } from './gate'
import { COLONNE, type Colonne, conJev, esatte, type Insieme, type Misura, misura, PARTI, type Parte, scegliSoglia } from './metrics'

// Riepilogo e rapporto del benchmark gate (spec/benchmark/spec.md §8, §9): metriche della corsa e del riferimento
// ricalcolate con lo stesso codice e la stessa soglia, confronto con le differenze, avvisi in testa. Niente PASS/FAIL,
// niente costi.

export type Unita = 'punti' | 'unità' | 'ms' | 'decimali'
export type Confronto = { metrica: string; corsa: number | null; riferimento: number | null; differenza: number | null; unita: Unita }
export type Scelta = {
  soglia: number | null
  soglia_config: number
  // Copertura su selezione del riferimento alla soglia di default del catalogo, in percentuale con un decimale.
  copertura_minima: number | null
  riferimento_modello: string
  soglia_riferimento: number
  parti: Record<Parte, Colonne> | null
}
export type Riepilogo = {
  sottocomando: 'gate'
  data: string
  corsa: { data: string; versione_mod: string; versioni_mod: string[]; config: CorsaConfig; dataset: Record<string, string>; giri: number }
  righe: { attese: number; complete: number; mancanti: number }
  token: Record<GateProvider, Usage | null>
  versioni_jev: Record<string, number>
  rifiutate: number
  // network, 408, 429, 5xx ed errori sconosciuti di tutti i tentativi, anche di righe poi rifatte (§8).
  tecnici: number
  chiave_rifiutata: number
  riferimento: { nome: string; modello: string; versioni_jev: Record<string, number>; dataset: Record<string, string> | null }
  avvisi: string[]
  metriche: Misura
  metriche_riferimento: Misura
  scelta: Scelta | null
  confronto: Confronto[]
}

// Token su tutti i tentativi; assenti se nessuna riga ha usage (le righe di ICH-194).
export const somma = (us: (Usage | null | undefined)[]): Usage | null => {
  const v = us.filter((u): u is Usage => u !== null && u !== undefined)
  return v.length === 0 ? null : { ingresso: v.reduce((a, u) => a + u.ingresso, 0), uscita: v.reduce((a, u) => a + u.uscita, 0) }
}

const token = (righe: readonly Riga[]): Record<GateProvider, Usage | null> => ({ openai: somma(righe.map(r => r.gate.usage)), typesafe: somma(righe.map(r => r.jev?.usage)) })

function versioni(righe: readonly Riga[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const r of righe) if (r.jev?.model) out[r.jev.model] = (out[r.jev.model] ?? 0) + 1
  return out
}

const quante = (righe: readonly Riga[], esito: string) => righe.filter(r => r.gate.esito === esito).length + righe.filter(r => r.jev?.esito === esito).length

const unita = (metrica: string): Unita =>
  /(precisione|copertura|percentuale_pertinenti)$/.test(metrica) ? 'punti'
  : /p(50|95)$/.test(metrica) ? 'ms'
  : /\.(mrr|r1|r3|risultati_medi)$/.test(metrica) ? 'decimali'
  : 'unità'

// Differenza sui valori mostrati: le percentuali hanno un decimale, MRR, R@k e risultati medi del recall tre.
export function confronto(metrica: string, corsa: number | null, riferimento: number | null): Confronto {
  const u = unita(metrica)
  const d = corsa === null || riferimento === null ? null
    : u === 'punti' ? Math.round((corsa - riferimento) * 10) / 10
    : u === 'decimali' ? Math.round((corsa - riferimento) * 1000) / 1000
    : corsa - riferimento
  return { metrica, corsa, riferimento, differenza: d, unita: u }
}

function confronti(a: Misura, b: Misura, jev: boolean): Confronto[] {
  const out: Confronto[] = COLONNE.map(k => confronto(`senza_jev.${k}`, a.senza_jev[k], b.senza_jev[k]))
  if (jev) out.push(...COLONNE.map(k => confronto(`con_jev.${k}`, a.con_jev?.[k] ?? null, b.con_jev?.[k] ?? null)))
  for (const c of jev ? (['gate', 'jev'] as const) : (['gate'] as const))
    for (const k of ['p50', 'p95', 'n'] as const) out.push(confronto(`latenze.${c}.${k}`, a.latenze[c][k], b.latenze[c][k]))
  if (jev)
    for (const p of a.curva ?? []) {
      const q = b.curva?.find(x => x.soglia === p.soglia)
      for (const parte of PARTI)
        for (const k of ['precisione', 'copertura', 'retain'] as const) out.push(confronto(`curva.${p.soglia}.${parte}.${k}`, p[parte][k], q?.[parte][k] ?? null))
    }
  return out
}

// Il dataset del riferimento: senza sha256 (righe di ICH-194) una nota fissa e il controllo degli id di ogni giro
// (decisione A6); altrimenti il confronto degli sha256.
export function avvisiDataset(
  dataset: Record<string, string>,
  rif: { dataset: Record<string, string> | null; giri: number; righe: readonly { giro: number; id: string }[] },
  ids: Set<string>,
): string[] {
  const avvisi: string[] = []
  if (rif.dataset === null) {
    avvisi.push('riferimento senza sha256 del dataset (righe di ICH-194): il confronto vale solo se gli id coincidono')
    for (let g = 1; g <= rif.giri; g++)
      if (!stessi(new Set(rif.righe.filter(r => r.giro === g).map(r => r.id)), ids))
        avvisi.push(`dataset del riferimento diverso: il giro ${g} del riferimento non ha gli stessi ${ids.size} id della corsa`)
  } else if (Object.keys({ ...dataset, ...rif.dataset }).some(k => dataset[k] !== rif.dataset?.[k]))
    avvisi.push('dataset del riferimento diverso da quello della corsa (sha256)')
  return avvisi
}

export function riepilogo(corsa: Corsa, righe: readonly Riga[], rif: Riferimento, data: string): Riepilogo {
  const jev = corsa.config.retain_jev_enabled
  const soglia = corsa.config.retain_jev_threshold
  const ins: Insieme = { finestre: corsa.finestre, giri: corsa.giri, jev, righe }
  const insRif: Insieme = { finestre: rif.finestre, giri: rif.giri, jev: rif.jev && jev, righe: rif.righe }
  const ids = new Set(corsa.finestre.map(f => f.id))
  const complete = new Set(righe.filter(r => r.completa && r.giro <= corsa.giri && ids.has(r.id)).map(r => `${r.giro}\t${r.id}`)).size
  const attese = corsa.giri * corsa.finestre.length
  const v = versioni(righe)
  const vRif = versioni(rif.righe)
  const versioniMod = [...new Set([corsa.versione_mod, ...corsa.lanci.map(l => l.versione_mod)])]
  const rifiutate = quante(righe, 'rifiutata')
  const chiave = quante(righe, 'chiave')

  const avvisi: string[] = []
  if (attese > complete) avvisi.push(`misura incompleta: ${attese - complete} righe mancanti`)
  if (rifiutate > 0) avvisi.push(`${rifiutate} risposte rifiutate dal fornitore`)
  if (chiave > 0) avvisi.push(`${chiave} chiamate con la chiave rifiutata (http 401 o 403): la corsa si è fermata`)
  avvisi.push(...avvisiDataset(corsa.dataset, rif, ids))
  const nomiV = new Set(Object.keys(v))
  const nomiRif = new Set(Object.keys(vRif))
  if (nomiV.size > 0 && nomiRif.size > 0 && !stessi(nomiV, nomiRif))
    avvisi.push(`versione di Jev diversa: corsa ${[...nomiV].join(', ')}, riferimento ${[...nomiRif].join(', ')}`)
  const def = CATALOG.retain_gate_model.def
  if (rif.modello !== def)
    avvisi.push(`il modello del gate del riferimento (${rif.modello}) è diverso dal default del catalogo (${def}): la copertura minima non è la copertura di oggi`)
  if (versioniMod.length > 1) avvisi.push(`versioni della mod diverse fra i lanci della corsa: ${versioniMod.join(', ')}`)

  // Copertura minima dal riferimento alla soglia di default del catalogo, mai a quella della corsa (ADR 0015, ADR 0021).
  const sogliaDef = CATALOG.retain_jev_threshold.def
  let scelta: Scelta | null = null
  // Le colonne alla soglia scelta, con il riferimento alla stessa soglia (§8: ogni metrica presente da tutte e due le parti).
  const allaScelta: Confronto[] = []
  if (jev) {
    const minima = rif.jev ? esatte({ ...insRif, jev: true }, sogliaDef, 'selezione').copertura : null
    const s = scegliSoglia(ins, minima)
    scelta = {
      soglia: s,
      soglia_config: soglia,
      copertura_minima: minima === null ? null : Math.round(minima * 1000) / 10,
      riferimento_modello: rif.modello,
      soglia_riferimento: sogliaDef,
      parti: s === null ? null : { tutto: conJev(ins, s, 'tutto'), selezione: conJev(ins, s, 'selezione'), controllo: conJev(ins, s, 'controllo') },
    }
    const parti = scelta.parti
    if (s !== null && parti !== null)
      for (const p of PARTI) {
        const q = insRif.jev ? conJev(insRif, s, p) : null
        for (const k of COLONNE) allaScelta.push(confronto(`scelta.${p}.${k}`, parti[p][k], q?.[k] ?? null))
      }
  }
  const m = misura(ins, soglia)
  const mRif = misura(insRif, soglia)
  return {
    sottocomando: 'gate',
    data,
    corsa: { data: corsa.data, versione_mod: corsa.versione_mod, versioni_mod: versioniMod, config: corsa.config, dataset: corsa.dataset, giri: corsa.giri },
    righe: { attese, complete, mancanti: attese - complete },
    token: token(righe),
    versioni_jev: v,
    rifiutate,
    tecnici: quante(righe, 'tecnico'),
    chiave_rifiutata: chiave,
    riferimento: { nome: rif.nome, modello: rif.modello, versioni_jev: vRif, dataset: rif.dataset },
    avvisi,
    metriche: m,
    metriche_riferimento: mRif,
    scelta,
    confronto: [...confronti(m, mRif, jev), ...allaScelta],
  }
}

// Markdown ----------------------------------------------------------------------------------------------------------

const comma = (s: string) => s.replace('.', ',')
export const pct = (v: number | null) => (v === null ? '—' : `${comma(v.toFixed(1))}%`)
const soglia2 = (v: number) => comma(v.toFixed(2))
function valore(v: number | null, u: Unita): string {
  if (v === null) return '—'
  return u === 'punti' ? pct(v) : u === 'ms' ? `${v} ms` : u === 'decimali' ? comma(v.toFixed(3)) : String(v)
}
function differenza(d: number | null, u: Unita): string {
  if (d === null) return '—'
  const s = d > 0 ? '+' : ''
  return u === 'punti' ? `${s}${comma(d.toFixed(1))} punti` : u === 'ms' ? `${s}${d} ms` : u === 'decimali' ? `${s}${comma(d.toFixed(3))}` : `${s}${d}`
}
const lista = (o: Record<string, number>) => {
  const e = Object.entries(o)
  return e.length === 0 ? '—' : e.map(([k, n]) => `\`${k}\` (${n} chiamate)`).join(', ')
}
export const tok = (u: Usage | null) => (u === null ? '—' : `ingresso ${u.ingresso}, uscita ${u.uscita}`)

export function tabella(righe: readonly Confronto[], prefisso: string): string[] {
  return [
    '| Metrica | Corsa | Riferimento | Differenza |',
    '|---|---|---|---|',
    ...righe
      .filter(c => c.metrica.startsWith(prefisso))
      .map(c => `| ${c.metrica.slice(prefisso.length)} | ${valore(c.corsa, c.unita)} | ${valore(c.riferimento, c.unita)} | ${differenza(c.differenza, c.unita)} |`),
  ]
}

// La tabella senza riferimento: solo i numeri della corsa (recall senza --riferimento, §8).
export function tabellaCorsa(righe: readonly Confronto[], prefisso: string): string[] {
  return [
    '| Metrica | Corsa |',
    '|---|---|',
    ...righe.filter(c => c.metrica.startsWith(prefisso)).map(c => `| ${c.metrica.slice(prefisso.length)} | ${valore(c.corsa, c.unita)} |`),
  ]
}

export function markdown(r: Riepilogo): string {
  const c = r.corsa
  const out: string[] = ['# Benchmark gate', '']
  if (r.avvisi.length > 0) out.push(...r.avvisi.map(a => `- **Avviso:** ${a}`), '')
  out.push(
    `- Sottocomando: \`${r.sottocomando}\``,
    `- Data del rapporto (UTC): ${r.data}`,
    `- Corsa: iniziata il ${c.data} (UTC), versione della mod ${c.versione_mod}`,
    `- Config della corsa: ${Object.entries(c.config).map(([k, v]) => `\`${k}\` = \`${JSON.stringify(v)}\``).join(', ')}`,
    `- Dataset: ${Object.entries(c.dataset).map(([k, v]) => `\`${k}\` sha256 \`${v}\``).join(', ')}`,
    `- Giri: ${c.giri} (completi: ${r.metriche.giri_completi.join(', ') || 'nessuno'}); righe complete ${r.righe.complete}, mancanti ${r.righe.mancanti}`,
    `- Errori tecnici in tutti i tentativi (righe rifatte o da rifare): ${r.tecnici}`,
    `- Token: OpenAI ${tok(r.token.openai)}; TypeSafe ${tok(r.token.typesafe)}`,
    `- Versioni di Jev: ${lista(r.versioni_jev)}`,
    `- Riferimento: ${r.riferimento.nome} (modello del gate \`${r.riferimento.modello}\`; giri completi: ${r.metriche_riferimento.giri_completi.join(', ') || 'nessuno'}; versioni di Jev: ${lista(r.riferimento.versioni_jev)})`,
    '',
    '## Gate senza Jev',
    '',
    ...tabella(r.confronto, 'senza_jev.'),
    '',
  )
  const s = r.scelta
  if (s !== null) {
    out.push(`## Gate con Jev alla soglia della config (${soglia2(c.config.retain_jev_threshold)})`, '', ...tabella(r.confronto, 'con_jev.'), '')
    out.push(
      '## Scelta della soglia di Jev (ADR 0015, su selezione)',
      '',
      `- Soglia della config: ${soglia2(s.soglia_config)}`,
      `- Copertura minima: ${pct(s.copertura_minima)}, dal riferimento (modello del gate \`${s.riferimento_modello}\`) alla soglia ${soglia2(s.soglia_riferimento)}`,
      `- Soglia scelta: ${s.soglia === null ? '—' : soglia2(s.soglia)}`,
      '',
    )
    if (s.parti !== null) for (const p of PARTI) out.push(`### Soglia scelta: ${p}`, '', ...tabella(r.confronto, `scelta.${p}.`), '')
  }
  out.push('## Latenze (tutte le chiamate con un esito di produzione)', '', ...tabella(r.confronto, 'latenze.'), '')
  if (r.metriche.curva !== null) {
    out.push(
      '## Curva delle soglie di Jev',
      '',
      'Ogni cella: corsa / riferimento (differenza). Precisione e copertura in percentuale.',
      '',
      `| Soglia | ${PARTI.flatMap(p => ['precisione', 'copertura', 'retain'].map(k => `${p}: ${k}`)).join(' | ')} |`,
      `|---|${PARTI.flatMap(() => ['---', '---', '---']).join('|')}|`,
    )
    const perNome = new Map(r.confronto.map(x => [x.metrica, x]))
    for (const p of r.metriche.curva) {
      const celle = PARTI.flatMap(parte =>
        (['precisione', 'copertura', 'retain'] as const).map(k => {
          const x = perNome.get(`curva.${p.soglia}.${parte}.${k}`)
          const f = (v: number | null) => (v === null ? '—' : k === 'retain' ? String(v) : comma(v.toFixed(1)))
          return x ? `${f(x.corsa)} / ${f(x.riferimento)} (${x.differenza === null ? '—' : `${x.differenza > 0 ? '+' : ''}${f(x.differenza)}`})` : '—'
        }),
      )
      out.push(`| ${soglia2(p.soglia)} | ${celle.join(' | ')} |`)
    }
    out.push('')
  }
  return out.join('\n')
}
