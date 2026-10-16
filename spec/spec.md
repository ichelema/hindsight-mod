# Spec — Retain gate on Claude Haiku 5.5 through a Claude Code mod (LLM bridge)

Status: **canceled on 2026-10-16** together with ICH-171 (option B in `PLAYBOOK.md` §1: same logic as the Python, new mechanisms inside the mod, no file bridge). Kept as history and for the exact text of the gate addendum (§5.2), an input for the gate-model ADR (ICH-192). · Follows: ICH-170 (exploration, done) · Related: ICH-165

## 1. Goal

Replace `gpt-5.6-luna` (OpenAI API, `OPENAI_API_KEY`) with **Claude Haiku 5.5** for the
Hindsight **retain gate**, calling the model **from inside the running Claude Code process**
through a mod. No Anthropic API key, no `claude -p`, no new process: the call goes through the
session's own OAuth client (`$.model.complete`).

This is **phase 1** of a larger plan: move all Hindsight memory management out of external
hooks/Python into a single Claude Code mod (`trinity-memory`). Phase 1 creates that mod with one
job — an LLM bridge — and moves the retain gate onto it. See §11 for the roadmap.

## 2. Evidence (ICH-170 benchmark, 2026-10-08/09)

Dataset: `hooks/hindsight/benchmark/artifacts/jev/` — 120 labelled windows (117 comparable:
40 to retain, 77 to skip), no dedup candidates (`bank_urls=[]`), Jev disabled (gate alone).
Haiku was called through a test mod with `$.model.complete`; responses were validated by the
production `evaluate_retain`.

| Variant | Right saves | Wrong saves | Precision | Coverage | `uncertain` | p50 latency |
|---|---|---|---|---|---|---|
| Luna (production prompt) | 28 | 23 | 54.9% | 70.0% | 4 | 4.4 s |
| Haiku, default effort | 26 | 16 | 61.9% | 65.0% | 21 | 4.3 s |
| Haiku `low` | 26 | 14 | 65.0% | 65.0% | 17 | 2.9 s |
| Haiku `medium` | 26 | 13 | 66.7% | 65.0% | 19 | 4.7 s |
| Haiku `high` | 25 | 17 | 59.5% | 62.5% | 26 | 5.7 s |
| **Haiku `low` + rule 3 addendum (chosen)** | **26** | **10** | **72.2%** | 65.0% | **9** | **2.7 s** |
| Haiku `low`, same prompt translated to Italian | 9 | 2 | 81.8% | 22.5% | 1 | 1.2 s |
| Haiku `low`, rewritten prompt v2 (EN, with fixes) | 37 | 29 | 56.1% | 92.5% | 4 | 4.5 s |
| Haiku `low`, hybrid v2 + strict rules | 25 | 14 | 64.1% | 62.5% | 1 | 4.0 s |

Facts established:

- 1200 Haiku calls (10 runs × 120): 1 call aborted, 0 unparseable JSON, 1 structurally invalid
  reply (`retain` with empty `preview`, rejected by the existing validation). Key order respected
  240/240 on the two runs checked, without a strict schema (the schema is passed as text).
- Haiku's extra `uncertain` answers came from unfinished work (bugs with unknown cause, plans
  awaiting approval) read as "unconfirmed knowledge". The rule 3 addendum below fixes it: 7 → 0
  `uncertain` on those windows, and useless questions (on windows labelled `sure`) 11 → 2.
- The prompt must stay in **English** (the Italian translation collapsed coverage to 22.5%).
- Priority stated by the owner: a wrong memory costs more than a missed one → the chosen
  variant is the most precise one.
- Caveat: the addendum was written looking at this same dataset (risk of overfitting). Real
  traffic after the merge is the true check (§9).

## 3. Architecture (phase 1)

```
Claude Code process (OAuth)
└─ mod trinity-memory
   ├─ classic.SessionStart: $.env.set("HS_LLM_BRIDGE_DIR", <dir>)  → inherited by every hook
   ├─ heartbeat: rewrite <dir>/alive every 2 s
   └─ poller ($.clock.every 250 ms): <dir>/*.req.json → $.model.complete → <dir>/<id>.resp.json

hindsight-recall.sh (UserPromptSubmit) → retain_at_prompt → detached `worker --queued`
  └─ evaluate_retain → hindsight_llm_bridge.bridge_json (writes req, waits resp)  ← replaces api_json
```

Why a file bridge: the Python pipeline (queue, window building, dedup, Jev, pending, outbox,
invalidation) stays untouched in phase 1; only the LLM call changes. The detached `--queued`
process already exists and already copies the hook environment (`env=os.environ.copy()` in
`_spawn_queued`), so it inherits `HS_LLM_BRIDGE_DIR`. No new process is created.

### 3.1 Bridge protocol

Directory: `HS_LLM_BRIDGE_DIR` = `<cache>/llm-bridge/<instance>`, chosen by the mod.
`<cache>` = `$XDG_CACHE_HOME/trinity` or `<USERPROFILE|HOME>/.cache/trinity`; `<instance>` is a
random id per Claude Code process, so concurrent sessions never answer each other's requests.
The value is an absolute **Windows-form** path on Windows (Python native reads it verbatim).

Request — written by Python atomically (`<id>.req.json.tmp` + `os.replace`):

```json
{"v": 1, "id": "<uuid4 hex>", "model": "claude-haiku-5-5", "effort": "low",
 "system": "<prompt + output-format appendix>", "user": "<gate_input(...)>",
 "max_tokens": 4096, "timeout_ms": 20000, "created": 1791500000.123}
```

Response — written by the mod (`$.fs.write`, not atomic):

```json
{"v": 1, "id": "...", "ok": true, "text": "<model reply>", "usage": {...}, "latency_ms": 2731}
{"v": 1, "id": "...", "ok": false, "reason": "api-error|empty-reply|aborted|bad-request",
 "status": 529, "error": "..."}
```

Liveness: `<dir>/alive` (any content; Python checks its mtime). Alive = mtime younger than 10 s.

## 4. Mod `trinity-memory`

Location: `mods/trinity-memory/` in this repo (versioned). Install: junction/symlink
`~/.claude/mods/trinity-memory` → repo dir (mods are loaded from `CLAUDE_CODE_PLUGIN_DIRS`,
today `~/.claude/mods`). Add a mise task `install-memory-mod`:
Windows `MSYS_NO_PATHCONV=1 cmd /c mklink /J "$(cygpath -w <link>)" "$(cygpath -w <target>)"`,
Linux `ln -sfn`. Loaded at Claude Code start (restart required after install/changes).

Files:

```
mods/trinity-memory/
  .claude-plugin/plugin.json   {"name": "trinity-memory", "version": "0.1.0", "description": ...}
  hooks/hooks.json             {"modules": ["./register.ts"]}
  hooks/register.ts
  hooks/bridge.ts              pure helpers (path, request validation) — unit-testable
  tsconfig.json                {"extends": "./.claude-plugin/types/tsconfig.json"}
  tests/                       same pattern as ~/.claude/mods/*/tests
  README.md
```

`register.ts` behaviour:

1. `on('classic.SessionStart', ...)`: compute the bridge dir once per process, then
   `await $.env.set('HS_LLM_BRIDGE_DIR', dir)`, write `alive`, start the heartbeat
   (`$.clock.every(2000)`) and the poller (`$.clock.every(250)`) **once** (guard against
   SessionStart firing again on `/clear` or resume). Then `return next(e)` — the mod's
   SessionStart runs before the settings hooks, so `hindsight-ensure-up.sh` and every later hook
   inherit the variable.
2. Poller: `$.fs.list(dir)`; for each `*.req.json` whose id is not in an in-memory `seen` set:
   add to `seen`, read + `JSON.parse`, validate (`v === 1`, string `model`/`system`/`user`, positive
   integers, `effort` in `low|medium|high|xhigh|max` or absent). Invalid → write `ok:false,
   reason:"bad-request"`. Valid → `$.model.complete({model, system, prompt: user, maxTokens,
   effort, timeoutMs})` **without awaiting in the poll loop** (fire and track), at most 4 in
   flight; extra requests wait for the next tick.
3. Write `<id>.resp.json` with the result (`isAnswered` → `ok:true,text,usage`; otherwise
   `ok:false,reason,status,error`). Never throw out of the timer callback (catch + `$.ui.log(...,
   {to:"debug"})`).
4. `$.ui.log({to: "debug"})` one line per call: id, model, effort, ms, ok/reason, tokens.
5. The mod never deletes files (`$.fs` has no delete): cleanup is Python's job. Prune `seen`
   ids older than 10 minutes.

Verify during implementation (spike first, 15 min): (a) `$.env.set` in `classic.SessionStart`
reaches the settings hooks and their children (`env | grep HS_LLM_BRIDGE_DIR` from a hook);
(b) `$.clock.every` keeps running between turns while the session is idle. If (a) fails,
fallback: Python derives the same dir from a fixed rule and the instance id is replaced by the
Claude Code PID passed in the hook payload — record the outcome in the PR.

## 5. Python changes

### 5.1 New `hooks/hindsight/lib/hindsight_llm_bridge.py`

```python
BRIDGE_ENV = "HS_LLM_BRIDGE_DIR"
ALIVE_MAX_AGE_S = 10.0
ORPHAN_MAX_AGE_S = 3600.0
POLL_S = 0.05

def bridge_dir() -> str | None            # env var or None
def bridge_alive(path=None) -> bool        # <dir>/alive mtime < ALIVE_MAX_AGE_S
def output_format(schema: dict) -> str     # the "Output format: reply with ONLY one JSON object,
                                           # no code fences and no other text, valid against this
                                           # JSON schema, with the keys in this exact order:\n<schema>"
                                           # appendix (exact text used in the benchmark)
def parse_reply(text: str) -> dict         # strip ``` fences, then json.JSONDecoder().raw_decode
                                           # (text after the first object is ignored); non-dict -> ValueError
def bridge_json(model, system, user, schema_name, schema, timeout, effort=None) -> tuple[dict, float]
```

`bridge_json` (signature compatible with `ApiCall`, extra keyword `effort`):

1. `dir = bridge_dir()`; missing → `RuntimeError("bridge LLM non attivo: HS_LLM_BRIDGE_DIR assente (mod trinity-memory non caricata)")`.
2. `not bridge_alive(dir)` → `RuntimeError("bridge LLM non attivo: heartbeat della mod trinity-memory scaduto")` — fail fast, no waiting.
3. Sweep files in `dir` older than `ORPHAN_MAX_AGE_S` (best effort, ignore errors).
4. Write the request atomically with `system + output_format(schema)`; `timeout_ms = int(timeout*1000)`.
5. Poll `<id>.resp.json` every `POLL_S` until `time.monotonic()` deadline = `timeout`. A response
   that does not parse as JSON yet (partial write) is retried until the deadline.
6. Always remove req/resp in `finally`. Timeout → `TimeoutError(f"bridge LLM: nessuna risposta in {timeout}s")`.
7. `ok:false` → `RuntimeError(f"bridge LLM: {reason} {status or ''} {error or ''}".strip())`.
8. `ok:true` → `(parse_reply(text), latency_ms)`.

All errors propagate to the caller, which already treats them as technical gate errors
(fail-closed, ICH-73).

### 5.2 `lib/hindsight_retain_gate.py`

- `GATE_PROMPT`, rule 3: append after
  `choose "skip" with reason "duplicate" instead of "uncertain".` exactly:

  > ` Unfinished work is NOT uncertain: a bug whose cause is still unknown, a fix not yet tested, an investigation still running or a plan awaiting approval is action "skip" with reason "intermediate_attempt". "uncertain" applies only when the window already states a concrete conclusion (e.g. "the cause is X") that only lacks confirmation.`

  No other prompt change (the simplifications discussed in ICH-170 were never measured; see §11).
- `evaluate_retain(..., api_call: ApiCall | None = None, ...)`: when `None`, use
  `functools.partial(bridge_json, effort=cfg.get("retain_gate_effort") or None)`. Tests keep
  injecting their fakes unchanged.
- At the top of `evaluate_retain`, when `api_call is None and not bridge_alive()`: return
  `GateResult(action="skip", reason="gate_error", error=<bridge message>)` **before**
  `fetch_duplicate_candidates` (no HTTP calls when the gate cannot run, e.g. in the drain).
- Remove the `api_json` import (both import branches). Keep `ApiCall`.
- Update the module docstring (lines 1-25) and the `GATE_SCHEMA` order comment: the order is now
  enforced by the prompt (verified 240/240 in the benchmark), not by `response_format strict`.
- Validation stays as is: any structural violation → `gate_error` (fail-closed).

### 5.3 Config

- `lib/hindsight_config.py` DEFAULTS: `retain_gate_model: "claude-haiku-5-5"`, new
  `retain_gate_effort: "low"`. `_valid_override`: `retain_gate_effort` ∈
  `{"low","medium","high","xhigh","max"}`.
- `hindsight.config.json`: `"retain_gate_model": "claude-haiku-5-5"`, `"retain_gate_effort": "low"`;
  keep `retain_gate_timeout: 20`.
- Jev second filter: **unchanged** (`retain_jev_enabled`, `retain_jev_threshold: 0.47`).
  Risk: the threshold was calibrated on Luna verdicts; see §9.

### 5.4 Worker (`hindsight-retain-worker.py`)

- No logic change. The drain (`--drain`, run by `hindsight-sentinel.sh` **after** Claude Code
  exits) finds no live bridge → `gate_error` → existing `gate_error_drain` branch → the entry is
  skipped. Accepted loss: since 2026-10-06 the drain evaluated 14 entries and retained 0
  (`logs/hindsight-debug.log`). Document it in the module docstring and README.
- `gate_debug_context`: the "Model:" line must show `retain_gate_model` + effort.

### 5.5 `tools/hindsight-check.sh`

The end-to-end retain check (lines ~237-300) uses an OpenAI stub via `HS_OPENAI_URL`. Replace it
with a **bridge stub**: a background Python process that creates a temp dir, touches `alive`
every second and answers every `*.req.json` with a canned `ok:true` reply (a valid `retain`
JSON). Run the worker with `HS_LLM_BRIDGE_DIR=<temp dir>`; drop `OPENAI_API_KEY`/`HS_OPENAI_URL`
from that invocation. Keep `HS_CFG_RETAIN_JEV_ENABLED=false` in that invocation (commit
`bc47c53`): the stub approves a fake memory that the real Jev would reject (`jev_rejected`), and
the check tests the pipeline, not Jev. Production keeps Jev on (`hindsight.config.json`).
Keep the existing assertions on the outcome. Add a check line
"bridge LLM: mod trinity-memory attiva" that reads the real `HS_LLM_BRIDGE_DIR` and reports
KO when the variable is missing or the heartbeat is stale (only when run inside a session).

### 5.6 Benchmark tooling

`benchmark/retain_gate_jev_bench.py --run` keeps working through the bridge when launched from
a Bash tool inside a Claude Code session (it inherits `HS_LLM_BRIDGE_DIR`): replace the
`OPENAI_API_KEY` precondition (line ~139) with `bridge_alive()`; update the docstring. The
results key stays `"luna"` for compatibility with existing artifacts (document it as "gate").

## 6. Dead code to remove in this issue

| What | Where |
|---|---|
| `api_json` import and default OpenAI path of the gate | `lib/hindsight_retain_gate.py` (imports ~L54, ~L66; default at ~L495) |
| `"retain_gate_model": "gpt-5.6-luna"` defaults | `lib/hindsight_config.py:174`, `hindsight.config.json:43` |
| "una sola chiamata OpenAI con response_format json_schema strict" docs | gate docstring, `GATE_SCHEMA` comment, `hooks/hindsight/README.md`, `README.md` ~L540-560, `skills/hindsight/SKILL.md:30` |
| OpenAI stub of the retain e2e check | `tools/hindsight-check.sh` ~L237-300 |
| `OPENAI_API_KEY` precondition of the gate bench | `benchmark/retain_gate_jev_bench.py:139` |
| ICH-170 experiment leftovers (outside the repo) | `~/.claude/mods/haiku-gate-test/`, `~/.claude/tmp/haiku-bench/` — delete after the merge, once real traffic confirms §9 |

**Not dead yet** (still on OpenAI after this issue — do not remove): `api_json`,
`OPENAI_URL`/`HS_OPENAI_URL` and `OPENAI_API_KEY` in `lib/hindsight_recall_filter.py` (recall
filter, `recall_result_filter_model`) and `ops/hindsight-promote.py` (`promote_model`). They go in
phases 2-3 (§11); after phase 3 `api_json` and every `OPENAI_*` reference can be deleted.

## 7. Acceptance criteria

- [ ] `mods/trinity-memory` is versioned in the repo and installed by `mise run install-memory-mod`; after a restart, `HS_LLM_BRIDGE_DIR` is visible to hooks and `<dir>/alive` is refreshed every ≤2 s.
- [ ] With the mod loaded, the retain gate calls `claude-haiku-5-5` with effort `low` through the bridge: `logs/hindsight-debug.log` `retain_gate` events show latency and no OpenAI call; no `OPENAI_API_KEY` is needed for the retain path.
- [ ] `GATE_PROMPT` contains the rule 3 addendum verbatim; no other prompt change.
- [ ] Without the mod (variable missing or heartbeat stale) the gate returns `gate_error` immediately, without dedup HTTP calls, and the user sees the existing once-per-session message with the bridge reason.
- [ ] Drain after Claude Code exit skips entries without waiting for the gate timeout.
- [ ] A reply with text after the JSON object is accepted (`raw_decode`); a reply that is not JSON → `gate_error`.
- [ ] Two Claude Code sessions running at the same time never answer each other's requests (different bridge dirs).
- [ ] Orphan req/resp files older than 1 h are removed.
- [ ] Every item of §6 "dead code" is removed; nothing listed as "not dead yet" is touched.
- [ ] `tools/hindsight-check.sh` passes, with the bridge stub replacing the OpenAI stub.
- [ ] Re-run `retain_gate_jev_bench.py --run` through the bridge on the jev dataset: results within ±3 wrong/right saves of the ICH-170 numbers (26 right / 10 wrong / 9 uncertain).

## 8. Required tests

- [ ] `test_hindsight_llm_bridge.py`: round trip with a fake responder thread; timeout; missing env; stale heartbeat (fast fail, < 100 ms); `ok:false` → RuntimeError with reason; partial write then full write; text after JSON; code fence; non-dict JSON; files removed in every path; orphan sweep.
- [ ] `test_hindsight_retain_gate.py`: `evaluate_retain` with `api_call=None` and no bridge → `gate_error` and `fetch_duplicate_candidates` not called; with a fake bridge → the request carries model, effort `low` and the output-format appendix; `GATE_PROMPT` contains the addendum.
- [ ] `test_hindsight_check_migrated.py`: expectations for `retain_gate_model` / new `retain_gate_effort` validation.
- [ ] Mod tests (`mods/trinity-memory/tests`): request validation, path computation, response mapping for each `$.model.complete` outcome, concurrency cap.
- [ ] Full Hindsight suite green: run from `hooks/hindsight` (see the repo convention for worktrees).

## 9. Risks and follow-up checks

1. **Jev threshold.** `retain_jev_threshold: 0.47` was calibrated on Luna verdicts (jev2 dataset). On the jev dataset, "Haiku retain AND F1 ≥ 0.47" kept 1 of 40 good windows (Luna: 2 of 40) — so this dataset says little, but the threshold must be re-checked: after one week of real traffic compare the `jev_rejected` share and the retained count with the week before the merge (`logs/hindsight-debug.log`). Open a follow-up if retains drop by more than half.
2. **Overfitting** of the rule 3 addendum (written on the evaluation dataset). Same one-week check on `uncertain` share.
3. **Dedup and contradiction** were not measured (the dataset has no existing memories). Watch `skip/duplicate` and invalidation questions in the first week.
4. **Mod not loaded** (e.g. `claude -p`, another host without the junction): retain becomes fail-closed. Acceptable; documented in README and surfaced by the check.

## 10. Out of scope

Recall filter and promote on Haiku; any change to queue/outbox/pending/invalidation; prompt
simplifications from ICH-170 (first-line rewording, `verified` removal, shorter Command outcomes
paragraph, v2 structure) — none of them was measured as an improvement.

## 11. Roadmap toward a single memory mod

1. **Phase 1 (this issue):** mod `trinity-memory` + LLM bridge; retain gate on Haiku.
2. **Phase 2:** recall result filter on Haiku via the bridge — benchmark first with `benchmark/hindsight_recall_result_filter_bench.py`.
3. **Phase 3:** promote (`ops/hindsight-promote.py`) via the bridge; then delete `api_json`, `OPENAI_URL`, every `OPENAI_API_KEY` reference.
4. **Phase 4:** move the retain trigger into the mod: evaluate at `classic.Stop` asynchronously in-process — removes the Stop queue, the detached `--queued` process, the outbox and the 6 s wait, and fixes the drain gap (the last turn is evaluated before exit).
5. **Phase 5:** recall + injection in the mod (`prompt.submit`), mental-model injection at SessionStart, failcheck; ICH-165 (debug popup) becomes a mod UI.
6. **Phase 6:** retire the Python hooks and the sentinel; Hindsight server lifecycle stays in mise tasks.
