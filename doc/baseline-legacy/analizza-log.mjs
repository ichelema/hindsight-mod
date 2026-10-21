// ICH-186: numeri dell'uso reale dal log di debug di Trinity (JSONL).
// Uso: bun analizza-log.mjs <log> <cartella-output>
// Scrive <out>/riepilogo.json (numeri aggregati, nessun prompt) e <out>/controllo-test.txt
// (eventi tolti per vicinanza e eventi reali vicini ai test, CON testo: resta fuori da git).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const [LOG, OUT] = process.argv.slice(2);
if (!LOG || !OUT) { console.error("uso: bun analizza-log.mjs <log> <out>"); process.exit(2); }
mkdirSync(OUT, { recursive: true });
console.log(`[avvio] log=${LOG}`);

// Periodo della issue, giorni UTC inclusi: 2026-08-10 .. 2026-10-15.
const FROM = Date.parse("2026-08-10T00:00:00Z");
const TO = Date.parse("2026-10-16T00:00:00Z");
// Nascita del file sulla VPS (stat %w): la cartella Trinity è stata copiata dal PC a quell'ora.
const COPY = Date.parse("2026-09-28T23:46:47Z");
const CHAIN_MS = 3000;

const lines = readFileSync(LOG, "utf8").split("\n").filter(Boolean);
const rows = lines.map((l, i) => { const r = JSON.parse(l); return { ...r, _i: i, _t: Date.parse(r.ts) }; });
assert.ok(rows.every(r => Number.isFinite(r._t)), "ts non valido");
rows.sort((a, b) => a._t - b._t || a._i - b._i);
console.log(`[parse] righe=${rows.length} da ${rows[0].ts} a ${rows.at(-1).ts}`);

// --- 1. Eventi dei test unitari e delle sonde di tools/hindsight-check.sh --------------
// Test: query fissa, bank 127.0.0.1:<porta> o "t", sessioni finte, anteprime "e2e".
// Sonde del check: prompt "diagnostica setup hindsight check…", sessione "check-test".
const TEST_QUERY = /^(dimmi qualcosa di rilevante sul progetto|diagnostica setup hindsight check)/;
const TEST_PREVIEW = /\be2e\b|^Vale la pena salvare la decisione sul gate\?$/;
const marker = r =>
  ((r.event === "recall" || r.event === "recall_error") &&
    ((r.banks || []).some(b => /^127\.0\.0\.1:\d+$/.test(b)) || TEST_QUERY.test(r.query || ""))) ||
  (r.event === "retain" && (r.bank === "t" || /^diagnostica check end-to-end/.test(r.prompt || ""))) ||
  (typeof r.session === "string" && !/^[0-9a-f]{8}$/.test(r.session)) ||
  ((r.event === "retain_gate" || r.event === "retain_pending") && TEST_PREVIEW.test(r.preview || ""));

for (const r of rows) r._test = marker(r) ? "marcatore" : null;
const nMarker = rows.filter(r => r._test).length;
// Propagazione a catena: un evento a meno di CHAIN_MS da un evento di test è di test,
// se non porta una firma reale (recall su un bank vero, sessione esadecimale).
const realSignature = r =>
  (r.event === "recall" && (r.banks || []).length && !r._test) ||
  (typeof r.session === "string" && /^[0-9a-f]{8}$/.test(r.session));
let changed = true;
while (changed) {
  changed = false;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]._test) continue;
    if (realSignature(rows[i])) continue;
    const near = [rows[i - 1], rows[i + 1]].some(n => n && n._test && Math.abs(n._t - rows[i]._t) <= CHAIN_MS);
    if (near) { rows[i]._test = "vicinanza"; changed = true; }
  }
}
const nNear = rows.filter(r => r._test === "vicinanza").length;
console.log(`[test] marcatori=${nMarker} per vicinanza=${nNear}`);

// File di controllo (con testo): eventi tolti per vicinanza, ed eventi reali a meno di 60 s da un test.
const show = r => `${r.ts.slice(0, 23)} [${r._test || "reale"}] ${r.event}` +
  `${r.reason ? " reason=" + r.reason : ""}${r.action ? " action=" + r.action : ""}` +
  `${r.session ? " s=" + r.session : ""}${r.banks ? " banks=" + r.banks : ""}${r.bank ? " bank=" + r.bank : ""}` +
  ` | ${String(r.query ?? r.preview ?? r.prompt ?? r.error ?? "").replace(/\s+/g, " ").slice(0, 80)}`;
const testTimes = rows.filter(r => r._test).map(r => r._t);
const nearTest = r => testTimes.some(t => Math.abs(t - r._t) <= 60e3);
writeFileSync(`${OUT}/controllo-test.txt`, [
  "# Eventi tolti per vicinanza (catena entro 2 s da un evento di test)",
  ...rows.filter(r => r._test === "vicinanza").map(show),
  "", "# Eventi reali a meno di 60 s da un evento di test",
  ...rows.filter(r => !r._test && nearTest(r)).map(show),
].join("\n") + "\n");

// --- 2. Periodo e macchina -------------------------------------------------------------
const inPeriod = rows.filter(r => r._t >= FROM && r._t < TO);
const real = inPeriod.filter(r => !r._test);
const machine = r => (r._t < COPY ? "pc" : "vps");
console.log(`[periodo] nel periodo=${inPeriod.length} reali=${real.length} test=${inPeriod.length - real.length}`);

// --- 3. Aggregati ----------------------------------------------------------------------
const pct = (xs, p) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; // nearest-rank
};
const count = (xs, key) => xs.reduce((m, x) => { const k = key(x); m[k] = (m[k] || 0) + 1; return m; }, {});
const errClass = e => {
  const s = String(e ?? "");
  if (/timed out|deadline/i.test(s)) return "timeout";
  if (/Connection refused|WinError 10061|Impossibile stabilire/i.test(s)) return "connessione rifiutata";
  const h = s.match(/HTTP Error (\d+)/); if (h) return `HTTP ${h[1]}`;
  return "altro";
};

function aggregate(ev) {
  const by = name => ev.filter(r => r.event === name);
  const recall = by("recall");
  const routed = recall.filter(r => r.routing);
  const gate = by("retain_gate");
  const gateLat = gate.filter(r => !r.error && Number.isFinite(r.latency_ms)).map(r => r.latency_ms);
  const jev = gate.filter(r => Number.isFinite(r.jev_score));
  const consent = by("retain_pending").filter(r => !r.doc_id); // esiti del consenso (handle_retain_consent)
  const asked = by("retain_pending").filter(r => r.doc_id);    // domanda posta (pending creato dal worker)
  const sum = k => routed.reduce((a, r) => a + (r.routing[k] || 0), 0);
  return {
    eventi: ev.length,
    giorni_attivi: new Set(ev.map(r => r.ts.slice(0, 10))).size,
    recall: {
      eseguiti: recall.length,
      formato_vecchio_senza_filtro: recall.length - routed.length,
      con_filtro: routed.length,
      con_iniezione: routed.filter(r => (r.injected || []).length).length,
      senza_risultati: recall.filter(r => !r.n_results).length,
      risultati_p50: pct(recall.map(r => r.n_results ?? 0), 50),
      routing: { bypass: sum("bypass"), high: sum("high"), medium: sum("medium"), low: sum("low"), fail_open: sum("fail_open") },
      filtro_ms_p50: pct(routed.filter(r => r.classifier_latency_ms > 0).map(r => r.classifier_latency_ms), 50),
      filtro_ms_p95: pct(routed.filter(r => r.classifier_latency_ms > 0).map(r => r.classifier_latency_ms), 95),
      filtro_errori: routed.filter(r => r.classifier_error).length,
      bank: count(recall, r => (r.banks || []).join("+")),
      saltati: count(by("recall_skip"), r => r.reason),
      troncati: by("recall_truncate").length,
      errori: count(by("recall_error"), r => r.reason || errClass(r.error)),
      pending_medium: count(by("recall_pending"), r => r.action + (r.reason ? ":" + r.reason : "")),
    },
    gate: {
      valutazioni: gate.length,
      per_modo: count(gate, r => r.mode || "senza_modo"),
      azioni: count(gate, r => r.action),
      motivi: count(gate, r => `${r.action}:${r.reason}`),
      errori: gate.filter(r => r.error).length,
      latenza_ms_p50: pct(gateLat, 50),
      latenza_ms_p95: pct(gateLat, 95),
      jev_valutati: jev.length,
      jev_respinti: gate.filter(r => r.reason === "jev_rejected").length,
      jev_latenza_ms_p50: pct(jev.filter(r => Number.isFinite(r.jev_latency_ms)).map(r => r.jev_latency_ms), 50),
    },
    retain: {
      post_inviate: by("retain").length,
      bank: count(by("retain"), r => r.bank),
      esiti_http: count(by("retain_result"), r => String(r.status)),
      errori_post: by("retain_error").filter(r => r.doc_id).length,
      skip: count(by("retain_skip"), r => r.reason),
      differiti: count(by("retain_deferred"), r => r.action),
      errori_worker: count(by("retain_error").filter(r => !r.doc_id), r => r.where || "senza_where"),
      context_infer_error: by("context_infer_error").length,
    },
    consenso: {
      domande_retain: asked.length,
      esiti_retain: count(consent, r => r.action + (r.reason ? ":" + r.reason : "") + (r.status ? ":" + r.status : "")),
      domande_recall_medium: by("recall_pending").filter(r => r.action === "saved").length,
      esiti_recall_medium: count(by("recall_pending").filter(r => r.action !== "saved"), r => r.action + (r.reason ? ":" + r.reason : "")),
    },
  };
}

const summary = {
  generato: new Date().toISOString(),
  log: LOG,
  righe_log: rows.length,
  periodo_utc: ["2026-08-10", "2026-10-15"],
  copia_pc_vps_utc: new Date(COPY).toISOString(),
  test_esclusi: { marcatori: nMarker, per_vicinanza: nNear, nel_periodo: inPeriod.length - real.length },
  fuori_periodo_reali: rows.filter(r => !r._test && (r._t < FROM || r._t >= TO)).length,
  totale: aggregate(real),
  pc: aggregate(real.filter(r => machine(r) === "pc")),
  vps: aggregate(real.filter(r => machine(r) === "vps")),
};
// Controlli di coerenza.
assert.equal(summary.pc.eventi + summary.vps.eventi, summary.totale.eventi);
assert.ok(!real.some(r => r.event === "recall" && (r.banks || []).some(b => /^127\./.test(b))), "bank di test rimasti");
assert.ok(!real.some(r => r.event === "retain" && r.bank === "t"), "bank t rimasto");
writeFileSync(`${OUT}/riepilogo.json`, JSON.stringify(summary, null, 2) + "\n");
// Popolazione del campione di prompt reali (CON testo: resta in ~/.claude/tmp, mai in git).
const prompts = real.filter(r => r.event === "recall" && (r.banks || []).join("+") === "trinity-project")
  .map(r => ({ ts: r.ts, macchina: machine(r), query: r.query }));
writeFileSync(`${OUT}/prompt-reali.json`, JSON.stringify(prompts) + "\n");
console.log(`[prompt] recall reali su trinity-project: ${prompts.length}, distinti: ${new Set(prompts.map(p => p.query)).size}`);
console.log(`[fine] PASS riepilogo=${OUT}/riepilogo.json controllo=${OUT}/controllo-test.txt`);
