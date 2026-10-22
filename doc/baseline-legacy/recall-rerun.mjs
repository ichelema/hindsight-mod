// ICH-186: rilancio dell'hook del recall del legacy con HINDSIGHT_RECORD=1.
// Checkout vivo di Trinity (= tag legacy-baseline per hooks/hindsight, tranne 2 righe dei
// benchmark): serve il suo .git, perché il bank "auto" confronta l'identità del remote.
// Uso: bun recall-rerun.mjs prova|completo|multibank
// Isolamento: XDG_CACHE_HOME temporanea (pending, outbox, cache e registrazioni), debug log a parte,
// retain spento, una sessione nuova per caso. Si ferma su qualunque chiamata HTTP non ammessa.
// "multibank" rilancia solo le domande gold con due bank in una cache propria: in "completo" i loro
// record fotografavano i pending lasciati dai prompt reali, che non devono finire in git.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const MODE = process.argv[2];
const DIRS = { prova: ["cache-prova", "out-prova"], completo: ["cache-recall", "out-recall"], multibank: ["cache-multibank", "out-multibank"] };
if (!DIRS[MODE]) { console.error("uso: bun recall-rerun.mjs prova|completo|multibank"); process.exit(2); }
const HOME = process.env.HOME;
const TRINITY = "/mnt/data/AI/Claude/Trinity";
const HOOK = `${TRINITY}/hooks/hindsight/hindsight-recall.sh`;
const BASE = `${HOME}/.claude/tmp/ich186`;
const CACHE = `${BASE}/${DIRS[MODE][0]}`;
const OUT = `${BASE}/${DIRS[MODE][1]}`;
const GOLDEN = `${CACHE}/trinity/hs-golden/hindsight-recall`;
const DEBUG = `${OUT}/debug.log`;
const CWD_TRINITY = TRINITY;
const CWD_MULTI = "/mnt/data/AI/Claude/hindsight-mod";
const N_REAL = 60, SEED = 186, TIMEOUT_MS = 60_000;
const ALLOWED = [
  ["POST", /^http:\/\/127\.0\.0\.1:8888\/v1\/default\/banks\/[^/]+\/memories\/recall$/],
  ["POST", /^https:\/\/api\.openai\.com\/v1\/chat\/completions$/],
  ["POST", /^https:\/\/api\.voyageai\.com\/v1\/rerank$/],
];

mkdirSync(OUT, { recursive: true });
assert.ok(!existsSync(GOLDEN) || readdirSync(GOLDEN).length === 0, `${GOLDEN} non è vuota: sposta le registrazioni vecchie`);
assert.ok(!process.env.HS_CFG_RETAIN_ENABLED, "HS_CFG_RETAIN_ENABLED presente nell'ambiente");
for (const k of ["OPENAI_API_KEY", "VOYAGE_API_KEY"]) assert.ok(process.env[k], `${k} assente`);
const log = m => { console.log(m); appendFileSync(`${OUT}/rerun.log`, m + "\n"); };
log(`[avvio] ${new Date().toISOString()} modo=${MODE} cache=${CACHE}`);

// --- Casi ------------------------------------------------------------------------------
const gold = JSON.parse(readFileSync(`${CWD_MULTI}/fixtures/benchmark/gold_questions.json`, "utf8"))
  .queries.map(q => ({ id: q.id, prompt: q.query }));
assert.equal(gold.length, 18);
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const population = [...new Map(JSON.parse(readFileSync(`${BASE}/out-log/prompt-reali.json`, "utf8")).map(p => [p.query, p])).values()];
const rnd = mulberry32(SEED);
for (let i = population.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [population[i], population[j]] = [population[j], population[i]]; }
const real = population.slice(0, N_REAL).map((p, i) => ({ id: `r${String(i + 1).padStart(2, "0")}`, prompt: p.query, ts: p.ts, macchina: p.macchina }));

let plan;
if (MODE === "prova") plan = [{ ...gold[0], group: "prova", cwd: CWD_TRINITY, rec: true }];
else if (MODE === "multibank") plan = gold.map(q => ({ ...q, group: "gold-multibank", cwd: CWD_MULTI, rec: true }));
else {
  plan = [];
  gold.forEach((q, i) => {
    const a = { ...q, group: "gold-trinity", cwd: CWD_TRINITY, rec: true };
    const b = { ...q, group: "gold-trinity", cwd: CWD_TRINITY, rec: false };
    plan.push(...(i % 2 === 0 ? [a, b] : [b, a])); // ordine alternato: l'effetto "secondo giro" si compensa
  });
  for (const r of real) plan.push({ ...r, group: "reali-trinity", cwd: CWD_TRINITY, rec: true });
  for (const q of gold) plan.push({ ...q, group: "gold-multibank", cwd: CWD_MULTI, rec: true });
}
writeFileSync(`${OUT}/campione.json`, JSON.stringify({ seed: SEED, gold, real }, null, 1) + "\n"); // con testo: mai in git
log(`[casi] ${plan.length} esecuzioni (gold=${gold.length}, reali=${real.length} dal seed ${SEED})`);

// --- Esecuzione ------------------------------------------------------------------------
const kind = out => {
  if (!out.trim()) return "niente";
  const ctx = JSON.parse(out)?.hookSpecificOutput?.additionalContext || "";
  if (ctx.startsWith("## Hindsight persistent memory")) return "iniezione";
  if (ctx.startsWith("## Hindsight: consenso richiesto")) return "consenso";
  return "altro";
};
async function runOne(c, n) {
  const session = randomUUID();
  const input = JSON.stringify({ session_id: session, transcript_path: "", cwd: c.cwd, hook_event_name: "UserPromptSubmit", prompt: c.prompt });
  const env = { ...process.env, XDG_CACHE_HOME: CACHE, HS_CFG_RECALL_ENABLED: "true", HS_CFG_DEBUG_LOG_FILE: DEBUG, CLAUDE_PROJECT_DIR: c.cwd, CLAUDE_PLUGIN_ROOT: TRINITY };
  if (c.rec) env.HINDSIGHT_RECORD = "1"; else delete env.HINDSIGHT_RECORD;
  const before = new Set(existsSync(GOLDEN) ? readdirSync(GOLDEN) : []);
  const t0 = performance.now();
  const proc = Bun.spawn([HOOK], { cwd: c.cwd, env, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  proc.stdin.write(input); proc.stdin.end();
  const timer = setTimeout(() => proc.kill(), TIMEOUT_MS);
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  await proc.exited;
  const wall_ms = Math.round(performance.now() - t0);
  clearTimeout(timer);
  const pyErr = existsSync(`${CACHE}/trinity/hs-recall-stderr.log`) ? readFileSync(`${CACHE}/trinity/hs-recall-stderr.log`, "utf8") : "";
  const row = { n, id: c.id, group: c.group, cwd: c.cwd, rec: c.rec, session: session.slice(0, 8), wall_ms, exit: proc.exitCode, esito: kind(out) };
  assert.equal(proc.exitCode, 0, `${c.id}: exit ${proc.exitCode} ${err.slice(0, 300)}`);
  assert.ok(!pyErr.includes("[hs-record]"), `${c.id}: errore del recorder: ${pyErr.slice(0, 300)}`);
  assert.ok(!/Traceback/.test(pyErr), `${c.id}: traceback: ${pyErr.slice(0, 300)}`);
  if (c.rec) {
    const fresh = readdirSync(GOLDEN).filter(f => !before.has(f) && f.endsWith(".json"));
    assert.equal(fresh.length, 1, `${c.id}: registrazioni nuove = ${fresh.length}`);
    const rec = JSON.parse(readFileSync(`${GOLDEN}/${fresh[0]}`, "utf8"));
    assert.equal(rec.exit_code, 0, `${c.id}: exit_code ${rec.exit_code}`);
    assert.equal(rec.config.retain_enabled, false, `${c.id}: retain_enabled non false`);
    assert.equal(rec.config.recall_enabled, true, `${c.id}: recall_enabled non true`);
    assert.equal(rec.stdin?.session_id, session, `${c.id}: session_id diverso`);
    for (const ex of rec.http) {
      assert.ok(ALLOWED.some(([m, re]) => m === ex.method && re.test(ex.url)), `${c.id}: chiamata non ammessa ${ex.method} ${ex.url}`);
    }
    Object.assign(row, {
      file: fresh[0], duration_ms: rec.duration_ms, redacted: rec.redacted,
      http: rec.http.map(ex => ({ to: new URL(ex.url).host === "127.0.0.1:8888" ? `hindsight:${ex.url.split("/banks/")[1].split("/")[0]}` : new URL(ex.url).host, t_ms: ex.t_ms, ms: ex.elapsed_ms, status: ex.status, error: ex.error })),
    });
  }
  appendFileSync(`${OUT}/esiti.jsonl`, JSON.stringify(row) + "\n");
  log(`[${n}/${plan.length}] ${c.group} ${c.id} rec=${c.rec ? 1 : 0} ${wall_ms} ms esito=${row.esito}${row.http ? " http=" + row.http.map(h => `${h.to}:${h.ms}`).join(",") : ""}`);
  return row;
}

const rows = [];
try {
  for (let i = 0; i < plan.length; i++) rows.push(await runOne(plan[i], i + 1));
} catch (e) {
  log(`[errore] ${e.message}`);
  log("[fine] FAIL");
  process.exit(1);
}

// --- Controllo del debug log del rilancio ------------------------------------------------
const dbg = readFileSync(DEBUG, "utf8").split("\n").filter(Boolean).map(JSON.parse);
const okEvent = r => ["recall", "recall_skip", "recall_pending", "recall_truncate", "recall_error"].includes(r.event) || (r.event === "retain_skip" && r.reason === "disabled");
const bad = dbg.filter(r => !okEvent(r));
log(`[debug] ${dbg.length} eventi: ${JSON.stringify(dbg.reduce((m, r) => (m[r.event] = (m[r.event] || 0) + 1, m), {}))}`);
if (bad.length) { log(`[errore] eventi inattesi: ${JSON.stringify(bad.map(r => r.event))}`); log("[fine] FAIL"); process.exit(1); }
log(`[fine] PASS esiti=${OUT}/esiti.jsonl registrazioni=${GOLDEN}`);
