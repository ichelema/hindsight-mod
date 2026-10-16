---
name: comandi
description: comandi verificati il 2026-10-09 (unittest Python 254 test, task mise esistenti e da creare, benchmark) e mappa .py/.sh → .ts
metadata:
  type: reference
---

# Comandi e mappa dei file

Python, server e check nel repo Trinity (`E:\AI\Claude\Trinity`); i task della mod in questo repo
(`D:\Sviluppo\Progetti\hindsight-mod`, G2). Verificato il 2026-10-09.

## Test Python (baseline da portare)

```bash
cd /e/AI/Claude/Trinity/hooks/hindsight && PYTHONUTF8=1 python -m unittest discover -s . -p 'test_*.py'
```

- Si lancia da `hooks/hindsight`: i test importano `lib.*`. `python` è lo shim mise → 3.13
  (`mise.toml` di Trinity).
- 254 test, 70-130 s: `test_hindsight_retain_gate.py` 162, `test_hindsight_check_migrated.py` 34,
  `test_hindsight_recall_hook.py` 22 (e2e con server mock), `test_hindsight_recall_filter.py` 16,
  `test_hindsight_retain_gate_bench.py` 20.
- Un file o un test: `PYTHONUTF8=1 python -m unittest <file senza .py>[.<Classe>.<test>]`.
- **Instabile:** `HookE2ETests.test_queued_uncertain_plus_recall_medium_same_prompt_yes_resolves_to_retain`
  è fallito in 1 corsa su 2 (outbox oltre 60 s) e da solo passa: rilanciare prima di indagare.
- Check live del setup (server acceso), dalla root di Trinity:
  `bash hooks/hindsight/tools/hindsight-check.sh`.

## Task mise

Forma: `mise -C <repo> run <task>` (funziona da Bash): `E:/AI/Claude/Trinity` per Python e server,
`D:/Sviluppo/Progetti/hindsight-mod` per la mod.

| Task | Stato | Cosa fa |
|---|---|---|
| `install-hindsight`, `start-hindsight`, `stop-hindsight` | esistono (Trinity) | server Hindsight su `:8888` |
| `embed-bench`, `rerank-bench` | esistono (Trinity) | bench di embedding e reranker; `rerank-bench` ferma e riavvia `:8888` più volte |
| `install-memory-mod` | da creare in M1.1 (questo repo) | junction `~/.claude/mods/trinity-memory` |
| `test-mod`, `test-mod-handlers`, `test-mod-live` | da creare in M4.1 (questo repo) | `vitest` unit + golden; `claude plugin test`; esito retain/recall su un bank di test |
| `bench-mod` (questo repo), `hindsight-check` (Trinity) | citati nel piano (Strategia di test), in nessun micro-step | — |

## Benchmark Python

Da `hooks/hindsight/benchmark/` con `PYTHONUTF8=1 python <script>`. Flag letti dal sorgente, non eseguiti.

| Script | Uso nella migrazione |
|---|---|
| `retain_gate_jev_bench.py --run`, poi `--report` | ricalibrare la soglia Jev 0.47 dopo M1 (chiavi `OPENAI_API_KEY`, `TYPESAFE_API_KEY`) |
| `hindsight_recall_result_filter_bench.py` | M2.1: filtro del recall, Haiku contro Luna |
| `hindsight_retain_gate_bench.py --build-corpus`, poi `--evaluate` | gate su finestre `Stop` reali etichettate |
| `hindsight_recall_quality_bench.py --banks <bank>` | qualità del recall (MRR, R@1, R@3) su bank reali |

Strumenti temporanei di ICH-170: vedi `reference_benchmark-ich170`.

## Mappa `.py`/`.sh` → `.ts`

Regola 1 di `feedback_regole-porting`: da `hooks/hindsight/` di Trinity a `trinity-memory/` di questo repo,
stesso nome in kebab-case.

| Python / shell | TypeScript | Step |
|---|---|---|
| `lib/hindsight_config.py` | `src/core/hindsight-config.ts` | M4.2 |
| `lib/hindsight_debug.py`, `hindsight_secrets.py`, `hindsight_file_lock.py` | `src/core/hindsight-debug.ts`, `hindsight-secrets.ts`, `hindsight-file-lock.ts` | M4.3 |
| `urllib.request` scritto a mano in ogni file | client tipizzato in `src/hindsight/` | M4.4 |
| `lib/hindsight_recall_lib.py`, `hindsight_multibank.py` | `src/core/hindsight-recall-lib.ts`, `hindsight-multibank.ts` | M4.5 |
| `lib/hindsight_recall_filter.py` | `src/core/hindsight-recall-filter.ts` | M4.6 |
| `lib/hindsight_retain_gate.py` | `src/core/hindsight-retain-gate.ts` | M4.7a-d |
| `hindsight-retain-worker.py` | `src/core/hindsight-retain-worker.ts`, forma secondo ADR-002 | M4.8a-c |
| `hindsight-retain.sh` (`Stop`) | `hooks/handlers/hindsight-retain.ts` | M4.9-M4.10 |
| `hindsight-mm-inject.sh` (`SessionStart`) | `hooks/handlers/hindsight-mm-inject.ts` | M5.1 |
| `hindsight-failcheck.sh` (`UserPromptSubmit`) | `hooks/handlers/hindsight-failcheck.ts` | M5.2 |
| `hindsight-recall.sh` (`UserPromptSubmit`) | `hooks/handlers/hindsight-recall.ts` | M5.3 |
| `hindsight-ensure-up.sh`, `hindsight-sentinel.sh` | handler o task mise, secondo ADR-002 | M6.1 |
| `lib/hs-python.sh` | nessuno: risolve l'interprete Python | M6.2 |
| `ops/`, `tools/` | restano Python; destino aperto (`spec/00-macro.md` §7) | M6.3 |
| test del modulo (da `test_*.py`) | `tests/unit/<modulo-ts>.test.ts`; l'e2e `test_hindsight_recall_hook.py` → `tests/live/` | col modulo |

- `hindsight-recall.sh`, `hindsight-failcheck.sh` e `hindsight-mm-inject.sh` contengono Python
  inline (heredoc a `$HS_PY`): il loro handler porta quel codice.
- Gli handler prendono il nome dello script, non dell'evento: `SessionStart` e `UserPromptSubmit`
  hanno due script ciascuno, con cutover separati. Deciso il 2026-10-09.
