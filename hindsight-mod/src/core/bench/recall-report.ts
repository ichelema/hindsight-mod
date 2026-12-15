import { completi, type Latenza, latenza, mediana } from './metrics'
import type { CorsaRecall, EsitoChiamata, RecallConfig, RiferimentoRecall, RigaRecall } from './recall'
import { avvisiDataset, type Confronto, confronto, tabella, tabellaCorsa } from './report'

// Metriche, riepilogo e rapporto del benchmark recall (spec/benchmark/spec.md §7, §8): per giro completo, poi mediana dei
// giri colonna per colonna; corsa e riferimento con lo stesso codice, ognuno con il suo K (decisione A4 su ICH-498).
// Niente PASS/FAIL, niente costi.

export const COLONNE_RECALL = ['domande', 'mrr', 'r1', 'r3', 'trovate_in_k', 'trovate_nel_server', 'risultati_medi'] as const
export type ColonneRecall = Record<(typeof COLONNE_RECALL)[number], number | null>
export type MisuraRecall = { giri_completi: number[]; qualita: ColonneRecall; latenze: { recall: Latenza } }

// Le domande del dataset che il rapporto segnala (§7): formulazione superata e fatti storici.
export const NOTE_DATASET = [
  '`q02` chiede l\'embedder «ora in produzione» e si aspetta ZeroEntropy, spento il 2026-09-04',
  '`q01` e `q14` chiedono fatti storici',
]

const dec3 = (x: number) => Math.round(x * 1000) / 1000

// Rango: la posizione (da 1) del primo risultato pertinente nella lista finale; assente se non ce n'è.
const rango = (r: RigaRecall) => {
  const i = r.finale.indexOf(true)
  return i < 0 ? null : i + 1
}

// Un giro: MRR = somma di 1/rango diviso n; R@k = domande con rango ≤ k diviso n, solo se k ≤ K; con 3 decimali nel giro.
function colonne(righe: readonly RigaRecall[], k: number): ColonneRecall {
  const n = righe.length
  const ranghi = righe.map(rango).filter((x): x is number => x !== null)
  const r = (soglia: number) => (soglia <= k && n > 0 ? dec3(ranghi.filter(x => x <= soglia).length / n) : null)
  return {
    domande: n,
    mrr: n > 0 ? dec3(ranghi.reduce((a, x) => a + 1 / x, 0) / n) : null,
    r1: r(1),
    r3: r(3),
    trovate_in_k: ranghi.length,
    trovate_nel_server: righe.filter(x => x.nel_server).length,
    risultati_medi: n > 0 ? dec3(righe.reduce((a, x) => a + x.finale.length, 0) / n) : null,
  }
}

// Metriche di qualità sui giri completi dell'elenco (decisione A3 su ICH-496); latenza della riga, dalla prima richiesta
// al taglio finale, sulle righe complete di tutti i tentativi (§8, decisione A7).
export function misuraRecall(domande: readonly string[], giri: number, k: number, righe: readonly RigaRecall[]): MisuraRecall {
  const g = completi(domande, giri, righe).map(x => colonne(x.righe, k))
  const qualita = Object.fromEntries(COLONNE_RECALL.map(c => [c, mediana(g.map(x => x[c]))])) as ColonneRecall
  return { giri_completi: completi(domande, giri, righe).map(x => x.giro), qualita, latenze: { recall: latenza(righe.flatMap(r => (r.completa ? [r.latenza_ms] : []))) } }
}

export type Errori = { non_valide: number; timeout: number; rifiutate: number; tecnici: number; chiave: number }
export type RiepilogoRecall = {
  sottocomando: 'recall'
  data: string
  corsa: { data: string; versione_mod: string; versioni_mod: string[]; api_base: string; config: RecallConfig; banks: string[]; k: number; dataset: Record<string, string>; giri: number }
  righe: { attese: number; complete: number; mancanti: number }
  // usage.total_tokens di Voyage, su tutti i tentativi; assente senza chiamate con usage.
  token: { voyage: number | null }
  // Per fornitore, su tutti i tentativi, anche delle righe poi rifatte (§8).
  errori: { hindsight: Errori; voyage: Errori }
  riferimento: { nome: string; banks: string[]; k: number; dataset: Record<string, string> } | null
  avvisi: string[]
  note: string[]
  metriche: MisuraRecall
  metriche_riferimento: MisuraRecall | null
  confronto: Confronto[]
}

function errori(esiti: readonly EsitoChiamata[]): Errori {
  const q = (e: EsitoChiamata) => esiti.filter(x => x === e).length
  return { non_valide: q('non_valida'), timeout: q('timeout'), rifiutate: q('rifiutata'), tecnici: q('tecnico'), chiave: q('chiave') }
}

export function riepilogoRecall(corsa: CorsaRecall, righe: readonly RigaRecall[], rif: RiferimentoRecall | null, data: string): RiepilogoRecall {
  const ids = new Set(corsa.domande)
  const complete = new Set(righe.filter(r => r.completa && r.giro <= corsa.giri && ids.has(r.id)).map(r => `${r.giro}\t${r.id}`)).size
  const attese = corsa.giri * corsa.domande.length
  const e = { hindsight: errori(righe.flatMap(r => r.banks.map(b => b.esito))), voyage: errori(righe.flatMap(r => (r.rerank ? [r.rerank.esito] : []))) }
  const rifiutate = e.hindsight.rifiutate + e.voyage.rifiutate
  const chiave = e.hindsight.chiave + e.voyage.chiave
  const token = righe.flatMap(r => (r.rerank?.token == null ? [] : [r.rerank.token]))
  const versioniMod = [...new Set([corsa.versione_mod, ...corsa.lanci.map(l => l.versione_mod)])]

  const avvisi: string[] = []
  if (attese > complete) avvisi.push(`misura incompleta: ${attese - complete} righe mancanti`)
  if (rifiutate > 0) avvisi.push(`${rifiutate} risposte rifiutate dal fornitore`)
  if (chiave > 0) avvisi.push(`${chiave} chiamate con la chiave rifiutata (http 401 o 403): la corsa si è fermata`)
  if (rif) {
    avvisi.push(...avvisiDataset(corsa.dataset, rif, ids))
    if (JSON.stringify(rif.banks) !== JSON.stringify(corsa.banks)) avvisi.push(`bank del riferimento (${rif.banks.join(', ')}) diversi da quelli della corsa (${corsa.banks.join(', ')})`)
    if (rif.k !== corsa.k) avvisi.push(`K del riferimento (${rif.k}) diverso da quello della corsa (${corsa.k})`)
  }
  if (versioniMod.length > 1) avvisi.push(`versioni della mod diverse fra i lanci della corsa: ${versioniMod.join(', ')}`)

  const m = misuraRecall(corsa.domande, corsa.giri, corsa.k, righe)
  const mRif = rif && misuraRecall(rif.domande, rif.giri, rif.k, rif.righe)
  return {
    sottocomando: 'recall',
    data,
    corsa: { data: corsa.data, versione_mod: corsa.versione_mod, versioni_mod: versioniMod, api_base: corsa.api_base, config: corsa.config, banks: corsa.banks, k: corsa.k, dataset: corsa.dataset, giri: corsa.giri },
    righe: { attese, complete, mancanti: attese - complete },
    token: { voyage: token.length === 0 ? null : token.reduce((a, x) => a + x, 0) },
    errori: e,
    riferimento: rif && { nome: rif.nome, banks: rif.banks, k: rif.k, dataset: rif.dataset },
    avvisi,
    note: NOTE_DATASET,
    metriche: m,
    metriche_riferimento: mRif,
    confronto: [
      ...COLONNE_RECALL.map(c => confronto(`qualita.${c}`, m.qualita[c], mRif?.qualita[c] ?? null)),
      ...(['p50', 'p95', 'n'] as const).map(c => confronto(`latenze.recall.${c}`, m.latenze.recall[c], mRif?.latenze.recall[c] ?? null)),
    ],
  }
}

const esiti = (e: Errori) => `non valide ${e.non_valide}, timeout ${e.timeout}, rifiutate ${e.rifiutate}, errori tecnici ${e.tecnici}, chiave rifiutata ${e.chiave}`

export function markdownRecall(r: RiepilogoRecall): string {
  const c = r.corsa
  const t = r.riferimento ? tabella : tabellaCorsa
  const out: string[] = ['# Benchmark recall', '']
  if (r.avvisi.length > 0) out.push(...r.avvisi.map(a => `- **Avviso:** ${a}`), '')
  out.push(
    `- Sottocomando: \`${r.sottocomando}\``,
    `- Data del rapporto (UTC): ${r.data}`,
    `- Corsa: iniziata il ${c.data} (UTC), versione della mod ${c.versione_mod}`,
    `- Server: \`${c.api_base}\`; bank: ${c.banks.map(b => `\`${b}\``).join(', ')}; K ${c.k}`,
    `- Config della corsa: ${Object.entries(c.config).map(([k, v]) => `\`${k}\` = \`${JSON.stringify(v)}\``).join(', ')}`,
    `- Dataset: ${Object.entries(c.dataset).map(([k, v]) => `\`${k}\` sha256 \`${v}\``).join(', ')}`,
    ...r.note.map(n => `- Nota sul dataset: ${n}`),
    `- Giri: ${c.giri} (completi: ${r.metriche.giri_completi.join(', ') || 'nessuno'}); righe complete ${r.righe.complete}, mancanti ${r.righe.mancanti}`,
    `- Esiti dei recall in tutti i tentativi (righe rifatte o da rifare): ${esiti(r.errori.hindsight)}`,
    `- Esiti del rerank di Voyage in tutti i tentativi: ${esiti(r.errori.voyage)}`,
    `- Token: Voyage ${r.token.voyage ?? '—'}`,
    r.riferimento
      ? `- Riferimento: ${r.riferimento.nome} (bank ${r.riferimento.banks.map(b => `\`${b}\``).join(', ')}; K ${r.riferimento.k}; giri completi: ${r.metriche_riferimento?.giri_completi.join(', ') || 'nessuno'})`
      : '- Riferimento: nessuno (per recall non c\'è un riferimento di default)',
    '',
    '## Recall (mediana dei giri completi)',
    '',
    ...t(r.confronto, 'qualita.'),
    '',
    '## Latenze del recall (righe complete, dalla prima richiesta al taglio finale)',
    '',
    ...t(r.confronto, 'latenze.recall.'),
    '',
  )
  return out.join('\n')
}
