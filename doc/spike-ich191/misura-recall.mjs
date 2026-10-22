#!/usr/bin/env bun
// ICH-191, domanda 4: durata del recall vero di Hindsight dentro prompt.submit dello spike, sulla VPS.
// Le query sono quelle della baseline (ICH-186): le registrazioni `reali-trinity` di fixtures/hs-golden
// con un solo recall sul bank trinity-project. Per ogni query fa anche un fetch diretto da Bun, con la
// stessa query e lo stesso corpo; l'ordine si alterna, perché la seconda richiesta con la stessa query
// può trovare cache calde nel server. Lo spike scarta il prompt: il modello non lavora.
// Uso: bun doc/spike-ich191/misura-recall.mjs <cartella di output> [quante query]
// L'output contiene solo etichette e numeri, mai le query.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const [out, limit] = process.argv.slice(2)
if (!out) {
  console.error('[errore] uso: bun doc/spike-ich191/misura-recall.mjs <cartella di output> [quante query]')
  process.exit(1)
}
const SPIKE = fileURLToPath(new URL('../../spike/ich-191', import.meta.url))
const GOLDEN = fileURLToPath(new URL('../../fixtures/hs-golden/', import.meta.url))
const STORE = `${process.env.HOME}/.claude/plugins/store/ich191-spike_inline-661f397b99e8.json`
const RUN_DIR = `${process.env.HOME}/.claude/tmp/ich191-run`
const RECALL_URL = 'http://127.0.0.1:8888/v1/default/banks/trinity-project/memories/recall'

const rows = readFileSync(`${GOLDEN}esiti.jsonl`, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map(l => JSON.parse(l))
  .filter(r => r.group === 'reali-trinity')
  .flatMap(r => {
    const calls = JSON.parse(readFileSync(`${GOLDEN}hindsight-recall/${r.file}`, 'utf8')).http.filter(h => /memories\/recall/.test(h.url))
    if (calls.length !== 1 || !calls[0].url.includes('/banks/trinity-project/')) return []
    const { query, query_timestamp, ...body } = calls[0].request_body
    return [{ ms: calls[0].elapsed_ms, query, body }]
  })
  .slice(0, Number(limit) || undefined)
mkdirSync(out, { recursive: true })
mkdirSync(RUN_DIR, { recursive: true })
console.log(`[avvio] ${new Date().toISOString()} query=${rows.length} spike=${SPIKE}`)

const count = text => {
  try {
    return JSON.parse(text).results?.length ?? null
  } catch {
    return null
  }
}

async function control(row) {
  const body = JSON.stringify({ ...row.body, query: row.query, query_timestamp: new Date().toISOString() })
  const t0 = performance.now()
  const res = await fetch(RECALL_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
  const text = await res.text()
  return { kind: 'fetch', status: res.status, ms: Math.round(performance.now() - t0), results: count(text) }
}

function spike(tag, row) {
  const t0 = performance.now()
  const r = spawnSync('claude', ['-p', `SPIKE-RECALL ${tag} ${row.query}`, '--plugin-dir', SPIKE, '--model', 'haiku'], {
    cwd: RUN_DIR,
    encoding: 'utf8',
    timeout: 120_000,
  })
  const wallMs = Math.round(performance.now() - t0)
  const rec = JSON.parse(readFileSync(STORE, 'utf8'))[`recall-${tag}`]
  if (!rec) throw new Error(`recall-${tag} assente nello store (exit ${r.status}, stderr ${String(r.stderr).slice(0, 200)})`)
  return { kind: rec.kind, status: rec.status ?? null, ms: rec.ms, results: rec.results ?? null, before: rec.before, after: rec.after, exit: r.status, wallMs, dropped: /Prompt dropped by a hook/.test(r.stdout + r.stderr) }
}

const results = []
let fail = 0
for (const [i, row] of rows.entries()) {
  const tag = `ich191-${String(i + 1).padStart(2, '0')}`
  for (const who of i % 2 === 0 ? ['controllo', 'spike'] : ['spike', 'controllo']) {
    try {
      const r = who === 'controllo' ? await control(row) : spike(tag, row)
      results.push({ tag, who, first: who === (i % 2 === 0 ? 'controllo' : 'spike'), baselineMs: row.ms, ...r })
    } catch (err) {
      fail++
      console.log(`[errore] ${tag} ${who}: ${String(err).slice(0, 300)}`)
    }
  }
  if ((i + 1) % 10 === 0) console.log(`[avanzamento] ${i + 1}/${rows.length}`)
}
writeFileSync(`${out}/risultati.jsonl`, results.map(r => JSON.stringify(r)).join('\n') + '\n')

// Percentile nearest-rank, come negli script della baseline.
const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.max(0, Math.ceil((p / 100) * s.length) - 1)]
}
const stats = xs => ({ n: xs.length, p50: pct(xs, 50), p95: pct(xs, 95), min: Math.min(...xs), max: Math.max(...xs) })
const ok = results.filter(r => r.kind === 'fetch' && r.status === 200)
const by = who => ok.filter(r => r.who === who).map(r => r.ms)
const pairs = rows.map((_, i) => `ich191-${String(i + 1).padStart(2, '0')}`).map(tag => {
  const c = ok.find(r => r.tag === tag && r.who === 'controllo')
  const s = ok.find(r => r.tag === tag && r.who === 'spike')
  return c && s ? s.ms - c.ms : undefined
}).filter(d => d !== undefined)
const summary = {
  query: rows.length,
  esiti: Object.fromEntries(['controllo', 'spike'].map(w => [w, results.filter(r => r.who === w).reduce((a, r) => ((a[`${r.kind} ${r.status ?? ''}`.trim()] = (a[`${r.kind} ${r.status ?? ''}`.trim()] ?? 0) + 1), a), {})])),
  baseline_hindsight_ms: stats(rows.map(r => r.ms)),
  controllo_ms: stats(by('controllo')),
  spike_ms: stats(by('spike')),
  spike_primo_ms: stats(ok.filter(r => r.who === 'spike' && r.first).map(r => r.ms)),
  spike_secondo_ms: stats(ok.filter(r => r.who === 'spike' && !r.first).map(r => r.ms)),
  differenza_spike_meno_controllo_ms: stats(pairs),
  sessione_spike_ms: stats(results.filter(r => r.who === 'spike').map(r => r.wallMs)),
  budget_dopo_il_recall: stats(results.filter(r => r.who === 'spike').map(r => r.after)),
  scartati: results.filter(r => r.who === 'spike' && r.dropped).length,
  stessi_risultati: rows.map((_, i) => `ich191-${String(i + 1).padStart(2, '0')}`).filter(tag => {
    const [c, s] = ['controllo', 'spike'].map(w => ok.find(r => r.tag === tag && r.who === w))
    return c && s && c.results === s.results
  }).length,
}
writeFileSync(`${out}/riepilogo.json`, JSON.stringify(summary, null, 2) + '\n')
console.log(JSON.stringify(summary, null, 2))
console.log(fail === 0 ? '[fine] PASS' : `[fine] FAIL: ${fail} errori`)
process.exit(fail === 0 ? 0 : 1)
