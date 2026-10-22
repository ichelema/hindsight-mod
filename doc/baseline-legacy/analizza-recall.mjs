// ICH-186: durate ed esiti del rilancio dell'hook del recall (nessun testo nell'output).
// Uso: bun analizza-recall.mjs <out-recall>
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const DIR = process.argv[2];
const rows = readFileSync(`${DIR}/esiti.jsonl`, "utf8").split("\n").filter(Boolean).map(JSON.parse);
console.log(`[avvio] esecuzioni=${rows.length}`);
const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
const stat = xs => ({ n: xs.length, p50: pct(xs, 50), p95: pct(xs, 95), max: xs.length ? Math.max(...xs) : null });

// La prima esecuzione in ogni cwd parte con la cache fredda (slug git, percorso di Python): a parte.
const firstByCwd = new Map();
for (const r of rows) if (!firstByCwd.has(r.cwd)) firstByCwd.set(r.cwd, r.n);
const cold = rows.filter(r => firstByCwd.get(r.cwd) === r.n);
const warm = rows.filter(r => firstByCwd.get(r.cwd) !== r.n);

const groups = {};
for (const [name, sel] of [
  ["gold-trinity (con recorder)", r => r.group === "gold-trinity" && r.rec],
  ["gold-trinity (senza recorder)", r => r.group === "gold-trinity" && !r.rec],
  ["reali-trinity", r => r.group === "reali-trinity"],
  ["gold-multibank", r => r.group === "gold-multibank"],
]) {
  // Solo le esecuzioni che arrivano al recall: un prompt sotto recall_min_prompt_chars (24) salta
  // senza rete. Senza recorder non c'è il dettaglio HTTP: lì ci sono solo le domande gold, tutte lunghe.
  const all = warm.filter(sel);
  const g = all.filter(r => !r.rec || r.http.some(h => h.to.startsWith("hindsight:")));
  const http = to => g.flatMap(r => (r.http || []).filter(h => h.to.startsWith(to)));
  // Multi-bank: i due recall corrono in parallelo, conta il più lento della singola esecuzione.
  const hs = g.filter(r => r.http).map(r => Math.max(...r.http.filter(h => h.to.startsWith("hindsight:")).map(h => h.ms), 0)).filter(Boolean);
  groups[name] = {
    saltati_prompt_corto: all.length - g.length,
    durata_hook_ms: stat(g.map(r => r.wall_ms)),
    python_ms: stat(g.filter(r => r.rec).map(r => r.duration_ms)),
    hindsight_recall_ms: stat(hs),
    openai_filtro_ms: stat(http("api.openai.com").map(h => h.ms)),
    voyage_rerank_ms: stat(http("api.voyageai.com").map(h => h.ms)),
    errori_http: g.flatMap(r => (r.http || []).filter(h => h.error || h.status !== 200)).length,
    esiti: g.reduce((m, r) => (m[r.esito] = (m[r.esito] || 0) + 1, m), {}),
  };
}

// Differenza appaiata con e senza recorder sulla stessa domanda gold in Trinity (ordine alternato).
// Sul percorso completo la domina la varianza delle chiamate esterne: il costo del recorder lo
// misura misura-recorder.mjs sul percorso senza rete.
const pairs = [];
for (const id of new Set(rows.filter(r => r.group === "gold-trinity").map(r => r.id))) {
  const a = rows.find(r => r.group === "gold-trinity" && r.id === id && r.rec);
  const b = rows.find(r => r.group === "gold-trinity" && r.id === id && !r.rec);
  if (a && b && !cold.includes(a) && !cold.includes(b)) pairs.push(a.wall_ms - b.wall_ms);
}
const mean = xs => Math.round(xs.reduce((s, x) => s + x, 0) / xs.length);
const out = {
  esecuzioni: rows.length,
  registrate: rows.filter(r => r.rec).length,
  fredde: cold.map(r => ({ group: r.group, id: r.id, rec: r.rec, wall_ms: r.wall_ms })),
  gruppi: groups,
  differenza_appaiata_percorso_completo_ms: { coppie: pairs.length, mediana: pct(pairs, 50), media: mean(pairs), min: Math.min(...pairs), max: Math.max(...pairs) },
  avvio_e_chiusura_ms: stat(warm.filter(r => r.rec).map(r => r.wall_ms - r.duration_ms)),
};
assert.equal(out.registrate, 96);
writeFileSync(`${DIR}/riepilogo.json`, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 1));
console.log("[fine] PASS");
