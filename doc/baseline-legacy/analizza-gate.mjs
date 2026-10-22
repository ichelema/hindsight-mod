// ICH-186: aggregati dei giri del benchmark del gate su jev2 (nessun testo nell'output).
// Uso: bun analizza-gate.mjs <out-gate> <retain_labels.jsonl>
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const [DIR, LABELS] = process.argv.slice(2);
const jsonl = p => readFileSync(p, "utf8").split("\n").filter(Boolean).map(JSON.parse);
const labels = new Map(jsonl(LABELS).map(l => [l.id, l]));
const files = readdirSync(DIR).filter(f => /^risultati-\d+\.jsonl$/.test(f)).sort();
const runs = files.map(f => jsonl(`${DIR}/${f}`));
console.log(`[avvio] giri=${runs.length} etichette=${labels.size}`);
for (const run of runs) {
  assert.equal(run.length, labels.size);
  for (const r of run) assert.equal(r.expected, labels.get(r.id).expected_action, r.id);
}

const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
const median = xs => pct(xs, 50);
const r1 = x => Math.round(x * 10) / 10;
function metrics(rows) {
  const pr = rows.filter(r => r.predicted === "retain");
  const tp = pr.filter(r => r.expected === "retain");
  const er = rows.filter(r => r.expected === "retain");
  const conf = {};
  for (const r of rows) conf[`${r.expected}->${r.predicted}`] = (conf[`${r.expected}->${r.predicted}`] || 0) + 1;
  return {
    precisione: r1((100 * tp.length) / pr.length), tp: tp.length, retain_previsti: pr.length,
    copertura: r1((100 * tp.length) / er.length), retain_attesi: er.length,
    falsi_retain: pr.length - tp.length,
    uncertain: rows.filter(r => r.predicted === "uncertain").length,
    jev_respinti: rows.filter(r => r.reason === "jev_rejected").length,
    errori: rows.filter(r => r.error).length,
    matrice: conf,
  };
}
const perRun = runs.map(rows => {
  const lat = rows.filter(r => r.latency_ms).map(r => r.latency_ms);
  return { ...metrics(rows), latenza_ms_p50: Math.round(pct(lat, 50)), latenza_ms_p95: Math.round(pct(lat, 95)) };
});

// Stabilità tra giri: stessa decisione in tutti i giri, e voto a maggioranza.
const ids = [...labels.keys()];
const byId = id => runs.map(run => run.find(r => r.id === id).predicted);
const same = ids.filter(id => new Set(byId(id)).size === 1).length;
const majority = ids.map(id => {
  const votes = byId(id), c = {};
  for (const v of votes) c[v] = (c[v] || 0) + 1;
  const [best, n] = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  return { id, expected: labels.get(id).expected_action, predicted: n * 2 > votes.length ? best : "senza_maggioranza" };
});
const retainSometimes = ids.filter(id => byId(id).includes("retain") && !byId(id).every(v => v === "retain")).length;

const out = {
  giri: runs.length,
  per_giro: perRun,
  mediana: Object.fromEntries(["precisione", "copertura", "falsi_retain", "uncertain", "jev_respinti", "latenza_ms_p50", "latenza_ms_p95"].map(k => [k, median(perRun.map(m => m[k]))])),
  stabilita: { finestre: ids.length, stessa_decisione_in_tutti_i_giri: same, retain_solo_in_alcuni_giri: retainSometimes },
  maggioranza: metrics(majority.filter(m => m.predicted !== "senza_maggioranza")),
  senza_maggioranza: majority.filter(m => m.predicted === "senza_maggioranza").length,
};
writeFileSync(`${DIR}/riepilogo.json`, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 1));
console.log("[fine] PASS");
