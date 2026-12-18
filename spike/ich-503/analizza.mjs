// Spike ICH-503, riusato da ICH-507: unisce mappa delle corse, misure del cronometro, log della mod e registro del
// proxy; stampa una riga per prompt e p50/p95 (nearest-rank) accanto alla baseline ricalcolata da esiti.jsonl.
// Uso: bun spike/ich-503/analizza.mjs <cartella della corsa> [<registro del proxy>]
// Le righe di uscita non contengono testi di prompt né di memorie.
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const [dir, proxyLog] = process.argv.slice(2)
if (!dir) {
  console.error('uso: bun spike/ich-503/analizza.mjs <cartella> [<proxy.jsonl>]')
  process.exit(2)
}
const root = new URL('../../', import.meta.url).pathname
const jsonl = f => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [])
const pct = (xs, q) => {
  const s = xs.filter(x => typeof x === 'number').sort((a, b) => a - b)
  return s.length === 0 ? null : s[Math.ceil(q * s.length) - 1]
}
const stats = xs => ({ n: xs.filter(x => typeof x === 'number').length, p50: pct(xs, 0.5), p95: pct(xs, 0.95) })

const mappa = jsonl(`${dir}/mappa.jsonl`)
const crono = readdirSync(`${dir}/crono`).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(`${dir}/crono/${f}`, 'utf8')))
const logs = readdirSync(`${dir}/logs`).filter(f => f.endsWith('.jsonl'))
const proxy = proxyLog ? jsonl(proxyLog) : []

const righe = mappa.map(m => {
  const c = crono.find(x => x.session === m.session)
  const ev = logs.filter(f => f.includes(m.session.slice(0, 8))).flatMap(f => jsonl(`${dir}/logs/${f}`))
  const rec = ev.find(e => e.event === 'recall')
  const skip = ev.find(e => e.event === 'recall_skip')
  const errore = ev.find(e => e.event === 'recall_error')
  const finestra = c ? proxy.filter(p => Date.parse(p.ts) >= c.t0 && Date.parse(p.ts) <= (rec ? Date.parse(rec.ts) : c.t1)) : []
  return {
    id: m.id,
    riscaldamento: m.riscaldamento,
    exit: m.exit,
    valida: c?.valid ?? false,
    comando: c?.command ?? null,
    hs_ms: c?.hs?.ms ?? null,
    attesa_ms: c?.wait_ms ?? null,
    esito: rec?.outcome ?? (skip ? 'skip' : errore ? `errore:${errore.error}` : null),
    n_results: rec?.n_results ?? null,
    // Candidati inviati al filtro: classifier_candidates (ADR 0039); null se la chiamata non è partita. Nei log di prima
    // il conto n_results - routing.bypass, che con il fail-open dà n_results perché routing.bypass vale 0 (ICH-774).
    inviati:
      rec && rec.classifier_candidates !== undefined ? rec.classifier_candidates
      : rec && rec.classifier_model !== null && (rec.classifier_latency_ms !== null || rec.classifier_error) ? rec.n_results - rec.routing.bypass
      : null,
    filtro_ms: rec?.classifier_latency_ms ?? null,
    filtro_errore: rec?.classifier_error ?? null,
    merge: rec?.merge ?? null,
    rerank_error: rec?.rerank_error ?? null,
    hindsight_ms: finestra.filter(p => typeof p.ms === 'number' && p.status === 200).map(p => p.ms),
    bloccate: finestra.filter(p => p.blocked).length,
  }
})

console.log('id\triscald\texit\tvalida\ths_ms\tattesa_ms\tesito\tn\tinviati\tfiltro_ms\tfiltro_err\tmerge\trerank_error\thindsight_ms\tbloccate\tcomando')
for (const r of righe)
  console.log([r.id, r.riscaldamento ? 's' : '', r.exit, r.valida, r.hs_ms, r.attesa_ms, r.esito, r.n_results, r.inviati ?? '', r.filtro_ms, r.filtro_errore ?? '', r.merge, r.rerank_error, r.hindsight_ms.join('+'), r.bloccate, r.comando ?? ''].join('\t'))

const contano = righe.filter(r => !r.riscaldamento && r.valida && r.esito !== 'skip' && r.esito !== null)
const scartate = righe.filter(r => !r.riscaldamento && !contano.includes(r)).map(r => `${r.id}(${r.esito ?? 'nessun evento'}${r.valida ? '' : ',non valida'})`)
const gruppo = mappa[0]?.banks === 'trinity-project' ? 'reali-trinity' : 'gold-multibank'
const base = jsonl(`${root}fixtures/hs-golden/esiti.jsonl`).filter(r => r.group === gruppo && r.http?.some(h => String(h.to).startsWith('hindsight')))
const out = {
  gruppo,
  mod: {
    hook_ms: stats(contano.map(r => r.hs_ms)),
    attesa_ms: stats(contano.map(r => r.attesa_ms)),
    hindsight_ms: stats(contano.flatMap(r => r.hindsight_ms)),
    filtro_ms: stats(contano.map(r => r.filtro_ms)),
    esiti: contano.reduce((a, r) => ({ ...a, [r.esito]: (a[r.esito] ?? 0) + 1 }), {}),
  },
  scartate,
  baseline: {
    hook_ms: stats(base.map(r => r.wall_ms)),
    ids: base.length,
    hindsight_ms: stats(base.flatMap(r => r.http.filter(h => String(h.to).startsWith('hindsight')).map(h => h.ms))),
  },
}
console.log(JSON.stringify(out, null, 1))
