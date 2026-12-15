import { diProduzione, type Esito, type Usage } from './dataset'
import type { CorsaFiltro, FiltroConfig, RiferimentoFiltro, RigaFiltro } from './filtro'
import { completi, type Latenza, latenza, mediana, pct1 } from './metrics'
import { avvisiDataset, type Confronto, confronto, pct, somma, tabella, tok } from './report'

// Metriche, riepilogo e rapporto del benchmark filtro (spec/benchmark/spec.md §6, §8): per giro completo, poi mediana
// dei giri colonna per colonna; corsa e riferimento con lo stesso codice. Niente PASS/FAIL, niente costi.

export const COLONNE_FILTRO = [
  'domande',
  'iniettate',
  'iniettate_pertinenti',
  'percentuale_pertinenti',
  'pertinenti_perse',
  'domande_di_consenso',
  'proposte',
  'proposte_pertinenti',
  'domande_senza_pertinenti_iniettate',
  'fail_open',
] as const
export type ColonneFiltro = Record<(typeof COLONNE_FILTRO)[number], number | null>
export type MisuraFiltro = {
  giri_completi: number[]
  qualita: ColonneFiltro
  // Tutti i risultati iniettati, dai giri completi; assente senza giri completi.
  senza_filtro: ColonneFiltro | null
  latenze: { filtro: Latenza }
}

// Un giro. Proposte: tutte le memorie che la scelta manda alla domanda (decisione dell'utente su ICH-497); domande di
// consenso: righe con almeno una proposta. La percentuale si calcola nel giro, con un decimale.
function colonne(righe: readonly RigaFiltro[]): ColonneFiltro {
  let iniettate = 0
  let pertinenti = 0
  let perse = 0
  let consenso = 0
  let proposte = 0
  let proposteP = 0
  let senza = 0
  let failOpen = 0
  for (const r of righe) {
    const inj = r.risultati.filter(x => x.destino === 'iniettata')
    const prop = r.risultati.filter(x => x.destino === 'proposta')
    iniettate += inj.length
    pertinenti += inj.filter(x => x.pertinente).length
    perse += r.risultati.filter(x => x.destino === 'caduta' && x.pertinente).length
    if (prop.length > 0) consenso++
    proposte += prop.length
    proposteP += prop.filter(x => x.pertinente).length
    if (!inj.some(x => x.pertinente)) senza++
    if (r.filtro !== null && r.filtro.esito !== 'valida') failOpen++
  }
  return {
    domande: righe.length,
    iniettate,
    iniettate_pertinenti: pertinenti,
    percentuale_pertinenti: pct1(pertinenti, iniettate),
    pertinenti_perse: perse,
    domande_di_consenso: consenso,
    proposte,
    proposte_pertinenti: proposteP,
    domande_senza_pertinenti_iniettate: senza,
    fail_open: failOpen,
  }
}

function mediane(giri: readonly ColonneFiltro[]): ColonneFiltro {
  const m = (k: (typeof COLONNE_FILTRO)[number]) => mediana(giri.map(g => g[k]))
  return {
    domande: m('domande'),
    iniettate: m('iniettate'),
    iniettate_pertinenti: m('iniettate_pertinenti'),
    percentuale_pertinenti: m('percentuale_pertinenti'),
    pertinenti_perse: m('pertinenti_perse'),
    domande_di_consenso: m('domande_di_consenso'),
    proposte: m('proposte'),
    proposte_pertinenti: m('proposte_pertinenti'),
    domande_senza_pertinenti_iniettate: m('domande_senza_pertinenti_iniettate'),
    fail_open: m('fail_open'),
  }
}

const senzaFiltro = (r: RigaFiltro): RigaFiltro => ({ ...r, filtro: null, risultati: r.risultati.map(x => ({ ...x, destino: 'iniettata' })) })

// Metriche di qualità sui giri completi dell'elenco (decisione A3); latenze su ogni chiamata con un esito di
// produzione, in tutti i tentativi (§8).
export function misuraFiltro(domande: readonly string[], giri: number, righe: readonly RigaFiltro[]): MisuraFiltro {
  const g = completi(domande, giri, righe)
  return {
    giri_completi: g.map(x => x.giro),
    qualita: mediane(g.map(x => colonne(x.righe))),
    senza_filtro: g.length === 0 ? null : mediane(g.map(x => colonne(x.righe.map(senzaFiltro)))),
    latenze: { filtro: latenza(righe.flatMap(r => (r.filtro && diProduzione(r.filtro.esito) ? [r.filtro.latenza_ms] : []))) },
  }
}

export type ErroriFiltro = { non_valide: number; timeout: number; rifiutate: number; tecnici: number; chiave: number }
export type RiepilogoFiltro = {
  sottocomando: 'filtro'
  data: string
  corsa: { data: string; versione_mod: string; versioni_mod: string[]; config: FiltroConfig; dataset: Record<string, string>; giri: number }
  righe: { attese: number; complete: number; mancanti: number }
  token: { anthropic: Usage | null }
  // Per tipo, su tutti i tentativi, anche delle righe poi rifatte (§8).
  errori: ErroriFiltro
  riferimento: { nome: string; recall_max_results: number; dataset: Record<string, string> | null }
  avvisi: string[]
  metriche: MisuraFiltro
  metriche_riferimento: MisuraFiltro
  confronto: Confronto[]
}

export function riepilogoFiltro(corsa: CorsaFiltro, righe: readonly RigaFiltro[], rif: RiferimentoFiltro, data: string): RiepilogoFiltro {
  const ids = new Set(corsa.domande)
  const complete = new Set(righe.filter(r => r.completa && r.giro <= corsa.giri && ids.has(r.id)).map(r => `${r.giro}\t${r.id}`)).size
  const attese = corsa.giri * corsa.domande.length
  const quante = (e: Esito) => righe.filter(r => r.filtro?.esito === e).length
  const errori: ErroriFiltro = { non_valide: quante('non_valida'), timeout: quante('timeout'), rifiutate: quante('rifiutata'), tecnici: quante('tecnico'), chiave: quante('chiave') }
  const versioniMod = [...new Set([corsa.versione_mod, ...corsa.lanci.map(l => l.versione_mod)])]
  const k = corsa.config.recall_max_results

  const avvisi: string[] = []
  if (attese > complete) avvisi.push(`misura incompleta: ${attese - complete} righe mancanti`)
  if (errori.rifiutate > 0) avvisi.push(`${errori.rifiutate} risposte rifiutate dal fornitore`)
  if (errori.chiave > 0) avvisi.push(`${errori.chiave} chiamate con la chiave rifiutata (http 401 o 403): la corsa si è fermata`)
  avvisi.push(...avvisiDataset(corsa.dataset, rif, ids))
  if (rif.max_results !== k) avvisi.push(`recall_max_results del riferimento (${rif.max_results}) diverso da quello della corsa (${k})`)
  if (versioniMod.length > 1) avvisi.push(`versioni della mod diverse fra i lanci della corsa: ${versioniMod.join(', ')}`)

  const m = misuraFiltro(corsa.domande, corsa.giri, righe)
  const mRif = misuraFiltro(rif.domande, rif.giri, rif.righe)
  return {
    sottocomando: 'filtro',
    data,
    corsa: { data: corsa.data, versione_mod: corsa.versione_mod, versioni_mod: versioniMod, config: corsa.config, dataset: corsa.dataset, giri: corsa.giri },
    righe: { attese, complete, mancanti: attese - complete },
    token: { anthropic: somma(righe.map(r => r.filtro?.usage)) },
    errori,
    riferimento: { nome: rif.nome, recall_max_results: rif.max_results, dataset: rif.dataset },
    avvisi,
    metriche: m,
    metriche_riferimento: mRif,
    confronto: [
      ...COLONNE_FILTRO.map(c => confronto(`qualita.${c}`, m.qualita[c], mRif.qualita[c])),
      ...(['p50', 'p95', 'n'] as const).map(c => confronto(`latenze.filtro.${c}`, m.latenze.filtro[c], mRif.latenze.filtro[c])),
    ],
  }
}

export function markdownFiltro(r: RiepilogoFiltro): string {
  const c = r.corsa
  const e = r.errori
  const out: string[] = ['# Benchmark filtro', '']
  if (r.avvisi.length > 0) out.push(...r.avvisi.map(a => `- **Avviso:** ${a}`), '')
  out.push(
    `- Sottocomando: \`${r.sottocomando}\``,
    `- Data del rapporto (UTC): ${r.data}`,
    `- Corsa: iniziata il ${c.data} (UTC), versione della mod ${c.versione_mod}`,
    `- Config della corsa: ${Object.entries(c.config).map(([k, v]) => `\`${k}\` = \`${JSON.stringify(v)}\``).join(', ')}`,
    `- Dataset: ${Object.entries(c.dataset).map(([k, v]) => `\`${k}\` sha256 \`${v}\``).join(', ')}`,
    `- Giri: ${c.giri} (completi: ${r.metriche.giri_completi.join(', ') || 'nessuno'}); righe complete ${r.righe.complete}, mancanti ${r.righe.mancanti}`,
    `- Esiti del filtro in tutti i tentativi (righe rifatte o da rifare): non valide ${e.non_valide}, timeout ${e.timeout}, rifiutate ${e.rifiutate}, errori tecnici ${e.tecnici}, chiave rifiutata ${e.chiave}`,
    `- Token: Anthropic ${tok(r.token.anthropic)}`,
    `- Riferimento: ${r.riferimento.nome} (\`recall_max_results\` ${r.riferimento.recall_max_results}; giri completi: ${r.metriche_riferimento.giri_completi.join(', ') || 'nessuno'})`,
    '',
    '## Filtro (mediana dei giri completi)',
    '',
    ...tabella(r.confronto, 'qualita.'),
    '',
  )
  const s = r.metriche.senza_filtro
  if (s !== null) {
    out.push(
      '## Senza filtro (tutti i risultati iniettati, giri completi della corsa)',
      '',
      '| Metrica | Valore |',
      '|---|---|',
      ...COLONNE_FILTRO.map(k => `| ${k} | ${k === 'percentuale_pertinenti' ? pct(s[k]) : (s[k] ?? '—')} |`),
      '',
    )
  }
  out.push('## Latenze del filtro (tutte le chiamate con un esito di produzione)', '', ...tabella(r.confronto, 'latenze.filtro.'), '')
  return out.join('\n')
}
