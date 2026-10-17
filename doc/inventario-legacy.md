# Inventario del legacy Hindsight (ICH-184)

Un solo inventario del percorso Hindsight di Trinity, con la colonna «destino»: serve al piano di
semplificazione e al passaggio alla mod `trinity-memory`. Metodo: `PLAYBOOK.md` §6, «M0 — Evidence».

Radice: Trinity (`$TRINITY_PLUGIN_DIR`) al tag `legacy-baseline` (commit `2e58aaf`, 2026-10-17).
Path relativi a Trinity, righe del tag. Abbreviazioni come nell'allegato A di `PLAYBOOK.md`
(HJ = `hooks/hooks.json`, REC, W, FC, MM, EU, C, G, F, MB, RL, S, RCD, MISE).

## Stato del lavoro

| Parte | Contenuto | Stato |
|---|---|---|
| 1 | una riga per ogni file di `hooks/hindsight/` e per ogni hook Hindsight di HJ, con i chiamanti reali | fatta |
| 2 | funzioni dei file che vanno nella mod, una riga per funzione | da fare |
| 3 | chiavi di `hindsight.config.json` e variabili d'ambiente (`HS_*`, `HINDSIGHT_*`) | da fare |
| 4 | comportamenti: allegato A riverificato al tag, più quelli elencati nella issue (knowledge pages, multi-bank, failcheck, consenso ai medium, risposta `context: …`, ritiro, `turn_incomplete`, `document_id` stabile, regole manuali di `inject-core-behavior.sh`) | da fare |
| 5 | test, codice morto (`vulture`) e copertura (`coverage`) | da fare |
| 6 | rapporto con i punti che richiedono una decisione dell'utente | da fare |

## Regole delle colonne

- **Chiamanti reali:** contano solo HJ, `mise.toml`, unit systemd sulla VPS, comandi slash
  (`commands/*.md`) e altri script che girano. Documentazione e test non contano: quando compaiono,
  la cella lo dice.
- **Ricerca dei chiamanti:** `git grep` al tag sul nome del file e del modulo Python, più
  `commands/`, `skills/`, i JSON del plugin e `~/.config/systemd/user/` sulla VPS.
- **Destino e proposta sono proposte:** li approva l'utente (gate di uscita di M1).
- **Proposta:**
  - PRESERVE: stessa logica; il file resta com'è, fuori dalla mod, oppure la logica passa nella mod senza cambiare;
  - REDESIGN: stessa logica, meccanismo nuovo nella mod (opzione B: tempi, stato, processi, interfaccia del consenso);
  - REPLACE: lo sostituisce una funzione della piattaforma o della mod;
  - REMOVE: si toglie al passaggio;
  - EVOLVE: cambia la logica e serve un'ADR approvata.
- **Stato:** VERIFIED = righe e chiamanti controllati al tag; UNVERIFIED = non controllato;
  INTENTIONAL CHANGE = scostamento voluto, con ADR.

## Deriva dell'allegato A

L'allegato A cita Trinity a `df0b7f6`. Tra `df0b7f6` e il tag cambiano solo questi file:

- `hooks/bin/inject-core-behavior.sh`, EU, MM, HJ;
- tre test nuovi: `test_hindsight_ensure_up.py`, `test_hindsight_mm_inject.py`, `test_inject_core_behavior.py`.

Comando: `git diff --stat df0b7f6 legacy-baseline -- hooks/hindsight/ hooks/hooks.json hindsight.config.json mise.toml hooks/bin/inject-core-behavior.sh`.

- Le citazioni dell'allegato A su REC, W, FC, C, G, F, MB, RL, S, RCD, CFG e MISE puntano a file
  uguali al tag. La parte 4 controlla comunque ogni riga.
- Le citazioni su EU, MM e `inject-core-behavior.sh` vanno riverificate nella parte 4.
- HJ: i timeout citati in A.8 (HJ:8, 26, 52, 57) sono ancora su quelle righe al tag.
- A.12 conta 252 metodi di test: al tag sono 271, perché i tre test nuovi aggiungono 19 metodi (tabella «Test» sotto).

## Hook Hindsight in `hooks/hooks.json`

HJ non ha hook Hindsight su Stop, SessionEnd, PreToolUse o PostToolUse (VERIFIED: `git grep hindsight` su HJ trova solo le righe 7, 25, 51, 56).

| Evento · matcher | Comando | Timeout | Destino | Proposta | Prova | Stato |
|---|---|---|---|---|---|---|
| SessionStart · `""` | `hooks/hindsight/hindsight-ensure-up.sh` | 50 s | resta fuori (decisione nella issue) | PRESERVE | HJ:3-8 | VERIFIED |
| SessionStart · `""` | `hooks/bin/inject-core-behavior.sh` (regole manuali RECALL/RETAIN) | 5 s | da decidere con ICH-174 | — | HJ:10-13 | VERIFIED |
| SessionStart · `startup` | `hooks/hindsight/hindsight-mm-inject.sh` (knowledge pages) | 25 s | nella mod (interruttore knowledge pages) | REDESIGN | HJ:22-26 | VERIFIED |
| UserPromptSubmit · nessuno | `hooks/hindsight/hindsight-recall.sh` (recall; lancia il retain) | 60 s | nella mod (interruttori recall e retain) | REDESIGN | HJ:48-52 | VERIFIED |
| UserPromptSubmit · nessuno | `hooks/hindsight/hindsight-failcheck.sh` | 30 s | nella mod (interruttore failcheck) | REDESIGN | HJ:54-57 | VERIFIED |

## File di `hooks/hindsight/`

45 file tracciati al tag (`git ls-tree -r --name-only legacy-baseline -- hooks/hindsight/ | wc -l`).
`lib/tls-compat/`, citato in A.10, non è tracciato e sulla VPS non esiste.

### Hook

| Elemento | Righe | Chiamanti reali | Destino | Proposta | Prova | Stato |
|---|---|---|---|---|---|---|
| `hindsight-recall.sh` | 423 | HJ (UserPromptSubmit) | nella mod | REDESIGN | HJ:51 | VERIFIED |
| `hindsight-retain-worker.py` | 1856 | REC, che lo lancia per path come subprocess | nella mod | REDESIGN | REC:127; caricato per path anche da `benchmark/hindsight_retain_gate_bench.py:88` (benchmark, non conta) | VERIFIED |
| `hindsight-failcheck.sh` | 356 | HJ (UserPromptSubmit) | nella mod | REDESIGN | HJ:56 | VERIFIED |
| `hindsight-mm-inject.sh` | 153 | HJ (SessionStart `startup`); `tools/hindsight-check.sh` (manuale) | nella mod | REDESIGN | HJ:25; `tools/hindsight-check.sh:371` | VERIFIED |
| `hindsight-ensure-up.sh` | 65 | HJ (SessionStart) | resta fuori | PRESERVE | HJ:7 | VERIFIED |

### `lib/`

| Elemento | Righe | Chiamanti reali | Destino | Proposta | Prova | Stato |
|---|---|---|---|---|---|---|
| `lib/hindsight_config.py` | 643 | REC, FC, MM, W, G, RCD; fuori dagli hook: shim MCP, `ops/` (mental-models, promote, reflect), `tools/` (check, export, import), benchmark | la logica entra nella mod; il file resta fuori finché lo usano shim, `ops/` e `tools/` | REDESIGN nella mod, PRESERVE fuori | REC:43-44; FC:49; MM:30; W:60; G:49,61; RCD:38,41; `mcp/hindsight-mcp-shim.sh:66`; `ops/hindsight-mental-models.sh:25`; `ops/hindsight-promote.py:41`; `ops/hindsight-reflect.sh:19`; `tools/hindsight-check.sh:282,301,435`; `tools/hindsight_export.py:38`; `tools/hindsight_import.py:38` | VERIFIED |
| `lib/hindsight_debug.py` | 62 | REC, FC, W; `tools/hindsight-check.sh` | nella mod | REDESIGN | REC:45; FC:50; W:61; `tools/hindsight-check.sh:451` | VERIFIED |
| `lib/hindsight_file_lock.py` | 80 | W, F | nella mod, con un meccanismo nuovo: `$.fs` non è atomico (`memory/reference_api-mod-verificate.md`) | REDESIGN | W:62; F:17-19 | VERIFIED |
| `lib/hindsight_multibank.py` | 210 | REC, G | nella mod | PRESERVE | REC:46; G:50,62 | VERIFIED |
| `lib/hindsight_recall_filter.py` | 452 | REC, W, G; benchmark del filtro | nella mod | PRESERVE per prompt e schema del classificatore; REDESIGN per pending e consenso | REC:47; W:63; G:51,63; `benchmark/hindsight_recall_result_filter_bench.py:28` | VERIFIED |
| `lib/hindsight_recall_lib.py` | 122 | REC, W, G | nella mod | PRESERVE | REC:55; W:64; G:59,71 | VERIFIED |
| `lib/hindsight_retain_gate.py` | 916 | W; benchmark del gate e di Jev | nella mod | PRESERVE per prompt, schema, Jev e soglie; REDESIGN per pending e consenso | W:65; `benchmark/hindsight_retain_gate_bench.py:73`; `benchmark/retain_gate_jev_bench.py:50` | VERIFIED |
| `lib/hindsight_secrets.py` | 59 | W, RCD; benchmark del gate | nella mod | PRESERVE | W:75; RCD:39,42; `benchmark/hindsight_retain_gate_bench.py:74` | VERIFIED |
| `lib/hindsight_recorder.py` | 454 | REC, FC, MM, solo con `HINDSIGHT_RECORD=1` | da decidere: D1 tiene il recorder, ma non dice se nella mod o fuori | REDESIGN (proposta) | REC:35-36; FC:47-48; MM:28-29 | VERIFIED (chiamanti); destino UNVERIFIED |
| `lib/hs-python.sh` | 107 | REC, FC, MM; fuori dagli hook: shim MCP, `ops/` (mental-models, reflect, set-mission), `tools/hindsight-check.sh`, `hooks/dream/dream-report-lint.sh`, `scripts/bin/run-python.sh` | resta fuori: la mod non usa Python, ma gli strumenti fuori dalla mod sì | PRESERVE | REC:20; FC:30; MM:20; `mcp/hindsight-mcp-shim.sh:61`; `ops/hindsight-mental-models.sh:19`; `ops/hindsight-reflect.sh:13`; `ops/hindsight-set-mission.sh:23`; `tools/hindsight-check.sh:236`; `hooks/dream/dream-report-lint.sh:12`; `scripts/bin/run-python.sh:14` | VERIFIED |

### `mcp/`, `ops/`, `tools/`

| Elemento | Righe | Chiamanti reali | Destino | Proposta | Prova | Stato |
|---|---|---|---|---|---|---|
| `mcp/hindsight-mcp-shim.sh` | 92 | registrazione MCP a scope user in `~/.claude.json`, fuori da Trinity (sulla VPS: 1 occorrenza) | resta fuori (decisione nella issue) | PRESERVE | doc in `skills/hindsight/SKILL.md:336` (non conta) | VERIFIED sulla VPS; sul PC UNVERIFIED |
| `ops/hindsight-promote.py` | 367 | comando `/trinity:promote` | resta fuori (G1) | PRESERVE | `commands/promote.md:18` | VERIFIED |
| `ops/hindsight-reflect.sh` | 49 | comando `/trinity:reflect` | resta fuori (G1) | PRESERVE | `commands/reflect.md:48` | VERIFIED |
| `ops/hindsight-mental-models.sh` | 192 | comando `/trinity:dream`; `tools/hindsight-check.sh` (manuale) | resta fuori (G1) | PRESERVE | `commands/dream.md:268`; `tools/hindsight-check.sh:327,334` | VERIFIED |
| `ops/hindsight-set-mission.sh` | 61 | nessun chiamante automatico; `tools/hindsight-check.sh` lo suggerisce in un messaggio | resta fuori (G1) | PRESERVE | `tools/hindsight-check.sh:264` | VERIFIED |
| `tools/hindsight-check.sh` | 495 | nessun chiamante automatico: diagnostica manuale | resta fuori; controlla anche il percorso hook, quindi dopo il passaggio va adattato o tolto | PRESERVE fino al passaggio, poi da decidere | doc in `skills/hindsight/README.md:179` (non conta) | VERIFIED |
| `tools/hindsight_export.py` | 261 | nessun chiamante automatico: procedura manuale di cambio modello | resta fuori | PRESERVE | commento in MISE:118 (non conta) | VERIFIED |
| `tools/hindsight_import.py` | 177 | nessun chiamante automatico: procedura manuale di cambio modello | resta fuori | PRESERVE | commento in MISE:119 (non conta) | VERIFIED |
| `tools/hs-db-dump.sh` | 65 | task mise `db-dump`, lanciato da `hindsight-backup.service` (timer `hindsight-backup.timer`) sulla VPS | resta fuori | PRESERVE | MISE:281-284; `~/.config/systemd/user/hindsight-backup.service` (`mise … run db-dump`) | VERIFIED |
| `tools/hs-db-restore.sh` | 284 | task mise `db-restore`, manuale | resta fuori | PRESERVE | MISE:286-289 | VERIFIED |
| `tools/hs-db-lib.sh` | 97 | `tools/hs-db-dump.sh`, `tools/hs-db-restore.sh` | resta fuori | PRESERVE | `tools/hs-db-dump.sh:14`; `tools/hs-db-restore.sh:21` | VERIFIED |

### `benchmark/`

Nessun benchmark ha un chiamante automatico. Tre script importano `lib/hindsight_retain_gate.py` o
`lib/hindsight_recall_filter.py`: quando il passaggio toglie quei moduli, gli script smettono di
funzionare (punto per il rapporto della parte 6).

| Elemento | Righe | Chiamanti reali | Destino | Proposta | Prova | Stato |
|---|---|---|---|---|---|---|
| `benchmark/hindsight_embed_bench.py` | 281 | task mise `embed-bench`, manuale | resta fuori | PRESERVE | MISE:310-313 | VERIFIED |
| `benchmark/hindsight_recall_quality_bench.py` | 215 | nessuno: run manuale | resta fuori | PRESERVE | — | VERIFIED |
| `benchmark/hindsight_recall_result_filter_bench.py` | 353 | nessuno: run manuale; importa F | resta fuori; da decidere al passaggio | PRESERVE | `benchmark/hindsight_recall_result_filter_bench.py:28` | VERIFIED |
| `benchmark/hindsight_retain_gate_bench.py` | 524 | nessuno: run manuale; importa G e W | resta fuori; da decidere al passaggio | PRESERVE | `benchmark/hindsight_retain_gate_bench.py:73,88` | VERIFIED |
| `benchmark/retain_gate_jev_bench.py` | 472 | nessuno: run manuale; importa G | resta fuori; da decidere al passaggio | PRESERVE | `benchmark/retain_gate_jev_bench.py:50` | VERIFIED |
| `benchmark/retain_gate_jev_dataset.py` | 172 | nessuno: run manuale; importa `hindsight_retain_gate_bench` | resta fuori; da decidere al passaggio | PRESERVE | `benchmark/retain_gate_jev_dataset.py:29` | VERIFIED |
| `benchmark/gold_questions.json` | 137 | letto da `hindsight_recall_quality_bench.py` | resta fuori; candidato per i dataset di ICH-185 | PRESERVE | `benchmark/hindsight_recall_quality_bench.py:20,146` | VERIFIED |
| `benchmark/bench_corpus_rerank.json` | 368 | letto da `hindsight_embed_bench.py` (corpus di default) | resta fuori | PRESERVE | `benchmark/hindsight_embed_bench.py:18,37` | VERIFIED |
| `benchmark/bench_corpus_embed_hard.json` | 490 | letto da `hindsight_embed_bench.py` con `EMBED_BENCH_CORPUS` | resta fuori | PRESERVE | `benchmark/hindsight_embed_bench.py:35` | VERIFIED |

### Test

Nessun test ha un chiamante automatico: si lanciano a mano con `unittest discover` (allegato A.12).
Clean room: chi scrive il TypeScript non legge questi file; i comportamenti che fissano passano
nelle spec.

| Elemento | Righe | Metodi `test_` | Cosa controlla | Destino | Proposta | Stato |
|---|---|---|---|---|---|---|
| `test_hindsight_retain_gate.py` | 3629 | 153 | G, Jev, consenso, config del gate, W, invalidazione, contenuto della finestra (classi `GateModuleTests` … `WindowContentTests`) | si toglie al passaggio del retain | REMOVE | VERIFIED |
| `test_hindsight_recall_hook.py` | 929 | 20 | REC end-to-end con un backend HTTP finto (`HookE2ETests`) | si toglie al passaggio del recall | REMOVE | VERIFIED |
| `test_hindsight_recall_filter.py` | 294 | 16 | F | si toglie al passaggio del recall | REMOVE | VERIFIED |
| `test_hindsight_recorder.py` | 397 | 9 | RCD | segue il destino di RCD | — | VERIFIED |
| `test_hindsight_check_migrated.py` | 653 | 34 | sezioni migrate da `tools/hindsight-check.sh` (ICH-99) | da dividere nella parte 5: una parte segue gli hook, una parte segue `tools/` | — | VERIFIED |
| `test_hindsight_retain_gate_bench.py` | 455 | 20 | `benchmark/hindsight_retain_gate_bench.py` | segue il destino del benchmark | — | VERIFIED |
| `test_hindsight_ensure_up.py` | 129 | 2 | EU | resta fuori, con EU | PRESERVE | VERIFIED |
| `test_hindsight_mm_inject.py` | 133 | 5 | MM | si toglie al passaggio delle knowledge pages | REMOVE | VERIFIED |
| `test_inject_core_behavior.py` | 148 | 12 | `hooks/bin/inject-core-behavior.sh` | segue ICH-174 | — | VERIFIED |

### Documentazione

| Elemento | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `README.md` | 144 | nessuno | si toglie o si riscrive al passaggio, insieme agli hook | REMOVE | VERIFIED |
