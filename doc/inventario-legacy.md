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
| 2a | elenco grezzo delle funzioni dei file che vanno nella mod (158), con righe e riferimenti per nome | fatta |
| 2b | chiamanti veri, codice morto, destino e proposta per ogni funzione | da fare |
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

## Funzioni (parte 2a: elenco grezzo)

Elenco generato al tag con il modulo `ast` di Python sui file che vanno nella mod, compresi gli
heredoc `<<'PY'` di REC, FC e MM (righe del file `.sh`). Sono incluse le funzioni annidate e i
metodi delle classi. S non definisce funzioni: contiene solo pattern.

- **Riferimenti:** `git grep -w` sul nome, in `hooks/hindsight/` al tag, esclusi test, benchmark,
  file `.md`, commenti e la riga della `def`.
  - Il match è per nome: una cella può contare funzioni omonime di altri file, variabili, chiavi o stringhe.
  - Per questo lo stato è UNVERIFIED. La parte 2b separa i chiamanti veri e trova il codice morto con `vulture`.
- **Destino e proposta:** vuoti; si compilano nella parte 2b. Il valore di partenza è quello del file.

### REC = `hooks/hindsight/hindsight-recall.sh` (4 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `gate_output` | 119-120 | REC:92, REC:153, REC:172, REC:174, W:18, W:84 … (+11) | | | UNVERIFIED |
| `emit` | 147-167 | REC:9, REC:39, REC:92, REC:173, REC:175, REC:185 … (+7) | | | UNVERIFIED |
| `finish` | 170-176 | REC:192, REC:257, REC:268, REC:295, REC:397, REC:422 … (+2) | | | UNVERIFIED |
| `emit_context` | 195-239 | REC:252, REC:390, REC:420 | | | UNVERIFIED |

### FC = `hooks/hindsight/hindsight-failcheck.sh` (1 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `_parse` | 86-90 | FC:122, FC:127, FC:180, FC:212, FC:227, FC:347 | | | UNVERIFIED |

### MM = `hooks/hindsight/hindsight-mm-inject.sh` (1 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `fetch` | 66-83 | MM:94, MM:107, G:286, G:297, G:322, tools/hindsight_export.py:228 | | | UNVERIFIED |

### W = `hooks/hindsight/hindsight-retain-worker.py` (52 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `parse_hook` | 136-140 | W:79, W:1331, W:1848 | | | UNVERIFIED |
| `git_info` | 143-186 | W:191, W:1087, W:1399, C:420, RCD:308 | | | UNVERIFIED |
| `_run` | 157-169 | W:171, W:176, W:184, W:185, C:443, C:456 … (+1) | | | UNVERIFIED |
| `build_tags` | 189-220 | W:1088 | | | UNVERIFIED |
| `load_transcript` | 223-239 | W:996, RCD:55, RCD:195, RCD:221 | | | UNVERIFIED |
| `_retain_state_path` | 242-247 | W:398, W:429 | | | UNVERIFIED |
| `retain_outbox_dir` | 258-262 | W:282 | | | UNVERIFIED |
| `_remove_quiet` | 268-272 | W:313 | | | UNVERIFIED |
| `outbox_path` | 275-282 | W:288, W:304 | | | UNVERIFIED |
| `_write_outbox` | 285-298 | W:1826 | | | UNVERIFIED |
| `_read_outbox` | 301-314 | W:1496, W:1501, W:1701 | | | UNVERIFIED |
| `drop_unanswered_tail` | 317-336 | W:13, W:994, W:997 | | | UNVERIFIED |
| `role_of` | 323-327 | W:329 | | | UNVERIFIED |
| `turn_incomplete` | 339-357 | W:1003, W:1004 | | | UNVERIFIED |
| `_write_retain_state` | 360-382 | W:414, W:443 | | | UNVERIFIED |
| `should_retain_now` | 385-415 | W:1021 | | | UNVERIFIED |
| `note_gate_error` | 418-444 | W:1054 | | | UNVERIFIED |
| `extract_text` | 447-457 | W:355, W:489 | | | UNVERIFIED |
| `_iter_role_messages` | 472-480 | W:625 | | | UNVERIFIED |
| `_human_user_text` | 483-492 | W:506, W:645 | | | UNVERIFIED |
| `slice_last_turns_by_user_boundary` | 495-511 | W:624 | | | UNVERIFIED |
| `head_tail` | 514-522 | W:747 | | | UNVERIFIED |
| `_tool_result_text` | 525-530 | W:642 | | | UNVERIFIED |
| `_first_operand` | 533-538 | W:546, W:551 | | | UNVERIFIED |
| `_command_name` | 541-553 | W:552, W:572 | | | UNVERIFIED |
| `_command_names` | 556-572 | W:581 | | | UNVERIFIED |
| `command_outcome` | 575-613 | W:642 | | | UNVERIFIED |
| `_clip` | 616-617 | W:599, W:611, W:612, W:858, W:1635, W:1669 | | | UNVERIFIED |
| `summarize_window` | 620-697 | W:488, W:1010 | | | UNVERIFIED |
| `build_content_chunk` | 700-757 | W:992, W:1011 | | | UNVERIFIED |
| `avail` | 728-729 | W:734, W:736, W:738 | | | UNVERIFIED |
| `gate_debug_context` | 760-794 | W:799, W:1073, W:1263 | | | UNVERIFIED |
| `gate_debug_output` | 797-806 | W:1085, W:1319 | | | UNVERIFIED |
| `_bank_name` | 812-814 | W:858, W:1636, W:1653 | | | UNVERIFIED |
| `ask_invalidation` | 817-842 | W:1086, W:1320, W:1549 | | | UNVERIFIED |
| `_contradicted_memories` | 845-851 | W:828, W:903 | | | UNVERIFIED |
| `_with_invalidation_question` | 854-879 | W:842, W:956 | | | UNVERIFIED |
| `defer_invalidation` | 889-917 | W:1276 | | | UNVERIFIED |
| `ask_deferred_invalidation` | 920-956 | W:1530, W:1536 | | | UNVERIFIED |
| `note_post_failure` | 959-974 | FC:145, W:1064, W:1315 | | | UNVERIFIED |
| `evaluate` | 977-1320 | W:81, W:1332, W:1544, W:1848, G:396 | | | UNVERIFIED |
| `evaluate_deferred` | 1323-1345 | W:11, W:1341, W:1360, W:1814, W:1821, tools/hindsight-check.sh:162 | | | UNVERIFIED |
| `_strip_marker` | 1381-1385 | W:1490, W:1506, W:1529, W:1849 | | | UNVERIFIED |
| `_spawn_deferred` | 1388-1427 | W:1781 | | | UNVERIFIED |
| `__init__` | 1448-1467 | RCD:347 | | | UNVERIFIED |
| `gate_output` | 1469-1540 | REC:92, REC:119, REC:153, REC:172, REC:174, W:18 … (+11) | | | UNVERIFIED |
| `_question_was_asked` | 1555-1564 | W:1616, W:1665 | | | UNVERIFIED |
| `_consent_output` | 1567-1624 | W:1628, W:1743 | | | UNVERIFIED |
| `_invalidate_output` | 1627-1672 | W:1766 | | | UNVERIFIED |
| `retain_at_prompt` | 1675-1809 | REC:5, REC:80, REC:131, W:5, W:254, W:278 … (+8) | | | UNVERIFIED |
| `run_deferred` | 1812-1826 | W:1833, W:1844 | | | UNVERIFIED |
| `main` | 1829-1852 | W:1252, W:1856, G:433, ops/hindsight-promote.py:330, ops/hindsight-promote.py:367, tools/hindsight_export.py:58 … (+4) | | | UNVERIFIED |

### C = `hooks/hindsight/lib/hindsight_config.py` (16 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `cache_dir` | 35-56 | FC:49, FC:156, FC:204, FC:222, FC:249, FC:253 … (+20) | | | UNVERIFIED |
| `_cast` | 245-272 | C:601, C:609 | | | UNVERIFIED |
| `_plugin_config_path` | 275-280 | C:590 | | | UNVERIFIED |
| `_project_config_path` | 283-290 | C:591 | | | UNVERIFIED |
| `_valid_override` | 310-328 | C:334, C:362, C:602, C:610 | | | UNVERIFIED |
| `window_max_chars` | 331-336 | W:60, W:713, G:49, G:61, G:396 | | | UNVERIFIED |
| `_merge_json` | 339-369 | C:588, C:590, C:593 | | | UNVERIFIED |
| `_repo_cache_file` | 390-392 | C:433 | | | UNVERIFIED |
| `_remote_identity` | 395-414 | C:472 | | | UNVERIFIED |
| `_git_root_and_slug` | 417-485 | C:502, C:519, RCD:308 | | | UNVERIFIED |
| `_run` | 443-454 | W:157, W:171, W:176, W:184, W:185, C:456 … (+1) | | | UNVERIFIED |
| `resolve_bank` | 488-533 | MM:30, MM:51, W:60, W:1096, C:19, C:560 … (+5) | | | UNVERIFIED |
| `bank_url` | 536-551 | MM:30, MM:52, W:812, W:814, W:848, W:858 … (+14) | | | UNVERIFIED |
| `retain_bank_url` | 554-560 | FC:49, FC:74, W:60, W:1161, C:19, C:622 … (+6) | | | UNVERIFIED |
| `recall_bank_urls` | 563-577 | FC:49, FC:74, REC:44, REC:276, W:60, W:1036 … (+4) | | | UNVERIFIED |
| `load_config` | 580-628 | FC:49, FC:52, MM:30, MM:32, MM:39, REC:44 … (+27) | | | UNVERIFIED |

### G = `hooks/hindsight/lib/hindsight_retain_gate.py` (24 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `_bounded_dedup_query` | 197-205 | G:227 | | | UNVERIFIED |
| `dedup_query` | 208-229 | G:507 | | | UNVERIFIED |
| `_text_key` | 245-246 | G:314, G:329, G:381 | | | UNVERIFIED |
| `fetch_document_facts` | 249-279 | G:297 | | | UNVERIFIED |
| `complete_documents` | 282-345 | G:353, G:389 | | | UNVERIFIED |
| `fetch_duplicate_candidates` | 348-389 | G:507 | | | UNVERIFIED |
| `gate_input` | 392-403 | G:512 | | | UNVERIFIED |
| `jev_score` | 439-446 | W:772, W:784, W:1045, G:181, G:617, G:625 | | | UNVERIFIED |
| `ask_jev` | 449-487 | G:611, G:615 | | | UNVERIFIED |
| `evaluate_retain` | 490-627 | W:67, W:1035 | | | UNVERIFIED |
| `claims_content` | 637-639 | G:646 | | | UNVERIFIED |
| `guided_content` | 642-646 | W:68, W:1136, G:23, G:168 | | | UNVERIFIED |
| `retain_pending_dir` | 667-670 | G:735, G:757 | | | UNVERIFIED |
| `retain_consent_decision` | 673-683 | G:759 | | | UNVERIFIED |
| `retain_consent_context` | 686-692 | G:758 | | | UNVERIFIED |
| `retain_context_from_transcript` | 698-708 | W:1169, G:776 | | | UNVERIFIED |
| `fallback_context` | 711-725 | G:28, G:780 | | | UNVERIFIED |
| `save_retain_pending` | 728-739 | W:73, W:1179, G:805 | | | UNVERIFIED |
| `handle_retain_consent` | 742-826 | W:9, W:70, W:1104, W:1173, W:1235, W:1357 … (+5) | | | UNVERIFIED |
| `invalidate_pending_dir` | 837-839 | W:71, W:897, W:925, G:849, G:888, G:907 | | | UNVERIFIED |
| `save_invalidate_pending` | 842-853 | W:72, W:829, W:905, W:945 | | | UNVERIFIED |
| `invalidate_consent_decision` | 856-865 | G:887 | | | UNVERIFIED |
| `invalidate_memory` | 868-877 | W:1637, G:833, G:901 | | | UNVERIFIED |
| `handle_invalidate_consent` | 880-916 | W:69, W:821, W:884, W:1432, W:1628, W:1748 … (+1) | | | UNVERIFIED |

### F = `hooks/hindsight/lib/hindsight_recall_filter.py` (14 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `result_score` | 80-87 | F:173 | | | UNVERIFIED |
| `classifier_input` | 90-97 | F:193 | | | UNVERIFIED |
| `read_with_deadline` | 100-114 | REC:51, REC:291, F:155, RCD:289, G:56, G:68 … (+1) | | | UNVERIFIED |
| `api_json` | 117-157 | F:166, G:54, G:66, G:495 | | | UNVERIFIED |
| `route_results` | 160-252 | REC:52, REC:337 | | | UNVERIFIED |
| `_normalize_prompt` | 255-258 | F:266 | | | UNVERIFIED |
| `_consent_decision` | 261-285 | F:290, G:53, G:65, G:675, G:676, G:858 | | | UNVERIFIED |
| `consent_decision` | 288-297 | REC:48, REC:246 | | | UNVERIFIED |
| `_pending_path` | 300-304 | F:355, F:401, F:434 | | | UNVERIFIED |
| `_secure_directory` | 307-318 | F:359 | | | UNVERIFIED |
| `_sweep_stale` | 327-345 | F:362 | | | UNVERIFIED |
| `save_pending` | 348-391 | REC:53, REC:400, F:331, G:57, G:69, G:734 … (+2) | | | UNVERIFIED |
| `consume_pending` | 394-423 | REC:49, REC:248, W:63, W:897, W:924, G:55 … (+4) | | | UNVERIFIED |
| `discard_pending_if_present` | 426-452 | REC:50, REC:182, REC:258 | | | UNVERIFIED |

### MB = `hooks/hindsight/lib/hindsight_multibank.py` (7 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `fetch_bank_results` | 34-49 | C:543, MB:61, G:50, G:62, G:380 | | | UNVERIFIED |
| `fan_out_recall` | 52-71 | MB:5, MB:169 | | | UNVERIFIED |
| `_work` | 60-61 | MB:64 | | | UNVERIFIED |
| `dedup_results` | 74-88 | MB:7, MB:170 | | | UNVERIFIED |
| `interleave` | 91-108 | C:102, MB:13, MB:122, MB:162, MB:209, MB:210 | | | UNVERIFIED |
| `global_rerank` | 111-155 | MB:8, MB:194 | | | UNVERIFIED |
| `multi_recall` | 158-210 | REC:46, REC:297, C:106, C:150, MB:183 | | | UNVERIFIED |

### RL = `hooks/hindsight/lib/hindsight_recall_lib.py` (5 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `strip_memory_block` | 26-29 | MM:127, W:64, W:489, W:654, RL:3, RL:55 … (+5) | | | UNVERIFIED |
| `_iter_transcript_tail` | 32-46 | RL:72 | | | UNVERIFIED |
| `_record_text` | 49-62 | RL:73 | | | UNVERIFIED |
| `last_assistant_text` | 65-76 | W:64, W:1169, W:1561, RL:4, RCD:56, RCD:195 … (+4) | | | UNVERIFIED |
| `build_recall_payload` | 84-122 | REC:55, REC:277, RL:5 | | | UNVERIFIED |

### S = `hooks/hindsight/lib/hindsight_secrets.py` (0 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|

### RCD = `hooks/hindsight/lib/hindsight_recorder.py` (26 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `start` | 68-107 | FC:48, MM:29, REC:36, W:59, W:504, W:509 … (+7) | | | UNVERIFIED |
| `_state_paths` | 110-128 | RCD:81, RCD:386 | | | UNVERIFIED |
| `_snapshot` | 131-144 | RCD:81, RCD:386 | | | UNVERIFIED |
| `_read_state` | 147-157 | RCD:135, RCD:143 | | | UNVERIFIED |
| `_open_shared` | 160-182 | RCD:154, RCD:222 | | | UNVERIFIED |
| `_transcript_paths` | 185-190 | RCD:100 | | | UNVERIFIED |
| `_recording_open` | 193-216 | RCD:100, RCD:165 | | | UNVERIFIED |
| `open_` | 201-214 | RCD:216 | | | UNVERIFIED |
| `_tail` | 219-225 | RCD:209 | | | UNVERIFIED |
| `_decode` | 228-239 | RCD:79, RCD:155, RCD:261, RCD:367 | | | UNVERIFIED |
| `_ms` | 242-243 | RCD:256, RCD:314, RCD:376 | | | UNVERIFIED |
| `_recording_urlopen` | 246-283 | RCD:101 | | | UNVERIFIED |
| `urlopen` | 247-281 | FC:114, MM:74, REC:289, W:1302, MB:45, MB:138 … (+13) | | | UNVERIFIED |
| `_tee_read` | 286-304 | RCD:280 | | | UNVERIFIED |
| `read` | 294-302 | FC:24, FC:27, FC:115, FC:167, FC:227, MM:75 … (+28) | | | UNVERIFIED |
| `_recording_check_output` | 307-331 | RCD:102 | | | UNVERIFIED |
| `check_output` | 311-329 | W:159, C:448, RCD:102, RCD:331 | | | UNVERIFIED |
| `_recording_exit` | 334-339 | RCD:104 | | | UNVERIFIED |
| `_exit` | 335-337 | RCD:339 | | | UNVERIFIED |
| `__init__` | 347-349 | W:1448 | | | UNVERIFIED |
| `write` | 351-354 | FC:167, FC:338, REC:325, W:970, DBG:60, RCD:352 … (+2) | | | UNVERIFIED |
| `__getattr__` | 356-357 | nessuno | | | UNVERIFIED |
| `_finish` | 360-401 | RCD:105 | | | UNVERIFIED |
| `_scrub` | 404-436 | RCD:397, RCD:424, RCD:432, RCD:435 | | | UNVERIFIED |
| `_write` | 439-447 | RCD:399 | | | UNVERIFIED |
| `_warn` | 450-454 | RCD:107, RCD:401 | | | UNVERIFIED |

### DBG = `hooks/hindsight/lib/hindsight_debug.py` (3 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `debug_enabled` | 26-27 | DBG:46 | | | UNVERIFIED |
| `_log_path` | 30-40 | DBG:52, tools/hindsight-check.sh:453 | | | UNVERIFIED |
| `debug_log` | 43-62 | FC:50, FC:56, FC:65, REC:45, REC:62, REC:135 … (+43) | | | UNVERIFIED |

### LCK = `hooks/hindsight/lib/hindsight_file_lock.py` (5 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `file_lock` | 11-80 | W:62, W:371, W:402, W:430, F:17, F:19 … (+3) | | | UNVERIFIED |
| `acquire` | 32-33 | LCK:15, LCK:44, LCK:61 | | | UNVERIFIED |
| `unlock` | 35-36 | LCK:48, LCK:63 | | | UNVERIFIED |
| `acquire` | 44-46 | LCK:15, LCK:32, LCK:61 | | | UNVERIFIED |
| `unlock` | 48-50 | LCK:35, LCK:63 | | | UNVERIFIED |
