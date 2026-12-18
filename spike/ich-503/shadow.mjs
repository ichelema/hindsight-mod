// Spike ICH-503, riusato da ICH-507: controlli dello shadow su una corsa di corsa.mjs (di solito il gruppo veri).
// Uso: bun spike/ich-503/shadow.mjs <cartella della corsa> [<proxy.jsonl>]
// Per ogni prompt: tempo dell'hook (cronometro), blocco aggiunto (deve mancare), eventi della mod, bank risolti, esito,
// query redatta. Stampa solo conteggi ed esiti, mai testi.
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const [dir, proxyLog] = process.argv.slice(2)
if (!dir) {
  console.error('uso: bun spike/ich-503/shadow.mjs <cartella> [<proxy.jsonl>]')
  process.exit(2)
}
const jsonl = f => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [])
const mappa = jsonl(`${dir}/mappa.jsonl`)
const crono = readdirSync(`${dir}/crono`).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(`${dir}/crono/${f}`, 'utf8')))
const logs = readdirSync(`${dir}/logs`).filter(f => f.endsWith('.jsonl'))
const proxy = proxyLog ? jsonl(proxyLog) : []

const righe = mappa.map(m => {
  const c = crono.find(x => x.session === m.session)
  const ev = logs.filter(f => f.includes(m.session.slice(0, 8))).flatMap(f => jsonl(`${dir}/logs/${f}`))
  const rec = ev.find(e => e.event === 'recall')
  const cfg = ev.find(e => e.event === 'config')
  const query = rec?.query ?? ev.find(e => e.event === 'recall_error')?.query ?? ''
  return {
    id: m.id,
    progetto: m.progetto,
    strato: m.strato,
    exit: m.exit,
    valida: c?.valid ?? false,
    hs_ms: c?.hs ? Math.round(c.hs.ms) : null,
    blocco: Array.isArray(c?.added_context) ? c.added_context.length : null,
    eventi: ev.map(e => e.event).filter(n => n.startsWith('recall')),
    config_shadow: JSON.stringify(cfg ?? {}).includes('"recall_mode":"shadow"'),
    banks: rec?.banks ?? null,
    esito: rec?.outcome ?? null,
    n_results: rec?.n_results ?? null,
    // Candidati inviati al filtro: classifier_candidates (ADR 0039); null se la chiamata non è partita. Nei log di prima
    // il conto n_results - routing.bypass, che con il fail-open dà n_results perché routing.bypass vale 0 (ICH-774).
    inviati:
      rec && rec.classifier_candidates !== undefined ? rec.classifier_candidates
      : rec && rec.classifier_model !== null && (rec.classifier_latency_ms !== null || rec.classifier_error) ? rec.n_results - rec.routing.bypass
      : null,
    iniettate: rec?.injected?.length ?? null,
    da_chiedere: rec?.to_ask?.length ?? null,
    filtro_errore: rec?.classifier_error ?? null,
    merge: rec?.merge ?? null,
    rerank_error: rec?.rerank_error ?? null,
    query_caratteri: [...query].length,
    query_redatte: (query.match(/\[REDACTED\]/g) ?? []).length,
  }
})

console.log('id\tstrato\texit\tvalida\ths_ms\tblocco\tbank\tesito\tn\tinviati\tinj\task\teventi\tfiltro_err\tmerge\trerank_err\tquery\tredatte')
for (const r of righe)
  console.log(
    [r.id, r.strato, r.exit, r.valida, r.hs_ms, r.blocco, (r.banks ?? []).join('+'), r.esito, r.n_results, r.inviati ?? '', r.iniettate, r.da_chiedere, r.eventi.join(','), r.filtro_errore ?? '', r.merge ?? '', r.rerank_error ?? '', r.query_caratteri, r.query_redatte].join('\t'),
  )

const conta = (xs, f) => xs.reduce((a, x) => ({ ...a, [f(x)]: (a[f(x)] ?? 0) + 1 }), {})
const hs = righe.map(r => r.hs_ms).filter(x => typeof x === 'number')
const out = {
  prompt: righe.length,
  processi_falliti: righe.filter(r => r.exit !== 0).length,
  misure_valide: righe.filter(r => r.valida).length,
  config_shadow: righe.filter(r => r.config_shadow).length,
  hook_ms_max: hs.length ? Math.max(...hs) : null,
  con_blocco: righe.filter(r => r.blocco !== 0).length,
  recall_consent: righe.filter(r => r.eventi.includes('recall_consent')).length,
  senza_evento_del_recall: righe.filter(r => r.eventi.length === 0).map(r => r.id),
  esiti: conta(righe, r => r.esito ?? (r.eventi.includes('recall_skip') ? 'skip' : r.eventi.includes('recall_error') ? 'errore' : 'nessuno')),
  eventi: conta(righe.flatMap(r => r.eventi), e => e),
  bank_per_progetto: conta(righe.filter(r => r.banks), r => `${r.progetto}:${r.banks.join('+')}`),
  merge: conta(righe.filter(r => r.merge), r => r.merge),
  filtro_errori: righe.filter(r => r.filtro_errore).length,
  // Per numero di candidati inviati: chiamate del filtro ed errori (ICH-774).
  filtro_per_inviati: righe
    .filter(r => r.inviati !== null)
    .reduce((a, r) => ({ ...a, [r.inviati]: { chiamate: (a[r.inviati]?.chiamate ?? 0) + 1, errori: (a[r.inviati]?.errori ?? 0) + (r.filtro_errore ? 1 : 0) } }), {}),
  rerank_errori: righe.filter(r => r.rerank_error).length,
  query_con_redazione: righe.filter(r => r.query_redatte > 0).map(r => r.id),
  query_max_caratteri: Math.max(0, ...righe.map(r => r.query_caratteri)),
  richieste_bloccate: proxy.filter(p => p.blocked).length,
}
console.log(JSON.stringify(out, null, 1))
