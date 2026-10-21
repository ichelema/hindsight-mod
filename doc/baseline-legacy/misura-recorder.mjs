// ICH-186: costo del recorder sul percorso senza rete dell'hook del recall (prompt sotto i 24
// caratteri: il recall salta, nessuna chiamata HTTP). Coppie con e senza HINDSIGHT_RECORD=1, ordine alternato.
// Uso: bun misura-recorder.mjs [coppie]
import { mkdirSync, appendFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const PAIRS = Number(process.argv[2] || 30);
const TRINITY = "/mnt/data/AI/Claude/Trinity";
const HOOK = `${TRINITY}/hooks/hindsight/hindsight-recall.sh`;
const BASE = `${process.env.HOME}/.claude/tmp/ich186`;
const CACHE = `${BASE}/cache-misura`;
const OUT = `${BASE}/out-misura`;
mkdirSync(OUT, { recursive: true });
assert.ok(!process.env.HS_CFG_RETAIN_ENABLED);

async function run(rec) {
  const input = JSON.stringify({ session_id: randomUUID(), transcript_path: "", cwd: TRINITY, hook_event_name: "UserPromptSubmit", prompt: "ciao" });
  const env = { ...process.env, XDG_CACHE_HOME: CACHE, HS_CFG_RECALL_ENABLED: "true", HS_CFG_DEBUG_LOG_FILE: `${OUT}/debug.log`, CLAUDE_PROJECT_DIR: TRINITY, CLAUDE_PLUGIN_ROOT: TRINITY };
  if (rec) env.HINDSIGHT_RECORD = "1"; else delete env.HINDSIGHT_RECORD;
  const t0 = performance.now();
  const proc = Bun.spawn([HOOK], { cwd: TRINITY, env, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  proc.stdin.write(input); proc.stdin.end();
  const out = await new Response(proc.stdout).text();
  await proc.exited;
  assert.equal(proc.exitCode, 0);
  assert.equal(out.trim(), "", "il percorso senza rete non deve stampare nulla");
  return performance.now() - t0;
}

await run(true); await run(false); // riscaldamento della cache isolata, fuori dalle misure
const withRec = [], without = [], diff = [];
for (let i = 0; i < PAIRS; i++) {
  const [a, b] = i % 2 === 0 ? [await run(true), await run(false)] : [await run(false), await run(true)].reverse();
  withRec.push(a); without.push(b); diff.push(a - b);
}
const med = xs => [...xs].sort((x, y) => x - y)[Math.ceil(xs.length / 2) - 1]; // nearest-rank, come analizza-*.mjs
const res = { coppie: PAIRS, con_recorder_ms_mediana: Math.round(med(withRec)), senza_recorder_ms_mediana: Math.round(med(without)), differenza_ms_mediana: Math.round(med(diff)) };
appendFileSync(`${OUT}/misura.json`, JSON.stringify(res) + "\n");
console.log(JSON.stringify(res));
console.log("[fine] PASS");
