# Inventario del legacy Hindsight (ICH-184)

Un solo inventario del percorso Hindsight di Trinity, con la colonna «destino»: serve al piano di
semplificazione e al passaggio alla mod `hindsight-mod`. Metodo: `PLAYBOOK.md` §6, «M0 — Evidence».

Radice: Trinity (`$TRINITY_PLUGIN_DIR`) al tag `legacy-baseline` (commit `2e58aaf`, 2026-10-17).
Path relativi a Trinity, righe del tag. Abbreviazioni come nell'allegato A di `PLAYBOOK.md`
(HJ = `hooks/hooks.json`, REC, W, FC, MM, EU, C, G, F, MB, RL, S, RCD, MISE).

## Stato del lavoro

| Parte | Contenuto | Stato |
|---|---|---|
| 1 | una riga per ogni file di `hooks/hindsight/` e per ogni hook Hindsight di HJ, con i chiamanti reali | fatta |
| 2a | elenco grezzo delle funzioni dei file che vanno nella mod (158), con righe e riferimenti per nome | fatta |
| 2b | chiamanti veri, codice morto, destino e proposta per ogni funzione: 158 VERIFIED; nessuna funzione morta; 72 PRESERVE, 77 REDESIGN, 8 REPLACE, 1 REMOVE (?); 26 di RCD «da decidere» | fatta |
| 3a | elenco grezzo delle chiavi di config (60) e delle variabili d'ambiente, con regole del caricamento | fatta |
| 3b | chiamanti veri, destino e proposta per ogni chiave e variabile: 60 chiavi e 19 variabili VERIFIED; nessuna chiave senza lettori; 9 chiavi solo fuori dagli hook; `api_url` «da decidere» | fatta |
| 4a | allegato A riverificato al tag sui file cambiati dopo `df0b7f6` (EU, MM, HJ, `inject-core-behavior.sh`) | fatta |
| 4b | comportamenti: allegato A riverificato al tag sugli altri file, più quelli elencati nella issue (knowledge pages, multi-bank, failcheck, consenso ai medium, risposta `context: …`, ritiro, `turn_incomplete`, `document_id` stabile, regole manuali di `inject-core-behavior.sh`): 221 righe, 216 VERIFIED (9 con righe nuove; 2 solo in parte: un'inferenza in A.1 e il lato server del bank creato al primo retain), 1 WRONG (A.12, incongruenza 1), 4 UNVERIFIED (file fuori dal repo) | fatta |
| 5a | codice morto con `vulture`: 17 segnalazioni, nessuna confermata | fatta |
| 5b | copertura (`coverage`) e test: 271 test, 1 fallito per un limite della copia, 1 saltato; copertura 70-100% sui file Python che vanno nella mod; REC, FC e MM non misurabili | fatta |
| 6 | rapporto con i punti che richiedono una decisione dell'utente: 13 punti, sezione «Rapporto» qui sotto | fatta |
| Gate A | matrice approvata con l'utente (ICH-190): 157 PRESERVE, 81 REDESIGN, 22 REPLACE, 27 REMOVE, nessuna EVOLVE; 18 righe ancora aperte. Dopo le ADR di ICH-192 (2026-10-23): 157 PRESERVE, 71 REDESIGN, 19 REPLACE, 40 REMOVE; 4 righe ancora aperte; sezione «Matrice approvata» | fatta |

## Rapporto (parte 6): punti che richiedono una decisione dell'utente

Sintesi delle parti 1-5. Ogni punto ha i fatti con le righe al tag e una proposta. Le proposte non
sono decisioni: le approva l'utente (gate di uscita di M1); quelle che cambiano la logica servono un'ADR.

| # | Punto | Fatti al tag | Proposta |
|---|---|---|---|
| 1 | legacy spento | CFG:10-11: `recall_enabled` e `retain_enabled` a `false` (Trinity `76c064d`, 2026-10-16); restano attivi ensure-up, mm-inject, failcheck, regole manuali (A.11) | la baseline di ICH-186 dice con quali flag misura; se serve il legacy acceso, accenderlo solo nella copia della baseline |
| 2 | destino del recorder (RCD) | 26 funzioni, nessuna morta; parte solo con `HINDSIGHT_RECORD=1`, che nessun file del plugin imposta; usa monkeypatch di `urllib`, `subprocess`, `sys.exit` e `sys.stdout` | resta fuori, in Python, finché gira il legacy; la mod ha una sua registrazione (il monkeypatch non ha un equivalente in TypeScript) |
| 3 | chiamate LLM con schema JSON strict | `api_json` (F:117-157) per filtro e gate, `ask_jev` (G:414-487) per Jev; `$.model.complete` non accetta uno schema | candidato EVOLVE per il gate: Haiku (`claude-haiku-5-5`, effort `low`) via `$.model.complete`, con lo schema scritto nel prompt e la risposta validata dalla mod (benchmark ICH-170: 72,2% contro 54,9% di Luna su 117 finestre); ripiego PRESERVE: `fetch` su OpenAI e TypeSafe con le stesse chiavi. Per filtro e Jev la scelta va fatta nell'ADR. Decide l'ADR di ICH-192, dopo la controprova su `jev2`; la soglia Jev (0,47) si ricalibra se cambia il modello |
| 4 | blocco outbox e processo staccato | 9 funzioni di W (`_spawn_deferred`, `run_deferred`, `_write_outbox`, `_read_outbox`, …) esistono solo per il processo `--deferred` (W:1388-1427, 1767-1797) | decisione di design di M1: se la mod valuta il gate senza processo staccato, il blocco passa a REMOVE (ADR sul meccanismo, logica invariata) |
| 5 | benchmark che importano i moduli Python | `benchmark/hindsight_retain_gate_bench.py`:73-88, `retain_gate_jev_bench.py`:50, `hindsight_recall_result_filter_bench.py`:28 importano G, F e W | i file Python restano finché servono ai benchmark (destino «nella mod e resta fuori»); in alternativa i benchmark si ricostruiscono sulla mod |
| 6 | `inject-core-behavior.sh` | legge i flag con una regex riga per riga (:24, 27-28, 43, 45); con un JSON rotto C ignora il file (C:350-354), lo script no | lo script resta fuori com'è, con la sua regex; la lettura dei flag si rivede al passaggio alla mod, quando i flag passano alla sua config; ICH-174 si chiude |
| 7 | `api_url` e variabili solo per i test | `api_url` non la imposta nessuna fonte in produzione; `HS_*_DIR`, `HS_CONFIG_FILE`, `HINDSIGHT_API_URL`, `API_URL` le impostano solo i test; `API_URL` (W:1161) ha un nome generico che dirotterebbe le scritture | la mod non porta né il ramo di compatibilità di `api_url` né le variabili dei test; i test della mod usano la sua config |
| 8 | ramo irraggiungibile | `evaluate` si chiama sempre con `mode="deferred"` (W:1332, 1848): il ramo `mode != "deferred"` di `ask_invalidation` (W:825-827) non gira | non portarlo; nessun cambio di comportamento, quindi niente ADR |
| 9 | chiavi senza effetto | `retain_max_files` e `retain_max_cmds` (W:694-695) contano solo con `retain_tool_calls` a true, e in CFG è false | portarle comunque (PRESERVE): costano poco e tengono la stessa logica |
| 10 | copertura | 271 test; copertura 70-100% sui file Python che vanno nella mod; REC, FC e MM non misurabili (Python dallo stdin); nessuna registrazione golden (A.12) | le spec della mod descrivono REC, FC e MM dal codice; la parità si prova con le registrazioni di M1 |
| 11 | correzioni all'allegato A di `PLAYBOOK.md` | una affermazione sbagliata (A.12, incongruenza 1) e imprecisioni minori nelle «Note» della parte 4b (A.1, A.4, A.8, A.9, A.10, A.12) | una PR a parte corregge l'allegato A con i dati di questo inventario |
| 12 | stringa vecchia in Trinity | `commands/dream.md`:181 dice «reranker effettivo: voyage/rerank-2.5»; il server usa `voyage/rerank-3` (MISE:168) | correzione in Trinity, fuori da questo repo (il loop non cambia Trinity) |
| 13 | percorso dell'inventario | il loop ha scelto `doc/inventario-legacy.md` | confermare o indicare un altro percorso |

### Decisioni dell'utente (2026-10-21)

- **Approvati come proposti:** 2, 5, 7, 8, 9, 10, 11 e 12. Al 2026-10-21 `commands/dream.md`:181 dice ancora `voyage/rerank-2.5`: la correzione in Trinity è ancora da fare.
- **3:** la proposta è cambiata. Il modello del gate non si sceglie qui: Haiku via `$.model.complete` è il candidato, `fetch` su Luna è il ripiego, e decide l'ADR di ICH-192. Con `fetch` non si raggiunge Haiku, perché serve una chiave API Anthropic, che le decisioni del progetto escludono. Le righe di `api_json` e `ask_jev` in parte 2b restano `PRESERVE` come ripiego.
- **3, aggiornamento del 2026-10-23 (ADR 0014, dopo il benchmark di ICH-194):** il gate resta su luna con `fetch` e la soglia di Jev 0.49; il filtro del recall passa ad Haiku via API Anthropic con `fetch`. L'utente accetta la chiave API Anthropic, solo per il filtro.
- **6:** lo script `inject-core-behavior.sh` resta com'è. La lettura dei flag si rivede al passaggio alla mod. ICH-174 si chiude con il merge di questa PR.
- **13:** confermato `doc/inventario-legacy.md`.
- **Rinviati:** 1 a ICH-186 (flag della baseline) e 4 a M1 (ADR sul meccanismo del gate).

La matrice PRESERVE/REDESIGN/REPLACE/REMOVE/EVOLVE è approvata in ICH-190: sezione «Matrice approvata» qui sotto.

## Matrice approvata (Gate A, ICH-190)

L'utente l'ha approvata il 2026-10-21. L'utente ha deciso i comportamenti e le scelte, con domande una
alla volta. L'agente ha applicato le decisioni alle righe con la regola qui sotto. Da questa data la
colonna «Proposta» di ogni tabella contiene la decisione approvata, e «(?)» segna solo le righe ancora
aperte (elenco in fondo). Le celle cambiate (120 righe, 183 celle) le ha scritte uno script da una
mappa, con un controllo del nome e della classe di partenza per ogni riga.

### Regola

La mod tiene la logica del legacy e cambia i meccanismi (opzione B, riga per riga):

- PRESERVE per la logica: finestre, gate, Jev, contraddizioni, selezione del recall, soglie, timeout, payload, testi;
- REDESIGN o REPLACE per i meccanismi: processi staccati, outbox, file di pending e lock, consenso in chat, debug nel contesto, lettura della config;
- REMOVE per ciò che serve solo ai meccanismi tolti o solo ai test.

### Decisioni dell'utente nel QA

- **Retain:** stessa logica di oggi (4 turni ogni 3 prompt, 1 turno in comune, 10.000 caratteri). La mod valuta a fine turno e tiene lo stato in `$.store`.
- **Consenso:** sempre con i bottoni Sì / No, mai in chat, in tutti i casi: salvataggio, ritiro, memorie medium del recall. Senza interfaccia (`claude -p`, subagenti) la domanda salta e la mod non salva niente (spike ICH-191, domanda 6).
- **Casi del consenso:** un config per tipo di memoria. I default rifanno il comportamento di oggi:

  ```jsonc
  {
    "recall": { "high": "use", "medium": "ask" },       // high: use | ask; medium: ask | use | drop
    "retain": { "sure": "save", "uncertain": "ask" },   // sure: save | ask; uncertain: ask | drop
    "invalidate": { "contradicted": "ask" }             // ask | keep
  }
  ```

  `ask` apre il pannello con Sì / No. «Incerto» vuol dire gate incerto oppure context mancante. Le memorie low cadono sempre; con almeno una high le medium cadono, come oggi. `keep` lascia valida la memoria vecchia, senza domanda. Mancano apposta due valori: salvare un incerto senza chiedere e ritirare senza chiedere.
- **Interfaccia:** pannello laterale con il contenuto (memorie da usare, salvare o ritirare) e sotto i bottoni Sì / No. Sotto le 144 colonne la mod usa la fascia sopra il prompt, con l'inizio della memoria, Sì / No e «Apri il pannello». La fascia di us-01 D1 resta come ripiego. Dal 2026-10-23 (ADR 0007 e 0008): la fascia vale solo per salvataggio e ritiro, sotto 144 colonne o sotto 110 dopo la prima apertura della persona; la domanda del recall va sempre nel pannello.
- **Durata della domanda:** la domanda del recall vale fino al prompt dopo (cambiata il 2026-10-23: trattiene il prompt fino al clic, al massimo 60 s, ADR 0007). Le domande di salvataggio e ritiro restano aperte finché l'utente risponde, anche dopo altri prompt, in fila («1 di 3»). A fine sessione le domande senza risposta si scartano, senza TTL di 900 s. Avvisi: riga di stato «Hindsight: N domande aperte»; con `/exit` la mod ferma l'uscita e apre il pannello «Se esci, vengono scartate» (provato nello spike ICH-191, §7); dopo Ctrl+C, terminale chiuso o crash, avviso alla sessione dopo.
- **Debug:** stessi dati, nel pannello di debug e non nel contesto.
- **Config della mod:** la mod non legge il `hindsight.config.json` di Trinity. Ha un config globale in `/config` più un file di override per progetto (nome nella spec), con lo stesso paletto di `PROJECT_BLOCKED_KEYS`. Niente override dall'ambiente (`HS_CFG_*` e nomi legacy). I default sono i valori effettivi di oggi: `DEFAULTS` più il file di Trinity, che cambia 20 chiavi su 60.
- **Diagnostica:** `HS_RETAIN_FORCE` e `HS_OPENAI_URL` non passano nella mod.
- **Strumenti:** entrano nella mod dopo il retain, uno alla volta e ognuno con il suo interruttore: i comandi `promote`, `reflect` e `dream`; mission, mental model e knowledge pages; export e import; la diagnostica di `hindsight-check.sh`; i tool MCP al posto dello shim (`mcp__hindsight-mod__<nome>`); i benchmark, come script sul core della mod. Restano fuori il server Hindsight, il backup notturno, il restore e il tunnel SSH. Fino al loro passaggio gli strumenti di oggi restano in Trinity. All'ADR del modello del gate serve subito un benchmark: si usa quello Python di oggi. Cambiano «G1 ridotto» e «Infrastruttura fuori» (`PLAYBOOK.md` §1).
- **Nome della mod:** `hindsight-mod`, come il progetto. Le istruzioni con i nomi nuovi dei tool cambiano al passaggio dei tool, in Trinity: `core-behavior.md`, `skills/hindsight/SKILL.md`, `README.md`, `commands/promote.md`.

### Righe decise dai 13 punti del rapporto

- **Punto 2:** RCD (26 funzioni), `lib/hindsight_recorder.py`, `test_hindsight_recorder.py` e `HINDSIGHT_RECORD` diventano PRESERVE fuori dalla mod. Decadono le 5 REPLACE (?) e la REMOVE (?) di RCD.
- **Punto 3:** `api_json` e `ask_jev` restano PRESERVE come ripiego.
- **Punto 5:** i benchmark tengono i moduli Python finché serve; `test_hindsight_retain_gate_bench.py` si toglie con loro.
- **Punto 6:** `inject-core-behavior.sh` e `test_inject_core_behavior.py` restano fuori com'è.
- **Punto 7:** `api_url` e le 8 variabili dei test diventano REMOVE nella mod.
- **Punto 8:** il ramo `mode != "deferred"` di `ask_invalidation` non passa.
- **Punto 9:** `retain_max_files` e `retain_max_cmds` restano PRESERVE.

### Correzioni alle proposte della parte 2b

- **`read_with_deadline`:** il sostituto proposto, «timeout nativo di `fetch`», non esiste: `$.http.fetch` non ha timeout né `signal` (30 s fissi, `PLAYBOOK.md` §13).
- **`CLAUDE_PROJECT_DIR`:** il sostituto proposto, «cwd dell'evento», perdeva la config di progetto dopo un `cd`. Oggi la config di progetto usa solo `CLAUDE_PROJECT_DIR` (C:285-290), mentre il bank usa prima il `cwd` dell'evento (C:501).
- **Consenso in chat:** 11 funzioni di F, G, W e RL erano PRESERVE, ma servono solo al canale in chat che us-01 toglie (obiettivo 4).

### Conteggi

Classe = prima parola della colonna «Proposta».

| Gruppo | Righe | PRESERVE | REDESIGN | REPLACE | REMOVE |
|---|---|---|---|---|---|
| Hook di HJ | 5 | 2 | 3 | 0 | 0 |
| File di `hooks/hindsight/` | 35 | 15 | 18 | 1 | 1 |
| Test | 9 | 3 | 0 | 0 | 6 |
| Documentazione | 1 | 0 | 0 | 0 | 1 |
| Funzioni | 158 | 82 | 44 | 12 | 20 |
| Chiavi di config | 60 | 53 | 2 | 2 | 3 |
| Variabili d'ambiente | 19 | 3 | 3 | 3 | 10 |
| **Totale** | **287** | **158** | **70** | **18** | **41** |

Nessuna riga EVOLVE. Le righe del rapporto (13) non contano: sono i punti già decisi.

### REPLACE e REMOVE

Per ogni riga: motivo, comportamento tolto, sostituto e test coinvolti (Gate A). Le righe con gli stessi quattro campi stanno insieme. I test sono quelli del legacy al tag che fissano il comportamento tolto; nella mod i comportamenti passano nelle spec.

| Righe | Decisione | Motivo | Comportamento tolto | Sostituto | Test coinvolti |
|---|---|---|---|---|---|
| W `parse_hook`; `HOOK_INPUT` | REPLACE | la mod riceve l'evento come oggetto, senza stdin né processi figli | stdin copiato in `HOOK_INPUT` (REC:17, FC:27) e passato al figlio `--deferred`; un JSON non valido diventa `{}` (W:136-140) | evento dell'handler della mod (`classic.UserPromptSubmit`, `prompt.submit`, `turn.complete`) | `test_hindsight_retain_gate.py`: `WorkerGateTests` (`setUp`, `test_evaluate_deferred_evaluates_hook_input`, `test_evaluate_deferred_swallows_exceptions`, `test_main_deferred_writes_outbox_only_with_output`); `test_hindsight_recorder.py`: `RecorderTests` (`setUp` e 3 test); `test_hindsight_recall_hook.py`: `test_recorder_keeps_output_and_records_recall_and_worker`; `test_hindsight_check_migrated.py`: `RetainWiringTests.test_worker_integrates_gate_and_deferred_evaluation` |
| F `read_with_deadline` | REPLACE | la mod usa `$.http.fetch`, che non ha timeout né `signal` | lettura a blocchi con scadenza totale e timeout del socket per blocco (F:100-114) | `Promise.race` tra `$.http.fetch` e `$.clock.sleep`; la richiesta non si annulla e può restare aperta fino a 30 s | `test_hindsight_recall_filter.py`: `DeadlineTests.test_read_deadline_stops_slow_stream`; `test_hindsight_recorder.py`: `test_read_with_deadline_still_enforced`; `test_hindsight_retain_gate.py`: `JevResponse` (risposta finta di Jev) |
| MB `_work` (con `fan_out_recall`, REDESIGN) | REPLACE | nella mod non ci sono thread | un thread daemon per bank con `join(timeout + 1)` in fila (MB:60-70) | `Promise.allSettled` sulle richieste per bank, ognuna in gara con la scadenza; restano l'ordine dei bank, il taglio `per_bank` e il bank in ritardo vuoto | nessuno diretto; tramite `multi_recall`: `test_hindsight_check_migrated.py`: `MultiBankLibTests` (3 test), `RecallHookWiringTests.test_recall_hook_integrates_multibank_fanout` |
| `recall_debug_in_context`; `retain_debug_in_context`; W `gate_debug_output` | REPLACE | il debug nel contesto sporca il contesto del modello (decisione dell'utente) | con la chiave a true: intestazione «## Hindsight recall debug» e stesso blocco in `systemMessage` (REC:204-238); blocco «retain debug» in `systemMessage` e `additionalContext` (W:760-806) | pannello di debug della mod (Inspector, ICH-165), con gli stessi dati; `gate_debug_context` e i testi di `emit_context` restano come contenuto | `test_hindsight_retain_gate.py`: `GateConfigTests.test_defaults_and_override_validation`, `WorkerGateTests` (`test_retain_debug_emits_summary`, `test_jev_rejected_saves_nothing`, `test_jev_error_debug_block_shows_latency`, `test_gate_error_debug_still_emits_notice`); `test_hindsight_check_migrated.py`: `PostRecallFilterTests.test_filter_config_complete_with_threshold`, `RetainGateConfigTests.test_runtime_gate_config_valid` |
| C `_plugin_config_path` | REPLACE | la mod non legge il `hindsight.config.json` di Trinity (decisione dell'utente) | config del plugin letta da `<plugin_root>/hindsight.config.json` (C:275-280) | config della mod in `/config` (`userConfig`), con default = valori effettivi di oggi | nessuno diretto; la lettura dei file la provano i test di `load_config` in `test_hindsight_check_migrated.py` (`CentralConfigTests`, `RecallTypesConfigTests`, `MultiBankConfigTests`) |
| F `_normalize_prompt`, `_consent_decision`, `consent_decision`; G `retain_consent_decision`, `invalidate_consent_decision` | REPLACE | il consenso passa sempre dai bottoni, mai dalla chat (decisione dell'utente; us-01 D1, obiettivo 4) | lettura della risposta scritta nel prompt successivo («sì», «ok», «va bene», «procedi», «salvala» e simili; «no») per recall, salvataggio e ritiro (F:255-297, G:673-683, G:856-865) | bottoni Sì / No: per il recall sempre nel pannello; per salvataggio e ritiro nel pannello o, sotto la soglia del pannello (144 colonne, 110 dopo la prima apertura), nella fascia (ADR 0007 e 0008) | `test_hindsight_recall_filter.py`: `ConsentTests` (3 test); `test_hindsight_retain_gate.py`: `ConsentTests.test_consent_vocabulary`, `ConsentTests.test_context_reply_grammar` |
| G `retain_consent_context` | REPLACE | come sopra | risposta `context: <testo>` nel prompt, anche dopo «sì,» (G:655-664, G:686-692) | campo modificabile del pannello, precompilato con il context del gate, poi con la proposta del modello, poi con la riga di ripiego (ADR 0020; `spec/retain/spec.md` §12-§13) | `test_hindsight_retain_gate.py`: `ConsentTests.test_context_reply_grammar` |
| LCK `acquire` e `unlock`, POSIX e Windows | REMOVE | la mod non usa `fcntl` né `msvcrt`; `$.fs` non è atomico e `$.store` non ha compare-and-set (spike ICH-191) | lock del sistema operativo su file (LCK:32-50) | nessun lock: una chiave di `$.store` per sessione o per domanda; `file_lock` passa a REPLACE con le scritture in serie dentro la sessione (ADR 0011) | `test_hindsight_recall_filter.py`: `PendingTests.test_lock_timeout_fails_closed` (tramite `file_lock`) |
| W `retain_outbox_dir`, `_remove_quiet`, `outbox_path`, `_write_outbox`, `_read_outbox`, `_strip_marker`, `_spawn_deferred`, `PromptRetain.gate_output`, `run_deferred` | REMOVE | nella mod il gate gira a `turn.complete` nel processo di Claude Code, senza processo staccato (ADR 0010) | processo `--deferred` lanciato a ogni prompt (W:1388-1427, 1767-1797), esito scritto nell'outbox e fuso nella risposta del recall entro 3 s o al prompt dopo (REC:98-105, 147-167; W:1469-1540) | esito del gate nello stato di `$.store` (ADR 0011) e domanda nel pannello a fine turno; i testi dell'esito passano nella spec | `test_hindsight_retain_gate.py`: `WorkerGateTests` (`test_main_deferred_writes_outbox_only_with_output`, `test_outbox_path_stays_inside_outbox_dir`, `test_gate_output_returns_when_process_exits_without_outbox`, `test_retain_at_prompt_deadline_passed_carries_over_without_marker`, `test_retain_at_prompt_pickup_without_question_runs_consent_and_launches`, `test_retain_at_prompt_pickup_with_question_skips_consent_and_holds_launch`), `InvalidationTests.test_running_gate_delays_invalidation`; `test_hindsight_recall_hook.py`: `HookE2ETests` (`test_deferred_gate_runs_in_parallel_with_recall`, `test_slow_gate_does_not_stall_prompt_and_is_picked_up_next_prompt`); `test_hindsight_check_migrated.py`: `RetainWiringTests.test_worker_integrates_gate_and_deferred_evaluation` |
| `CLAUDE_PROJECT_DIR` | REPLACE | la mod non gira come processo di hook, quindi non riceve la variabile | lettura della variabile per la config di progetto (C:285-290) e come ripiego del `cwd` del bank (C:501) | radice del progetto dalla piattaforma (`(await $.session.repo())?.root`, fuori da git `$.session.root()`, ADR 0005; all'avvio `root()` vale `CLAUDE_PROJECT_DIR`, spike ICH-191 §7); il bank resta sul `cwd` dell'evento | `test_hindsight_check_migrated.py`: `CentralConfigTests.test_project_config_trust_boundary`; `test_hindsight_mm_inject.py`: `MmInjectTests.setUp` |
| `XDG_CACHE_HOME` | REPLACE | la mod tiene stato e cache in `$.store` | cartella base `$XDG_CACHE_HOME/trinity`, ripiego `~/.cache/trinity`, creata con permessi 0700 (C:35-56) | `$.store` della mod (`~/.claude/plugins/store/`); il file dello store ha permessi `0600` e la cartella `0700` (spike ICH-191 §7); `hs-python.sh` continua a leggere la variabile in Trinity | quasi tutti i test end-to-end la puntano a una cartella temporanea: `test_hindsight_recall_hook.py` (`HookE2ETests.run_hook`), `test_hindsight_retain_gate.py` (`setUpModule`), `test_hindsight_mm_inject.py` (`setUp`), `test_hindsight_recorder.py`, `test_hindsight_check_migrated.py` (`setUpModule`) |
| `mcp/hindsight-mcp-shim.sh` | REPLACE | i tool MCP li fornisce la mod (decisione dell'utente) | registrazione MCP a scope user con `mcp-remote` verso `127.0.0.1:8888/mcp/<bank>/`, con il bank del progetto e un'attesa del server fino a 20 s (shim:58-92) | tool registrati dalla mod (`$.tool.register`), con nome `mcp__hindsight-mod__<nome>`; le istruzioni in Trinity cambiano allo stesso passaggio | nessuno |
| `test_hindsight_retain_gate.py`, `test_hindsight_recall_hook.py`, `test_hindsight_recall_filter.py`, `test_hindsight_mm_inject.py` | REMOVE | provano il percorso hook, che si toglie al passaggio di ogni funzione; i comportamenti che fissano passano nelle spec (clean room) | nessun comportamento di produzione | test della mod (`bun test` sul core, `claude plugin test` sugli handler), scritti dalle spec | i file stessi: 153, 20, 16 e 5 test |
| `test_hindsight_check_migrated.py` (31 test su 34) | REMOVE | come sopra, classe per classe | nessun comportamento di produzione | test della mod | 23 test delle funzioni degli hook, al loro passaggio; gli 8 test di C, quando passano gli strumenti; restano i 3 `EnsureUpTests` |
| `test_hindsight_retain_gate_bench.py` | REMOVE | prova il benchmark Python, che passa nella mod dopo il retain (punto 5) | nessun comportamento di produzione | test del benchmark della mod | il file stesso: 20 test |
| `README.md` di `hooks/hindsight/` | REMOVE | descrive gli hook che si tolgono | nessuno | documentazione della mod | nessuno |
| REC `gate_output` (`_NoRetain`) | REMOVE | esiste solo perché REC carica il worker per path; nella mod recall e retain sono handler separati | oggetto a campi vuoti quando il worker non si carica (REC:106-120) | nessuno: la regola «il recall risponde anche senza retain» va nella spec del recall | nessun test diretto |
| W `_question_was_asked`; G `retain_context_from_transcript`; RL `_iter_transcript_tail`, `_record_text`, `last_assistant_text` | REMOVE | servono solo al canale in chat, che la mod non usa (us-01, obiettivo 4) | controllo che Claude abbia fatto la domanda nella risposta (W:1555-1564); lettura della `<PROPOSTA>` di context dal transcript (G:698-708, RL:32-76) | la domanda la mostra la mod nel pannello; il context lo propongono il gate o il pannello (spec); `strip_memory_block` resta PRESERVE e va applicata a ogni testo che può finire nel context | `test_hindsight_retain_gate.py`: `ConsentTests.test_positive_takes_proposal_from_transcript`, `ConsentTests.test_proposal_skips_placeholder_and_tool_only_records`; `test_positive_falls_back_to_repo_branch` prova `fallback_context`, che resta |
| C `_cast` | REMOVE | la mod non legge override dall'ambiente (decisione dell'utente); nessuno li imposta in produzione | override di ogni chiave con `HS_CFG_<CHIAVE>` e nomi legacy, con conversione e validazione (C:245-272, C:595-617) | `/config` e file di progetto della mod; mock nei test | `test_hindsight_recall_filter.py`: `ConfigTests.test_env_float_override_casts_or_falls_back`; `test_hindsight_check_migrated.py`: `CentralConfigTests.test_load_config_base_values_and_env_overrides`, `RecallTypesConfigTests.test_recall_types_default_and_env_override`; `test_hindsight_retain_gate.py`: `GateConfigTests` (2 test), `WindowContentTests.test_invalid_window_max_chars_falls_back_to_default`; `test_hindsight_mm_inject.py`; `test_hindsight_recall_hook.py` |
| `recall_pending_ttl` | REMOVE | la domanda del recall trattiene il prompt fino al clic, al massimo 60 s (decisione dell'utente del 2026-10-23) | scadenza dei medium in attesa dopo 900 s (REC:75, 248, 258) | attesa del clic in `prompt.submit`; INTENTIONAL CHANGE, ADR 0007 | `test_hindsight_recall_filter.py`: `ConfigTests.test_non_object_and_invalid_numeric_overrides_are_ignored`; `test_hindsight_check_migrated.py`: `PostRecallFilterTests.test_filter_config_complete_with_threshold` |
| `recall_pending_dir` | REMOVE | la mod tiene i pending in `$.store`, senza cartella | cartella dei pending configurabile, bloccata per i progetti (C:146, C:307) | chiavi in `$.store` | `test_hindsight_check_migrated.py`: `CentralConfigTests.test_project_config_trust_boundary`, `PostRecallFilterTests.test_filter_config_complete_with_threshold` |
| `api_url` | REMOVE | nessuna fonte la imposta in produzione; la mod non porta il ramo di compatibilità (punto 7) | URL esplicito del bank, che vince sul blocco `bank` (C:558, 568, 577; MM:43); resta in C finché lo usano gli strumenti | blocco `bank` della mod | `test_hindsight_check_migrated.py`: `CentralConfigTests` (2 test), `MultiBankConfigTests` (2 test); `test_hindsight_mm_inject.py`; `test_hindsight_recall_hook.py`: `save_retain_pending`, `test_retain_pending_post_failure_notifies_and_keeps_pending` |
| `HINDSIGHT_API_URL`, `HS_RETAIN_EVERY_N`, `HS_CONFIG_FILE`, `HS_INVALIDATE_PENDING_DIR`, `HS_RETAIN_PENDING_DIR`, `HS_RETAIN_OUTBOX_DIR`, `HS_RETAIN_STATE_DIR` | REMOVE | le impostano solo i test (punto 7) | override di URL, ritmo del retain, file di config e cartelle di stato (C:237-238, C:586; G:669-670, G:838-839; W:245-246, W:260-262) | config della mod e `$.store`, con i mock nei test | `test_hindsight_retain_gate.py`: `WorkerGateTests.setUp`, `ConsentTests.setUp`; `test_hindsight_recall_hook.py`: `HookE2ETests.run_hook`; `test_hindsight_recorder.py`; `test_hindsight_check_migrated.py`: `ThrottlingTests`, `MultiBankConfigTests`, `RecallTypesConfigTests`; `test_inject_core_behavior.py` (lo script resta fuori e continua a leggere `HS_CONFIG_FILE`) |
| `API_URL` | REMOVE | la impostano solo i test; con un nome così generico, una `API_URL` nella shell dirotterebbe le scritture (punto 7) | bank di scrittura dall'ambiente, che vince su `retain_bank_url` (W:1161) | `bank.retain_bank` della mod | `test_hindsight_recall_hook.py`: `HookE2ETests.run_hook`, `test_slow_gate_does_not_stall_prompt_and_is_picked_up_next_prompt`; `test_hindsight_retain_gate.py`: `WorkerGateTests.setUp` |
| `HS_RETAIN_FORCE` | REMOVE | la impostano solo i test e `hindsight-check.sh`; la diagnostica entra nella mod (decisione dell'utente) | valutazione a ogni prompt senza far avanzare il contatore (W:391-397, W:1020) | un'opzione del comando di diagnostica della mod che valuta subito, senza cambiare `retain_every_n_turns`; `retain_every_n_turns: 1` non basta, perché accorcia anche la finestra a 2 turni (W:1007-1009) | `test_hindsight_recall_hook.py`: `HookE2ETests.run_hook`; `test_hindsight_retain_gate.py`: `WorkerGateTests.setUp`, `test_force_env_bypasses_throttling_without_advancing_counter`; `test_hindsight_check_migrated.py`: `ThrottlingTests.test_should_retain_now_sequence_force_and_no_session` |
| `benchmark/retain_gate_jev_dataset.py` | REMOVE | `jev2` è già congelato e redatto in `fixtures/` (ICH-185); il costruttore ha percorsi del PC e passi manuali (ADR 0021) | costruzione del pool e ricostruzione di `windows.jsonl` dai transcript | nessuno: il benchmark `gate` legge `fixtures/jev2/` | nessuno |
| `HS_OPENAI_URL` | REMOVE | la impostano solo i test e `hindsight-check.sh` (decisione dell'utente) | URL di OpenAI sovrascrivibile (F:23), passato anche al figlio `--deferred` | mock di `http.fetch` nel kit di test della mod | `test_hindsight_recall_hook.py`: `HookE2ETests.run_hook`, `test_slow_gate_does_not_stall_prompt_and_is_picked_up_next_prompt` |

### INTENTIONAL CHANGE

Le ADR di ICH-192 (`docs/adr/`) ammettono tre cambiamenti di logica.

- **Durata delle domande (ADR 0007).** Righe: W `_consent_output`, `_invalidate_output`, `defer_invalidation` e `ask_deferred_invalidation`, G `handle_retain_consent` e `handle_invalidate_consent`, la chiave `recall_pending_ttl`.
  - **Oggi:** un prompt diverso da sì/no scarta la domanda, con un avviso (salvataggio W:1607-1623; ritiro G:892-897 e W:1662-1671); la domanda scade dopo 900 s (`RETAIN_PENDING_TTL`, G:649 e G:746). Il ritiro usa lo stesso TTL (G:881); anche i ritiri rinviati scadono: `defer_invalidation` salva `deferred_at` (W:889-917) e `ask_deferred_invalidation` scarta quelli più vecchi del TTL (W:933). Con sole memorie medium la domanda del recall arriva in chat e le memorie entrano con il prompt «sì» successivo.
  - **Con la mod:** la domanda di salvataggio e di ritiro resta aperta finché l'utente risponde; a fine sessione si scarta, con gli avvisi. La domanda del recall trattiene il prompt fino al clic, al massimo 60 s (decisione del 2026-10-23, che sostituisce «fino al prompt dopo»).
- **Valori non di default del config del consenso (ADR 0006):** cambiano la logica quando l'utente li sceglie.
- **Redazione dei segreti (ADR 0013):** riga `lib/hindsight_secrets.py`; la redazione si estende al dialogo del retain, al prompt del recall e al debug.
- **Chiavi di S3 da destra a sinistra (ADR 0035, 2026-12-07):** riga `lib/hindsight_secrets.py`; i pattern restano quelli di oggi, ma una chiave dentro il valore di un'altra non lascia più il suo valore in chiaro.
- **Rilettura prima del ritiro (ADR 0037, 2026-12-10):** riga `invalidate_memory`; la PATCH resta quella di oggi, ma la mod prima rilegge la memoria e salta quella cambiata, assente o già ritirata con un altro motivo; una lettura fallita vale come una PATCH fallita.
- **Ripristino REST nella riga del ritiro (ADR 0038, 2026-12-10):** riga W:1637; la riga «memoria ritirata» suggerisce `PATCH <bankUrl>/memories/<id codificato> con {"state":"valid"}`, che vale su ogni bank, al posto di `invalidate_memory con restore=true`, che agisce solo sul bank dello shim MCP.
- **Esiti dei comandi fuori dal retain (ADR 0031, 2026-11-28):** righe `_first_operand`, `_command_name`, `_command_names`, `command_outcome` e gli usi di `_clip` negli esiti; il contenuto non ha la sezione `## Command outcomes` e l'insieme largo di `lib/hindsight_secrets.py` non serve.
- **Test che fissano il comportamento di oggi:** `test_hindsight_retain_gate.py`: `ConsentTests.test_negative_and_new_prompt_discard`, `ConsentTests.test_discard_returns_preview`, `WorkerGateTests.test_retain_at_prompt_new_prompt_sets_notice`, `InvalidationTests.test_deferred_invalidation_expires_after_ttl`.

### Incertezze rimaste

Le righe con «(?)» erano 18; dopo le ADR di ICH-192 (2026-10-23) restavano 4 decisioni aperte; l'ADR 0014 ha chiuso `OPENAI_API_KEY` e `TYPESAFE_API_KEY` dopo il benchmark di ICH-194. Le ultime 2, nelle righe `load_transcript` e `retain_consent_context`, le ha chiuse la spec del retain il 2026-10-26 (ADR 0019 e 0020). Nessuna riga resta aperta: la ricerca di «(?)» trova solo la legenda, la riga storica della parte 2b in «Stato del lavoro» e le note storiche della parte 2b. Le ADR hanno chiuso la redazione dei segreti (ADR 0013), il blocco outbox (9 righe, REMOVE, ADR 0010) e i lock (4 righe, REMOVE; `file_lock` REPLACE, ADR 0011).

- **Prove del Gate A** (fermare `/exit`, attesa del clic in `prompt.submit`, pannello sotto le 144 colonne, fascia con blast-radius, prefisso dei comandi, `cwd` di `session.start`, permessi dello store): risposte nello spike ICH-191, `doc/spike-ich191.md` §3 e §7.
- **Sul PC:** la registrazione dello shim MCP (`mcp/hindsight-mcp-shim.sh`, stato UNVERIFIED sul PC).

## Regole delle colonne

- **Chiamanti reali:** contano solo HJ, `mise.toml`, unit systemd sulla VPS, comandi slash
  (`commands/*.md`) e altri script che girano. Documentazione e test non contano: quando compaiono,
  la cella lo dice.
- **Ricerca dei chiamanti:** `git grep` al tag sul nome del file e del modulo Python, più
  `commands/`, `skills/`, i JSON del plugin e `~/.config/systemd/user/` sulla VPS.
- **Destino e proposta:** dal 2026-10-21 sono le decisioni approvate (sezione «Matrice approvata»); «(?)» segna le righe ancora aperte.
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
| SessionStart · `""` | `hooks/bin/inject-core-behavior.sh` (regole manuali RECALL/RETAIN) | 5 s | resta fuori com'è (decisione del 2026-10-21) | PRESERVE | HJ:10-13 | VERIFIED |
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
| `hindsight-retain-worker.py` | 1856 | REC, che lo carica per path come modulo (`importlib`) e chiama `retain_at_prompt`; W poi rilancia sé stesso come processo staccato `--deferred <session_id>` | nella mod | REDESIGN | REC:124-131; `_spawn_deferred` in W:1388; caricato per path anche da `benchmark/hindsight_retain_gate_bench.py:88` (benchmark, non conta) | VERIFIED |
| `hindsight-failcheck.sh` | 356 | HJ (UserPromptSubmit) | nella mod | REDESIGN | HJ:56 | VERIFIED |
| `hindsight-mm-inject.sh` | 153 | HJ (SessionStart `startup`); `tools/hindsight-check.sh` (manuale) | nella mod | REDESIGN | HJ:25; `tools/hindsight-check.sh:371` | VERIFIED |
| `hindsight-ensure-up.sh` | 65 | HJ (SessionStart) | resta fuori: tunnel SSH (decisione del 2026-10-21) | PRESERVE | HJ:7 | VERIFIED |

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
| `lib/hindsight_secrets.py` | 59 | W, RCD; benchmark del gate | nella mod | PRESERVE: pattern di oggi dell'insieme stretto; la redazione si estende a dialogo, prompt del recall e debug (INTENTIONAL CHANGE, ADR 0013); le chiavi di S3 si leggono da destra a sinistra (INTENTIONAL CHANGE, ADR 0035); l'insieme largo `OUTCOME_SECRET_PATTERNS` è REMOVE (ADR 0031) | W:75; RCD:39,42; `benchmark/hindsight_retain_gate_bench.py:74` | VERIFIED |
| `lib/hindsight_recorder.py` | 454 | REC, FC, MM, solo con `HINDSIGHT_RECORD=1` | resta fuori, in Python, finché gira il legacy (punto 2); la mod avrà una sua registrazione | PRESERVE | REC:35-36; FC:47-48; MM:28-29 | VERIFIED |
| `lib/hs-python.sh` | 107 | REC, FC, MM; fuori dagli hook: shim MCP, `ops/` (mental-models, reflect, set-mission), `tools/hindsight-check.sh`, `hooks/dream/dream-report-lint.sh`, `scripts/bin/run-python.sh` | resta in Trinity: lo usano anche script fuori da Hindsight (`hooks/dream/dream-report-lint.sh`, `scripts/bin/run-python.sh`) | PRESERVE | REC:20; FC:30; MM:20; `mcp/hindsight-mcp-shim.sh:61`; `ops/hindsight-mental-models.sh:19`; `ops/hindsight-reflect.sh:13`; `ops/hindsight-set-mission.sh:23`; `tools/hindsight-check.sh:236`; `hooks/dream/dream-report-lint.sh:12`; `scripts/bin/run-python.sh:14` | VERIFIED |

### `mcp/`, `ops/`, `tools/`

| Elemento | Righe | Chiamanti reali | Destino | Proposta | Prova | Stato |
|---|---|---|---|---|---|---|
| `mcp/hindsight-mcp-shim.sh` | 92 | registrazione MCP a scope user in `~/.claude.json`, fuori da Trinity (sulla VPS: 1 occorrenza) | nella mod dopo il retain: tool `mcp__hindsight-mod__*` (decisione del 2026-10-21); fino ad allora resta | REPLACE: tool registrati dalla mod | doc in `skills/hindsight/SKILL.md:336` (non conta) | VERIFIED sulla VPS; sul PC UNVERIFIED |
| `ops/hindsight-promote.py` | 367 | comando `/trinity:promote` | nella mod dopo il retain, come comando (decisione del 2026-10-21); fino ad allora resta | REDESIGN | `commands/promote.md:18` | VERIFIED |
| `ops/hindsight-reflect.sh` | 49 | comando `/trinity:reflect` | nella mod dopo il retain, come comando (decisione del 2026-10-21); fino ad allora resta | REDESIGN | `commands/reflect.md:48` | VERIFIED |
| `ops/hindsight-mental-models.sh` | 192 | comando `/trinity:dream`; `tools/hindsight-check.sh` (manuale) | nella mod dopo il retain, come comando (decisione del 2026-10-21); fino ad allora resta | REDESIGN | `commands/dream.md:268`; `tools/hindsight-check.sh:327,334` | VERIFIED |
| `ops/hindsight-set-mission.sh` | 61 | nessun chiamante automatico; `tools/hindsight-check.sh` lo suggerisce in un messaggio | nella mod dopo il retain, come comando (decisione del 2026-10-21); fino ad allora resta | REDESIGN | `tools/hindsight-check.sh:264` | VERIFIED |
| `tools/hindsight-check.sh` | 495 | nessun chiamante automatico: diagnostica manuale | nella mod dopo il retain, come comando di diagnostica (decisione del 2026-10-21); fino ad allora resta | REDESIGN | doc in `skills/hindsight/README.md:179` (non conta) | VERIFIED |
| `tools/hindsight_export.py` | 261 | nessun chiamante automatico: procedura manuale di cambio modello | nella mod dopo il retain, come comando (decisione del 2026-10-21); fino ad allora resta | REDESIGN | commento in MISE:118 (non conta) | VERIFIED |
| `tools/hindsight_import.py` | 177 | nessun chiamante automatico: procedura manuale di cambio modello | nella mod dopo il retain, come comando (decisione del 2026-10-21); fino ad allora resta | REDESIGN | commento in MISE:119 (non conta) | VERIFIED |
| `tools/hs-db-dump.sh` | 65 | task mise `db-dump`, lanciato da `hindsight-backup.service` (timer `hindsight-backup.timer`) sulla VPS | resta fuori: gira sulla VPS anche senza sessioni (decisione del 2026-10-21) | PRESERVE | MISE:281-284; `~/.config/systemd/user/hindsight-backup.service` (`mise … run db-dump`) | VERIFIED |
| `tools/hs-db-restore.sh` | 284 | task mise `db-restore`, manuale | resta fuori: ferma il server (decisione del 2026-10-21) | PRESERVE | MISE:286-289 | VERIFIED |
| `tools/hs-db-lib.sh` | 97 | `tools/hs-db-dump.sh`, `tools/hs-db-restore.sh` | resta fuori, con dump e restore | PRESERVE | `tools/hs-db-dump.sh:14`; `tools/hs-db-restore.sh:21` | VERIFIED |

### `benchmark/`

Nessun benchmark ha un chiamante automatico. Tre script importano `lib/hindsight_retain_gate.py` o
`lib/hindsight_recall_filter.py`: quando il passaggio toglie quei moduli, gli script smettono di
funzionare (punto per il rapporto della parte 6).

| Elemento | Righe | Chiamanti reali | Destino | Proposta | Prova | Stato |
|---|---|---|---|---|---|---|
| `benchmark/hindsight_embed_bench.py` | 281 | task mise `embed-bench`, manuale | resta in Trinity accanto al server (ADR 0021, 2026-11-14) | PRESERVE | MISE:310-313 | VERIFIED |
| `benchmark/hindsight_recall_quality_bench.py` | 215 | nessuno: run manuale | nella mod dopo il retain, come script sul core (decisione del 2026-10-21); fino ad allora resta | REDESIGN | — | VERIFIED |
| `benchmark/hindsight_recall_result_filter_bench.py` | 353 | nessuno: run manuale; importa F | nella mod dopo il retain, come script sul core (decisione del 2026-10-21); fino ad allora resta; i moduli Python che importa restano finché serve (punto 5) | REDESIGN | `benchmark/hindsight_recall_result_filter_bench.py:28` | VERIFIED |
| `benchmark/hindsight_retain_gate_bench.py` | 524 | nessuno: run manuale; importa G e W | nella mod dopo il retain, come script sul core (decisione del 2026-10-21); fino ad allora resta; i moduli Python che importa restano finché serve (punto 5); serve subito all'ADR del modello del gate; passa solo `--evaluate` senza duplicati, come benchmark `gate` (duplicati, `--build-corpus` e `--compare-content` non passano, ADR 0021) | REDESIGN | `benchmark/hindsight_retain_gate_bench.py:73,88` | VERIFIED |
| `benchmark/retain_gate_jev_bench.py` | 472 | nessuno: run manuale; importa G | nella mod dopo il retain, come script sul core (decisione del 2026-10-21); fino ad allora resta; i moduli Python che importa restano finché serve (punto 5) | REDESIGN | `benchmark/retain_gate_jev_bench.py:50` | VERIFIED |
| `benchmark/retain_gate_jev_dataset.py` | 172 | nessuno: run manuale; importa `hindsight_retain_gate_bench` | non passa: `jev2` è già congelato in `fixtures/` (ADR 0021, 2026-11-14) | REMOVE | `benchmark/retain_gate_jev_dataset.py:29` | VERIFIED |
| `benchmark/gold_questions.json` | 137 | letto da `hindsight_recall_quality_bench.py` | nella mod dopo il retain, con i benchmark; candidato per i dataset di ICH-185 | PRESERVE | `benchmark/hindsight_recall_quality_bench.py:20,146` | VERIFIED |
| `benchmark/bench_corpus_rerank.json` | 368 | letto da `hindsight_embed_bench.py` (corpus di default) | resta in Trinity con il bench degli embedding (ADR 0021) | PRESERVE | `benchmark/hindsight_embed_bench.py:18,37` | VERIFIED |
| `benchmark/bench_corpus_embed_hard.json` | 490 | letto da `hindsight_embed_bench.py` con `EMBED_BENCH_CORPUS` | resta in Trinity con il bench degli embedding (ADR 0021) | PRESERVE | `benchmark/hindsight_embed_bench.py:35` | VERIFIED |

### Test

Nessun test ha un chiamante automatico: si lanciano a mano con `unittest discover` (allegato A.12).
Clean room: chi scrive il TypeScript non legge questi file; i comportamenti che fissano passano
nelle spec.

Chiamanti reali di ogni test: nessuno, lancio manuale. Prova per tutte le righe: comando in
`skills/hindsight/README.md`:166-169; nessun task di test in MISE; `git grep` al tag di
`test_hindsight` e `unittest discover` fuori dai test trova solo `README.md` e `skills/hindsight/README.md`.

| Elemento | Righe | Metodi `test_` | Cosa controlla | Chiamanti reali | Destino | Proposta | Prova | Stato |
|---|---|---|---|---|---|---|---|---|
| `test_hindsight_retain_gate.py` | 3629 | 153 | G, Jev, consenso, config del gate, W, invalidazione, contenuto della finestra (classi `GateModuleTests` … `WindowContentTests`) | nessuno | si toglie al passaggio del retain | REMOVE | vedi sopra | VERIFIED |
| `test_hindsight_recall_hook.py` | 929 | 20 | REC end-to-end con un backend HTTP finto (`HookE2ETests`) | nessuno | si toglie al passaggio del recall | REMOVE | vedi sopra | VERIFIED |
| `test_hindsight_recall_filter.py` | 294 | 16 | F | nessuno | si toglie al passaggio del recall | REMOVE | vedi sopra | VERIFIED |
| `test_hindsight_recorder.py` | 397 | 9 | RCD | nessuno | resta fuori con RCD (punto 2) | PRESERVE | vedi sopra | VERIFIED |
| `test_hindsight_check_migrated.py` | 653 | 34 | sezioni migrate da `tools/hindsight-check.sh` (ICH-99) | nessuno | si divide per classi: 23 test (`GitInfoTests`, `MemoryBlockStripTests`, `ThrottlingTests`, `BuildRecallPayloadTests`, `MultiBankLibTests`, `RecallHookWiringTests`, `PostRecallFilterTests`, `RetainGateConfigTests`, `RetainWiringTests`) si tolgono al passaggio delle funzioni che provano; gli 8 test di C (`CentralConfigTests`, `RecallTypesConfigTests`, `MultiBankConfigTests`) quando passano gli strumenti; i 3 test di EU (`EnsureUpTests`) restano | REMOVE (31 test); PRESERVE (3 test di EU) | vedi sopra | VERIFIED |
| `test_hindsight_retain_gate_bench.py` | 455 | 20 | `benchmark/hindsight_retain_gate_bench.py` | nessuno | si toglie al passaggio dei benchmark (punto 5) | REMOVE | vedi sopra | VERIFIED |
| `test_hindsight_ensure_up.py` | 129 | 2 | EU | nessuno | resta fuori, con EU | PRESERVE | vedi sopra | VERIFIED |
| `test_hindsight_mm_inject.py` | 133 | 5 | MM | nessuno | si toglie al passaggio delle knowledge pages | REMOVE | vedi sopra | VERIFIED |
| `test_inject_core_behavior.py` | 148 | 12 | `hooks/bin/inject-core-behavior.sh` | nessuno | resta fuori con lo script (punto 6) | PRESERVE | vedi sopra | VERIFIED |

### Documentazione

| Elemento | Righe | Chiamanti reali | Destino | Proposta | Prova | Stato |
|---|---|---|---|---|---|---|
| `README.md` | 144 | nessuno | si toglie o si riscrive al passaggio, insieme agli hook | REMOVE | `git grep` al tag di `hooks/hindsight/README`: nessun file lo cita | VERIFIED |

## Funzioni (parti 2a e 2b)

Elenco generato al tag con il modulo `ast` di Python sui file che vanno nella mod, compresi gli
heredoc `<<'PY'` di REC, FC e MM (righe del file `.sh`). Sono incluse le funzioni annidate e i
metodi delle classi. S non definisce funzioni: contiene solo pattern.

- **Parte 2a:** `git grep -w` sul nome, in `hooks/hindsight/` al tag (vedi `~/.claude/tmp/ich184/bin/funzioni.py`).
- **Parte 2b:** quattro subagenti in sola lettura hanno aperto ogni riferimento al tag e tenuto solo i
  chiamanti veri (scartati omonimi, stringhe e commenti), con le regole scritte per loro: destino di
  partenza = destino del file nella parte 1; funzione usata solo da strumenti fuori dagli hook →
  `resta fuori`; nessun chiamante → `da rimuovere`; mai EVOLVE. Un « (?)» dopo la proposta segna un dubbio.
- **Destino «nella mod e resta fuori»:** la logica entra nella mod, ma il file Python resta per
  strumenti fuori dagli hook (di solito i benchmark).
- **Controlli a campione dell'orchestratore:** chiamanti di `evaluate` (W:1332, 1848) e falsi positivi di `vulture`.

### REC = `hooks/hindsight/hindsight-recall.sh` (4 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `gate_output` | 119-120 | REC:153 (`emit`), REC:174 (`finish`), sempre via `RETAIN`: è questo dummy se il worker non si carica, altrimenti `PromptRetain.gate_output` di W:1469 | si toglie al passaggio del recall | REMOVE: la mod non carica il retain per path; il recall che risponde senza retain resta nella spec | VERIFIED |
| `emit` | 147-167 | REC:175 (`finish`), REC:186, REC:239 (`emit_context`), REC:407 | nella mod | REDESIGN: unica uscita JSON dell'hook, fonde notifica e gate | VERIFIED |
| `finish` | 170-176 | REC:192, REC:257, REC:268, REC:295, REC:397, REC:422 | nella mod | REDESIGN: uscita senza contenuto recall | VERIFIED |
| `emit_context` | 195-239 | REC:252, REC:390, REC:420 | nella mod | PRESERVE per i testi del contesto e del debug; REDESIGN per l'uscita | VERIFIED |

### FC = `hooks/hindsight/hindsight-failcheck.sh` (1 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `_parse` | 86-90 | FC:122, FC:127, FC:180, FC:212, FC:227, FC:347 | nella mod | PRESERVE: parse ISO con `None` se non valido | VERIFIED |

### MM = `hooks/hindsight/hindsight-mm-inject.sh` (1 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `fetch` | 66-83 | MM:94 (readiness), MM:107; i match di G:286-322 e `hindsight_export.py:228` sono omonimi (parametro, commento) | nella mod | PRESERVE: `GET …?detail=content`, semantica dello status | VERIFIED |

### W = `hooks/hindsight/hindsight-retain-worker.py` (52 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `parse_hook` | 136-140 | W:1331 (`evaluate_deferred`), W:1848 (`main`); W:79 e W:81 sono commenti | nella mod | REPLACE: payload dell'API hook | VERIFIED |
| `git_info` | 143-186 | W:1087 (`evaluate`); W:191, W:1399, RCD:308 sono commenti | nella mod | REDESIGN: `git` con `$.process.run` e timeout | VERIFIED |
| `_run` | 157-169 | W:171, W:176, W:184, W:185 (dentro `git_info`); C:443 e C:456 sono un altro `_run` omonimo | nella mod | REDESIGN: `$.process.run` con timeout | VERIFIED |
| `build_tags` | 189-220 | W:1088 (`evaluate`) | nella mod | PRESERVE | VERIFIED |
| `load_transcript` | 223-239 | W:996 (`evaluate`); fuori dagli hook, solo benchmark: `hindsight_retain_gate_bench.py:122`, `retain_gate_jev_dataset.py:88,162`; RCD:55,195,221 sono commenti | nella mod e resta fuori | REPLACE: righe di `$.session.messages()`, senza il limite di 200 righe (ADR 0019; `spec/retain/spec.md` §4) | VERIFIED |
| `_retain_state_path` | 242-247 | W:398 (`should_retain_now`), W:429 (`note_gate_error`) | nella mod | REDESIGN | VERIFIED |
| `retain_outbox_dir` | 258-262 | W:282 (`outbox_path`) | nella mod | REMOVE: blocco outbox e processo staccato tolti; il gate gira a fine turno nella mod (ADR 0010) | VERIFIED |
| `_remove_quiet` | 268-272 | W:313 (`_read_outbox`) | nella mod | REMOVE: blocco outbox e processo staccato tolti; il gate gira a fine turno nella mod (ADR 0010) | VERIFIED |
| `outbox_path` | 275-282 | W:288 (`_write_outbox`), W:304 (`_read_outbox`) | nella mod | REMOVE: blocco outbox e processo staccato tolti; il gate gira a fine turno nella mod (ADR 0010) | VERIFIED |
| `_write_outbox` | 285-298 | W:1826 (`run_deferred`) | nella mod | REMOVE: blocco outbox e processo staccato tolti; il gate gira a fine turno nella mod (ADR 0010) | VERIFIED |
| `_read_outbox` | 301-314 | W:1496, W:1501 (`gate_output`), W:1701 (`retain_at_prompt`) | nella mod | REMOVE: blocco outbox e processo staccato tolti; il gate gira a fine turno nella mod (ADR 0010) | VERIFIED |
| `drop_unanswered_tail` | 317-336 | W:997 (`evaluate`); W:13 e W:994 sono commenti | nella mod | PRESERVE | VERIFIED |
| `role_of` | 323-327 | W:329 (dentro `drop_unanswered_tail`) | nella mod | PRESERVE | VERIFIED |
| `turn_incomplete` | 339-357 | W:1003 (`evaluate`) | nella mod | PRESERVE | VERIFIED |
| `_write_retain_state` | 360-382 | W:414 (`should_retain_now`), W:443 (`note_gate_error`) | nella mod | REDESIGN | VERIFIED |
| `should_retain_now` | 385-415 | W:1021 (`evaluate`) | nella mod | REDESIGN | VERIFIED |
| `note_gate_error` | 418-444 | W:1054 (`evaluate`) | nella mod | REDESIGN | VERIFIED |
| `extract_text` | 447-457 | W:355 (`turn_incomplete`), W:489 (`_human_user_text`) | nella mod | PRESERVE | VERIFIED |
| `_iter_role_messages` | 472-480 | W:625 (`summarize_window`) | nella mod | PRESERVE | VERIFIED |
| `_human_user_text` | 483-492 | W:506 (`slice_last_turns_by_user_boundary`), W:645 (`summarize_window`) | nella mod | PRESERVE | VERIFIED |
| `slice_last_turns_by_user_boundary` | 495-511 | W:624 (`summarize_window`) | nella mod | PRESERVE | VERIFIED |
| `head_tail` | 514-522 | W:747 (`build_content_chunk`) | nella mod | PRESERVE | VERIFIED |
| `_tool_result_text` | 525-530 | W:642 (`summarize_window`) | nella mod | PRESERVE | VERIFIED |
| `_first_operand` | 533-538 | W:546, W:551 (`_command_name`) | nella mod | REMOVE: solo per gli esiti dei comandi (INTENTIONAL CHANGE, ADR 0031) | VERIFIED |
| `_command_name` | 541-553 | W:552 (ricorsione), W:572 (`_command_names`) | nella mod | REMOVE: solo per gli esiti dei comandi (INTENTIONAL CHANGE, ADR 0031) | VERIFIED |
| `_command_names` | 556-572 | W:581 (`command_outcome`) | nella mod | REMOVE: solo per gli esiti dei comandi (INTENTIONAL CHANGE, ADR 0031) | VERIFIED |
| `command_outcome` | 575-613 | W:642 (`summarize_window`) | nella mod | REMOVE: solo per gli esiti dei comandi (INTENTIONAL CHANGE, ADR 0031) | VERIFIED |
| `_clip` | 616-617 | W:599, W:611, W:612 (`command_outcome`), W:858 (`_with_invalidation_question`), W:1635, W:1669 (`_invalidate_output`) | nella mod | PRESERVE per il ritiro; gli usi in `command_outcome` cadono (ADR 0031) | VERIFIED |
| `summarize_window` | 620-697 | W:1010 (`evaluate`); fuori dagli hook, solo benchmark: `hindsight_retain_gate_bench.py:138`, `retain_gate_jev_dataset.py:100,163` | nella mod e resta fuori | PRESERVE | VERIFIED |
| `build_content_chunk` | 700-757 | W:1011 (`evaluate`); fuori dagli hook, solo benchmark: `hindsight_retain_gate_bench.py:139`, `retain_gate_jev_dataset.py:101,164` | nella mod e resta fuori | PRESERVE | VERIFIED |
| `avail` | 728-729 | W:734, W:736, W:738 (dentro `build_content_chunk`) | nella mod | PRESERVE | VERIFIED |
| `gate_debug_context` | 760-794 | W:799 (`gate_debug_output`), W:1073, W:1263 (`evaluate`) | nella mod | PRESERVE | VERIFIED |
| `gate_debug_output` | 797-806 | W:1085, W:1319 (`evaluate`) | nella mod | REPLACE: pannello di debug della mod | VERIFIED |
| `_bank_name` | 812-814 | W:858 (`_with_invalidation_question`), W:1636, W:1653 (`_invalidate_output`) | nella mod | PRESERVE | VERIFIED |
| `ask_invalidation` | 817-842 | W:1086, W:1320 (`evaluate`); W:1549 è un commento | nella mod | REDESIGN | VERIFIED |
| `_contradicted_memories` | 845-851 | W:828 (`ask_invalidation`), W:903 (`defer_invalidation`) | nella mod | PRESERVE | VERIFIED |
| `_with_invalidation_question` | 854-879 | W:842 (`ask_invalidation`), W:956 (`ask_deferred_invalidation`) | nella mod | REDESIGN | VERIFIED |
| `defer_invalidation` | 889-917 | W:1276 (`evaluate`) | nella mod | REDESIGN: ritiro in fila nel pannello | VERIFIED; INTENTIONAL CHANGE: domanda aperta, niente TTL (ADR 0007) |
| `ask_deferred_invalidation` | 920-956 | W:1530 (`PromptRetain.gate_output`); W:1536 è una stringa | nella mod | REDESIGN: ritiro in fila nel pannello | VERIFIED; INTENTIONAL CHANGE: domanda aperta, niente TTL (ADR 0007) |
| `note_post_failure` | 959-974 | W:1315 (`evaluate`); W:1064 e FC:145 sono commenti, ma FC legge il file `hs-retain-failed.log` che la funzione scrive | nella mod | REDESIGN | VERIFIED |
| `evaluate` | 977-1320 | W:1332 (`evaluate_deferred`), W:1848 (`main`); W:81 e W:1544 sono commenti, G:396 è un'omonima | nella mod | REDESIGN | VERIFIED |
| `evaluate_deferred` | 1323-1345 | W:1821 (`run_deferred`); tutte le altre voci (W:11, W:1341, W:1360, W:1814, `tools/hindsight-check.sh:162`) sono commenti o stringhe | nella mod | REDESIGN | VERIFIED |
| `_strip_marker` | 1381-1385 | W:1490, W:1506, W:1529 (`PromptRetain.gate_output`), W:1849 (`main`) | nella mod | REMOVE: blocco outbox e processo staccato tolti; il gate gira a fine turno nella mod (ADR 0010) | VERIFIED |
| `_spawn_deferred` | 1388-1427 | W:1781 (`retain_at_prompt`) | nella mod | REMOVE: blocco outbox e processo staccato tolti; il gate gira a fine turno nella mod (ADR 0010) | VERIFIED |
| `__init__` | 1448-1467 | W:1694, W:1809 (`PromptRetain(...)` in `retain_at_prompt`); RCD:347 è l'`__init__` di un'altra classe | nella mod | REDESIGN | VERIFIED |
| `gate_output` | 1469-1540 | REC:153 (`emit`), REC:174 (`finish`), chiamata sull'istanza `RETAIN`; W:18 e W:1252 sono commenti | nella mod | REMOVE: blocco outbox e processo staccato tolti; il gate gira a fine turno nella mod (ADR 0010) | VERIFIED |
| `_question_was_asked` | 1555-1564 | W:1616 (`_consent_output`), W:1665 (`_invalidate_output`) | si toglie al passaggio del retain | REMOVE: serve solo al consenso in chat | VERIFIED |
| `_consent_output` | 1567-1624 | W:1743 (`retain_at_prompt`); W:1628 è un docstring | nella mod | REDESIGN: pannello con Sì / No | VERIFIED; INTENTIONAL CHANGE: domanda aperta, niente TTL (ADR 0007) |
| `_invalidate_output` | 1627-1672 | W:1766 (`retain_at_prompt`) | nella mod | REDESIGN: pannello con Sì / No | VERIFIED; INTENTIONAL CHANGE: domanda aperta, niente TTL (ADR 0007); il ripristino suggerito è la PATCH REST `{"state":"valid"}`, non `invalidate_memory con restore=true` (ADR 0038) |
| `retain_at_prompt` | 1675-1809 | REC:131 (caricamento di W per path con `importlib`); le altre voci sono commenti | nella mod | REDESIGN | VERIFIED |
| `run_deferred` | 1812-1826 | W:1844 (`main`, ramo `--deferred`) | nella mod | REMOVE: blocco outbox e processo staccato tolti; il gate gira a fine turno nella mod (ADR 0010) | VERIFIED |
| `main` | 1829-1852 | W:1856 (anche come processo `--deferred` lanciato da `_spawn_deferred`); fuori dagli hook: `tools/hindsight-check.sh:243` (lancia lo script senza flag); `ops/hindsight-promote.py:330,367`, `tools/hindsight_export.py:58` e G:433 sono altri `main` | nella mod e resta fuori | REDESIGN | VERIFIED |

### C = `hooks/hindsight/lib/hindsight_config.py` (16 funzioni)

Lato: «hook» = percorso degli hook; «fuori» = shim MCP, `ops/`, `tools/` (restano in Trinity fino al loro passaggio, poi entrano nella mod: decisione del 2026-10-21). Le funzioni
usate da tutti e due i lati (anche solo tramite `load_config` o `resolve_bank`) hanno destino `nella mod e resta fuori`.

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `cache_dir` | 35-56 | Hook: FC:156, FC:204, FC:222, FC:253, REC:314 (come `_hs_state_dir`), W:246 … (+9: W, G:670/839, RCD, C:146/392). Fuori: nessuno diretto; `lib/hs-python.sh:13` ricalcola lo stesso path in bash; indiretto via `DEFAULTS` | nella mod e resta fuori (dentro `load_config`) | REDESIGN: stato e cache in `$.store` della mod | VERIFIED |
| `_cast` | 245-272 | C:601, C:609 (in `load_config`). Hook e fuori, via `load_config` | resta fuori finché C serve agli strumenti; la mod non lo porta | REMOVE: la mod non legge override dall'ambiente | VERIFIED |
| `_plugin_config_path` | 275-280 | C:590 (in `load_config`). Hook e fuori, via `load_config` | nella mod e resta fuori | REPLACE: config della mod in `/config`; la mod non legge il `hindsight.config.json` di Trinity | VERIFIED |
| `_project_config_path` | 283-290 | C:591 (in `load_config`). Hook e fuori, via `load_config` | nella mod e resta fuori | REDESIGN: file della mod nel progetto (nome nella spec), radice del progetto dalla piattaforma | VERIFIED |
| `_valid_override` | 310-328 | C:334 (`window_max_chars`), C:362 (`_merge_json`), C:602, C:610 (`load_config`) | nella mod e resta fuori | PRESERVE: regole di validità di timeout, soglie, modelli | VERIFIED |
| `window_max_chars` | 331-336 | Solo hook: W:713, G:396. Fuori: nessuno | nella mod | PRESERVE | VERIFIED |
| `_merge_json` | 339-369 | C:588, C:590, C:593 (in `load_config`); test: `test_hindsight_recall_filter.py`, `test_hindsight_retain_gate.py` (non contano). Hook e fuori, via `load_config` | nella mod e resta fuori | REDESIGN: lettura dei file e merge nuovi; PRESERVE per `PROJECT_BLOCKED_KEYS` e merge a un livello del blocco `bank` | VERIFIED |
| `_repo_cache_file` | 390-392 | C:433 (in `_git_root_and_slug`). Hook e fuori, via `resolve_bank` | nella mod e resta fuori | REDESIGN: cache su file di slug e identità | VERIFIED |
| `_remote_identity` | 395-414 | C:472 (in `_git_root_and_slug`); test: `test_hindsight_check_migrated.py:388-390` (non conta). Hook e fuori, via `resolve_bank` | nella mod e resta fuori | PRESERVE: normalizzazione `host/owner/repo` | VERIFIED |
| `_git_root_and_slug` | 417-485 | C:502, C:519 (in `resolve_bank`); RCD:308 è solo un docstring. Hook e fuori, via `resolve_bank` | nella mod e resta fuori | REDESIGN: `git` con `$.process.run` e cache in `$.store`; PRESERVE per slug, identità e fallback sul core | VERIFIED |
| `_run` | 443-454 | C:456, C:464 (annidata in `_git_root_and_slug`); W:157 e i suoi chiamanti sono un'altra `_run` (omonima) | nella mod e resta fuori | REDESIGN: lancio di `git` con timeout 3 s | VERIFIED |
| `resolve_bank` | 488-533 | Hook: MM:51, W:1096, C:560, C:573. Fuori: `mcp/hindsight-mcp-shim.sh:69` (fuori dagli hook) | nella mod e resta fuori | PRESERVE: `core` / `auto` / nome letterale, guardia sul repo del plugin | VERIFIED |
| `bank_url` | 536-551 | Hook: MM:52, C:560, C:576, C:626. Fuori: `ops/hindsight-promote.py:132, 148, 266, 292` (fuori dagli hook). I match di W e G sono variabili omonime | nella mod e resta fuori | PRESERVE: URL del bank con nome percent-encoded | VERIFIED |
| `retain_bank_url` | 554-560 | Hook: FC:74, W:1161, C:639 (solo `--banks`). Fuori: `ops/hindsight-mental-models.sh:45`, `ops/hindsight-reflect.sh:34` (fuori dagli hook) | nella mod e resta fuori | PRESERVE | VERIFIED |
| `recall_bank_urls` | 563-577 | Hook: FC:74, REC:276, W:1036, C:640 (solo `--banks`). Fuori: nessuno | nella mod | PRESERVE | VERIFIED |
| `load_config` | 580-628 | Hook: REC:57, FC:52, MM:32, W:77, RCD:80 (solo con `HINDSIGHT_RECORD=1`), C:632. Fuori: `mcp/hindsight-mcp-shim.sh:67`, `ops/hindsight-mental-models.sh:41`, `ops/hindsight-promote.py:349`, `ops/hindsight-reflect.sh:21`, `tools/hindsight-check.sh:283, 302` … (+2: `tools/hindsight_export.py:138`, `tools/hindsight_import.py:126`) | nella mod e resta fuori | REDESIGN: fonti `/config` e file di progetto della mod, senza ambiente né `api_url`; default = valori effettivi di oggi (`DEFAULTS` più il `hindsight.config.json` di Trinity); PRESERVE per la validazione | VERIFIED |

### G = `hooks/hindsight/lib/hindsight_retain_gate.py` (24 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `_bounded_dedup_query` | 197-205 | G:227 (`dedup_query`) | nella mod | PRESERVE | VERIFIED |
| `dedup_query` | 208-229 | G:507 (`evaluate_retain`) | nella mod | PRESERVE | VERIFIED |
| `_text_key` | 245-246 | G:314, G:329 (`complete_documents`), G:381 (`fetch_duplicate_candidates`) | nella mod | PRESERVE | VERIFIED |
| `fetch_document_facts` | 249-279 | G:297 (default di `fetch` in `complete_documents`) | nella mod | PRESERVE | VERIFIED |
| `complete_documents` | 282-345 | G:389 (`fetch_duplicate_candidates`) | nella mod | PRESERVE | VERIFIED |
| `fetch_duplicate_candidates` | 348-389 | G:507 (`evaluate_retain`) | nella mod | PRESERVE | VERIFIED |
| `gate_input` | 392-403 | G:512 (`evaluate_retain`) | nella mod | PRESERVE | VERIFIED |
| `jev_score` | 439-446 | G:617 (`evaluate_retain`); `benchmark/retain_gate_jev_bench.py:301,304,330,389` (fuori dagli hook) | nella mod e resta fuori | PRESERVE | VERIFIED |
| `ask_jev` | 449-487 | G:615 (`evaluate_retain`, default di `jev_call`); `benchmark/retain_gate_jev_bench.py:100,221` (fuori dagli hook) | nella mod e resta fuori | PRESERVE | VERIFIED |
| `evaluate_retain` | 490-627 | W:1035 (raggiunto da REC:131 con `retain_at_prompt`); `benchmark/hindsight_retain_gate_bench.py:231,332`, `benchmark/retain_gate_jev_bench.py:152` (fuori dagli hook) | nella mod e resta fuori | PRESERVE | VERIFIED |
| `claims_content` | 637-639 | G:646 (`guided_content`); `benchmark/hindsight_retain_gate_bench.py:244` (fuori dagli hook) | nella mod e resta fuori | PRESERVE | VERIFIED |
| `guided_content` | 642-646 | W:1136; `benchmark/hindsight_retain_gate_bench.py:245` (fuori dagli hook) | nella mod e resta fuori | PRESERVE | VERIFIED |
| `retain_pending_dir` | 667-670 | G:735 (`save_retain_pending`), G:757 (`handle_retain_consent`) | nella mod | REDESIGN | VERIFIED |
| `retain_consent_decision` | 673-683 | G:759 (`handle_retain_consent`) | nella mod | REPLACE: bottoni Sì / No del pannello | VERIFIED |
| `retain_consent_context` | 686-692 | G:758 (`handle_retain_consent`) | nella mod | REPLACE: campo modificabile del pannello con la proposta del modello (ADR 0020) | VERIFIED |
| `retain_context_from_transcript` | 698-708 | G:776 (`handle_retain_consent`) | si toglie al passaggio del retain | REMOVE: legge la proposta di Claude in chat | VERIFIED |
| `fallback_context` | 711-725 | G:780 (`handle_retain_consent`) | nella mod | PRESERVE | VERIFIED |
| `save_retain_pending` | 728-739 | W:1179, G:805 (ripristino dopo POST fallita) | nella mod | REDESIGN | VERIFIED |
| `handle_retain_consent` | 742-826 | W:1722 (`retain_at_prompt`, raggiunto da REC:131) | nella mod | REDESIGN: pannello con Sì / No | VERIFIED; INTENTIONAL CHANGE: domanda aperta, niente TTL (ADR 0007) |
| `invalidate_pending_dir` | 837-839 | W:897, W:925, G:849, G:888, G:907 | nella mod | REDESIGN | VERIFIED |
| `save_invalidate_pending` | 842-853 | W:829, W:905, W:945 | nella mod | REDESIGN | VERIFIED |
| `invalidate_consent_decision` | 856-865 | G:887 (`handle_invalidate_consent`) | nella mod | REPLACE: bottoni Sì / No del pannello | VERIFIED |
| `invalidate_memory` | 868-877 | G:901 (`handle_invalidate_consent`) | nella mod | PRESERVE (la PATCH) | VERIFIED; INTENTIONAL CHANGE: la mod rilegge la memoria prima della PATCH e salta quella cambiata, assente o già ritirata con un altro motivo (ADR 0037) |
| `handle_invalidate_consent` | 880-916 | W:1748 (`retain_at_prompt`, raggiunto da REC:131) | nella mod | REDESIGN: pannello con Sì / No | VERIFIED; INTENTIONAL CHANGE: domanda aperta, niente TTL (ADR 0007) |

### F = `hooks/hindsight/lib/hindsight_recall_filter.py` (14 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `result_score` | 80-87 | F:173 (`route_results`); `benchmark/hindsight_recall_result_filter_bench.py:107` (fuori dagli hook) | nella mod e resta fuori | PRESERVE | VERIFIED |
| `classifier_input` | 90-97 | F:193 (`route_results`); `benchmark/hindsight_recall_result_filter_bench.py:119` (fuori dagli hook) | nella mod e resta fuori | PRESERVE | VERIFIED |
| `read_with_deadline` | 100-114 | REC:291, F:155 (`api_json`), G:479 (`ask_jev`) | nella mod | REPLACE: `Promise.race` tra `$.http.fetch` e `$.clock.sleep` (`$.http.fetch` non ha timeout) | VERIFIED |
| `api_json` | 117-157 | F:166 e G:495 (default di `api_call` in `route_results` e `evaluate_retain`) | nella mod | PRESERVE: chiamata del gate con luna (ADR 0014); il filtro usa l'API Anthropic | VERIFIED |
| `route_results` | 160-252 | REC:337 | nella mod | PRESERVE | VERIFIED |
| `_normalize_prompt` | 255-258 | F:266 (`_consent_decision`) | nella mod | REPLACE: bottoni Sì / No del pannello | VERIFIED |
| `_consent_decision` | 261-285 | F:290 (`consent_decision`), G:676 (`retain_consent_decision`), G:858 (`invalidate_consent_decision`) | nella mod | REPLACE: bottoni Sì / No del pannello | VERIFIED |
| `consent_decision` | 288-297 | REC:246 | nella mod | REPLACE: bottoni Sì / No del pannello | VERIFIED |
| `_pending_path` | 300-304 | F:355 (`save_pending`), F:401 (`consume_pending`), F:434 (`discard_pending_if_present`) | nella mod | REDESIGN | VERIFIED |
| `_secure_directory` | 307-318 | F:359 (`save_pending`) | nella mod | REDESIGN | VERIFIED |
| `_sweep_stale` | 327-345 | F:362 (`save_pending`) | nella mod | REDESIGN | VERIFIED |
| `save_pending` | 348-391 | REC:400, G:734, G:848, G:906 | nella mod | REDESIGN | VERIFIED |
| `consume_pending` | 394-423 | REC:248, W:897, W:924, G:761, G:818, G:888 | nella mod | REDESIGN | VERIFIED |
| `discard_pending_if_present` | 426-452 | REC:182, REC:258 | nella mod | REDESIGN | VERIFIED |

### MB = `hooks/hindsight/lib/hindsight_multibank.py` (7 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `fetch_bank_results` | 34-49 | MB:61 (`_work`); G:380 (`fetch_duplicate_candidates`, chiamata da `evaluate_retain` G:507) | nella mod | PRESERVE | VERIFIED |
| `fan_out_recall` | 52-71 | MB:169 (`multi_recall`) | nella mod | REDESIGN: richieste in parallelo con scadenza; PRESERVE per ordine dei bank, taglio per bank e bank in ritardo vuoto | VERIFIED |
| `_work` | 60-61 | MB:64 (target del `Thread` in `fan_out_recall`) | nella mod | REPLACE: `Promise.allSettled` | VERIFIED |
| `dedup_results` | 74-88 | MB:170 (`multi_recall`) | nella mod | PRESERVE | VERIFIED |
| `interleave` | 91-108 | MB:210 (`multi_recall`, fallback senza rerank) | nella mod | PRESERVE | VERIFIED |
| `global_rerank` | 111-155 | MB:194 (`multi_recall`) | nella mod | PRESERVE | VERIFIED |
| `multi_recall` | 158-210 | REC:297 (con >=2 bank risolti) | nella mod | PRESERVE | VERIFIED |

### RL = `hooks/hindsight/lib/hindsight_recall_lib.py` (5 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `strip_memory_block` | 26-29 | W:489 (`_human_user_text`); W:654 (`summarize_window`); RL:55, RL:61 (`_record_text`); `tools/hindsight-check.sh:404` via W (fuori dagli hook) | nella mod | PRESERVE | VERIFIED |
| `_iter_transcript_tail` | 32-46 | RL:72 (`last_assistant_text`) | si toglie al passaggio del retain | REMOVE: serve solo al consenso in chat | VERIFIED |
| `_record_text` | 49-62 | RL:73 (`last_assistant_text`) | si toglie al passaggio del retain | REMOVE: serve solo al consenso in chat | VERIFIED |
| `last_assistant_text` | 65-76 | W:1561 (`_question_was_asked`); G:703 (`retain_context_from_transcript`, chiamata da G:776) | si toglie al passaggio del retain | REMOVE: serve solo al consenso in chat | VERIFIED |
| `build_recall_payload` | 84-122 | REC:277 | nella mod | PRESERVE | VERIFIED |

### S = `hooks/hindsight/lib/hindsight_secrets.py` (0 funzioni)

| Funzione | Righe | Riferimenti fuori dalla def | Destino | Proposta | Stato |
|---|---|---|---|---|---|

### RCD = `hooks/hindsight/lib/hindsight_recorder.py` (26 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `start` | 68-107 | REC:36, FC:48, MM:29, W:59 (solo con `HINDSIGHT_RECORD=1`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_state_paths` | 110-128 | RCD:81 (`start`), RCD:386 (`_finish`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_snapshot` | 131-144 | RCD:81 (`start`), RCD:386 (`_finish`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_read_state` | 147-157 | RCD:135, RCD:143 (`_snapshot`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_open_shared` | 160-182 | RCD:154 (`_read_state`), RCD:222 (`_tail`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_transcript_paths` | 185-190 | RCD:100 (`start`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_recording_open` | 193-216 | RCD:100 (`start`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `open_` | 201-214 | installata come `builtins.open` (RCD:100): ogni `open` dell'hook sul transcript, es. RL:35 | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_tail` | 219-225 | RCD:209 (`open_`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_decode` | 228-239 | RCD:79, RCD:155, RCD:261, RCD:367 | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_ms` | 242-243 | RCD:256, RCD:314, RCD:376 | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_recording_urlopen` | 246-283 | RCD:101 (`start`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `urlopen` | 247-281 | installata come `urllib.request.urlopen` (RCD:101): REC:289, FC:114, MM:74, W:1302, MB:45, MB:138 … (+5) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_tee_read` | 286-304 | RCD:280 (`urlopen`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `read` | 294-302 | installata come `response.read` (RCD:304): F:111, FC:115, MM:75, W:1303, MB:46, MB:139 … (+1) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_recording_check_output` | 307-331 | RCD:102 (`start`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `check_output` | 311-329 | installata come `subprocess.check_output` (RCD:102): W:159, C:448 | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_recording_exit` | 334-339 | RCD:104 (`start`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_exit` | 335-337 | installata come `sys.exit` (RCD:104): REC:69, REC:176, REC:187, FC:57, FC:68, MM:37 … (+6) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `__init__` | 347-349 | RCD:103 (`_Tee(sys.stdout)`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `write` | 351-354 | installata come `sys.stdout` (RCD:103): `print` a REC:166, FC:308, MM:147, W:1851 | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `__getattr__` | 356-357 | nessuna chiamata nel codice; implicita (`flush` dell'interprete all'uscita su `sys.stdout`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_finish` | 360-401 | RCD:105 (`atexit.register`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_scrub` | 404-436 | RCD:397 (`_finish`); RCD:424, RCD:432, RCD:435 (ricorsione) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_write` | 439-447 | RCD:399 (`_finish`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |
| `_warn` | 450-454 | RCD:107 (`start`), RCD:401 (`_finish`) | resta fuori finché gira il legacy (punto 2) | PRESERVE | VERIFIED |

### DBG = `hooks/hindsight/lib/hindsight_debug.py` (3 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `debug_enabled` | 26-27 | DBG:46 (in `debug_log`) | nella mod | REDESIGN: interruttore del log di debug | VERIFIED |
| `_log_path` | 30-40 | DBG:52 (in `debug_log`). Fuori: `tools/hindsight-check.sh:453` (fuori dagli hook, controlla che il log sia ignorato da git) | nella mod e resta fuori | REDESIGN: dove scrive il log (oggi `<plugin_root>/logs/hindsight-debug.log`) | VERIFIED |
| `debug_log` | 43-62 | Hook: FC (2 chiamate: FC:56, FC:65), REC (10: REC:62, REC:135, REC:191 …), W (32 chiamate). Fuori: nessuno | nella mod | REDESIGN: log JSONL con rotazione a 5 MB, best-effort | VERIFIED |

### LCK = `hooks/hindsight/lib/hindsight_file_lock.py` (5 funzioni)

| Funzione | Righe | Chiamanti reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `file_lock` | 11-80 | W:402 (`should_retain_now`), W:430 (`note_gate_error`), F:369, F:407, F:438 (pending del recall). Fuori: nessuno | nella mod | REPLACE: niente lock tra sessioni (una chiave per sessione o per domanda) e scritture in serie dentro la sessione (ADR 0011) | VERIFIED |
| `acquire` | 32-33 | LCK:61 (in `file_lock`, variante POSIX con `fcntl.flock`) | nella mod, insieme a `file_lock` | REMOVE: niente lock del sistema operativo; chiavi separate in `$.store` (ADR 0011) | VERIFIED |
| `unlock` | 35-36 | LCK:77 (via `release`, assegnata a LCK:63; variante POSIX) | nella mod, insieme a `file_lock` | REMOVE: come sopra | VERIFIED |
| `acquire` | 44-46 | LCK:61 (variante Windows con `msvcrt.locking`, scelta se `fcntl` manca) | nella mod, insieme a `file_lock` | REMOVE: niente lock del sistema operativo; chiavi separate in `$.store` (ADR 0011) | VERIFIED |
| `unlock` | 48-50 | LCK:77 (via `release`; variante Windows) | nella mod, insieme a `file_lock` | REMOVE: come sopra | VERIFIED |

### Note della parte 2b

Note scritte prima del Gate A: dove contraddicono la sezione «Matrice approvata», vale la matrice.

REC, FC, MM, C, DBG, LCK:

- `PromptRetain.gate_output` (W:1469) è segnalato da `vulture` come inutilizzato (5a), ma non è morto: lo chiama REC:153 e REC:174 attraverso `RETAIN`.
- Nessuna funzione di queste sezioni è codice morto. `debug_enabled`, `_cast`, le funzioni di percorso e gli helper di `_git_root_and_slug` hanno un solo chiamante interno, ma sono raggiunti dagli hook.
- `lib/hindsight_config.py` ha anche un `__main__` (`--get`, `--banks`): `tools/hindsight-check.sh:14, 142, 166` lo chiama con `--get` (fuori dagli hook); `--banks` non ha chiamanti nel repo (solo debug a mano).
- `load_config`, `resolve_bank`, `bank_url` e `retain_bank_url` sono usate anche dagli strumenti fuori dalla mod: il file Python resta finché ci sono shim, `ops/` e `tools/` (G1).
- `acquire` e `unlock` sono definite due volte (POSIX e Windows) e non sono alternative morte: una delle due coppie è viva su ogni piattaforma.

W:

- Nessun codice morto: ogni funzione ha almeno un chiamante vero. Le segnalazioni di `vulture` su `gate_output` (W:1469) e `retain_at_prompt` (W:1675) sono falsi positivi (chiamate da REC su un'istanza e su un modulo caricato per path); gli attributi di `PromptRetain` (`consent_output`, `saved`, `stop_here`) li legge REC:156-186, e `whitespace_split` (W:561) è un'opzione di `shlex`.
- `evaluate` è chiamata sempre con `mode="deferred"` (W:1332, W:1848): il ramo `mode != "deferred"` di `ask_invalidation` (W:825-827, log `invalidate_skip`) non si raggiunge in produzione. Punto 8 (approvato): non passa nella mod, senza ADR.
- `build_content_chunk` riceve `hook` ma non lo usa nel corpo (W:700-757).
- Il blocco outbox (`retain_outbox_dir`, `outbox_path`, `_write_outbox`, `_read_outbox`, `_remove_quiet`, `_strip_marker`, `_spawn_deferred`, `run_deferred`, `PromptRetain.gate_output`) esiste solo per il processo staccato `--deferred`: se la mod valuta il gate nello stesso processo, diventa REMOVE. Scelta di design per l'orchestratore.
- `load_transcript`, `summarize_window` e `build_content_chunk` sono usate anche da `benchmark/hindsight_retain_gate_bench.py` e `benchmark/retain_gate_jev_dataset.py` (caricano W per path): quando W esce da Trinity, i due script smettono di funzionare (punto per la parte 6).

G e F:

- Nessun codice morto in G e F: ogni funzione ha almeno un chiamante reale nel percorso hook (le tre segnalazioni di `vulture` su F sono falsi positivi: `route_results` REC:337, `consent_decision` REC:246, `discard_pending_if_present` REC:182 e 258).
- Citazioni escluse perché omonime o commenti: `jev_score` in W:772, 784, 1045 e G:181, 625 è il campo di `GateResult`, non la funzione; `invalidate_memory` in W:1637 è testo di un messaggio; `handle_retain_consent` e `handle_invalidate_consent` in W (righe 9, 821, 884, 1104, 1173, 1235, 1357, 1432, 1568, 1628) sono commenti o docstring; `read_with_deadline` in RCD:289 è una docstring.
- `read_with_deadline` e `api_json`: `api_json` chiama l'endpoint OpenAI con `response_format` JSON schema strict, che `$.model.complete` non supporta (nessuno schema JSON): nella mod serve una chiamata diretta (`fetch`) o una decisione di design, per questo `api_json` è `PRESERVE (?)`. Lo stesso vale per `ask_jev` (endpoint TypeSafe, `TYPESAFE_API_KEY`).
- «nella mod e resta fuori» solo per le funzioni importate direttamente dal benchmark (`jev_score`, `ask_jev`, `evaluate_retain`, `claims_content`, `guided_content`, `result_score`, `classifier_input`); il benchmark del gate usa però anche, per transitività, tutto il resto di G e F, quindi se il file Python resta per il benchmark resta per intero.
- `_consent_decision` è importata da G (G:53, 65): il parser del consenso è unico, quindi nella mod F e G vanno portati insieme.

MB, RL, S, RCD:

- Nessuna funzione morta in MB, RL e RCD. Le segnalazioni di `vulture` su `multi_recall` e `build_recall_payload` restano falsi positivi (chiamate dall'heredoc di REC: REC:297 e REC:277).
- RCD: `start` ha solo 4 chiamanti (REC, FC, MM, W), tutti dietro `HINDSIGHT_RECORD=1`; `HINDSIGHT_RECORD` non compare in HJ né in `mise.toml`, quindi nel percorso di produzione il recorder non gira mai. Le funzioni interne (`urlopen`, `read`, `check_output`, `_exit`, `write`) sono installate per monkeypatch di `urllib`, `subprocess`, `sys.exit` e `sys.stdout`, quindi i loro "chiamanti" sono i punti dell'hook che usano quelle API. I `.start` a W:504 e W:509 e MB:68 della parte 2a sono omonimi (variabile locale, `Thread.start`).
- RCD, proposte `(?)`: tutte dipendono dal destino del file. Se il recorder resta in Python (fuori dalla mod), diventano PRESERVE e il file va tenuto finché esistono gli hook Python; se passa nella mod, il monkeypatch di stdlib non ha equivalente in TypeScript e va riprogettato sull'API della mod.
- MB: `fetch_bank_results` ha anche un chiamante fuori da MB (G:380, dedup dei candidati del gate), quindi nella mod serve a recall e retain. `fan_out_recall` è PRESERVE (?) perché nella mod i thread con `join(timeout + 1)` diventano richieste parallele con timeout: stessa logica, meccanismo diverso (potrebbe essere REDESIGN).
- RL: `strip_memory_block` è usata dal retain (W) e da `tools/hindsight-check.sh:404` (fuori dagli hook, tramite il modulo W); il recall non la usa. `_iter_transcript_tail` e `last_assistant_text` leggono il transcript dal file: se la mod riceve i messaggi dalla piattaforma, diventano REPLACE.

## Chiavi di config (parti 3a e 3b)

Fonti: `hindsight.config.json` al tag (CFG, chiavi di primo livello) e il dizionario `DEFAULTS` di C.
Generato al tag con `json` e `ast` di Python. 60 chiavi: 52 in CFG, 57 in `DEFAULTS`.

Regole del caricamento, VERIFIED su C al tag:

- Precedenza: `DEFAULTS` → CFG del plugin → config del progetto → variabili d'ambiente; `HS_CONFIG_FILE` sostituisce i due file (C:581-593 per i file, C:598-616 per l'ambiente).
- Una chiave entra solo se è in `DEFAULTS` e il valore non è `null` (C:359). Un `null` nel file lascia il default.
- La config del progetto non può cambiare le chiavi in `PROJECT_BLOCKED_KEYS`: `api_url`, `recall_pending_dir`, `debug_log_file`, `bank`, `mental_model_inject_banks` (C:307, 360-361).
- I valori dict (come `bank`) fanno merge a un livello (C:364-365).
- Variabili d'ambiente: `HS_CFG_<CHIAVE>` per ogni chiave di `DEFAULTS` (C:606-616), più i nomi legacy `HINDSIGHT_API_URL` e `HS_RETAIN_EVERY_N` (C:236-239, 598-605). Un valore non valido si ignora (C:601-603, 609-611).
- Se nessuna fonte imposta `api_url`, C lo deriva dal blocco `bank` con il `core_bank` (C:624-626).

Colonne: «Lettori reali» = chi legge davvero la chiave al tag (parte 3b). Un subagente in sola
lettura ha aperto ogni riferimento della parte 3a (`git grep -w` sul nome in `hooks/`) e ha
scartato omonimi, stringhe e commenti. Destino e proposta seguono le regole della parte 2b; le
chiavi lette solo da strumenti fuori dagli hook (`ops/`, `tools/`) restano fuori.

| Chiave | CFG | Valore in CFG | DEFAULTS (C) | Default | Note | Lettori reali | Destino | Proposta | Stato |
|---|---|---|---|---|---|---|---|---|---|
| `bank` | CFG:2 | `{"api_base": "http://127.0.0.1:8888/v1/d…` | C:74 | `{"api_base": "http://127.0.0.1:8888/v1/d…` | CFG diverso dal default; bloccata nella config di progetto (C:307); `HS_CFG_BANK` | `resolve_bank` C:496, `bank_url` C:550, `retain_bank_url` C:559, `recall_bank_urls` C:569 (chiamate da REC:276, FC:74, W:1036, W:1161); MM:45; W:1094-1095; fuori dagli hook: `ops/hindsight-reflect.sh:34`, `ops/hindsight-mental-models.sh:45`, `ops/hindsight-promote.py:122,266`, shim MCP `mcp/hindsight-mcp-shim.sh:69` (le altre ~200 occorrenze sono omonimi: `dream/`, test, testo) | nella mod e resta fuori | PRESERVE | VERIFIED |
| `recall_enabled` | CFG:10 | `false` | C:83 | `true` | CFG diverso dal default; `HS_CFG_RECALL_ENABLED` | REC:190; `hooks/bin/inject-core-behavior.sh:28,45` (SessionStart, legge il JSON con una regex) | nella mod | PRESERVE | VERIFIED |
| `retain_enabled` | CFG:11 | `false` | C:84 | `true` | CFG diverso dal default; `HS_CFG_RETAIN_ENABLED` | W:987, W:1774; `hooks/bin/inject-core-behavior.sh:27,43` (SessionStart, regex sul JSON) | nella mod | PRESERVE | VERIFIED |
| `recall_budget` | CFG:13 | `"mid"` | C:95 | `"low"` | CFG diverso dal default; `HS_CFG_RECALL_BUDGET` | RL:93 (`build_recall_payload`, chiamata da REC:277) | nella mod | PRESERVE | VERIFIED |
| `recall_max_tokens` | CFG:14 | `2048` | C:96 | `800` | CFG diverso dal default; `HS_CFG_RECALL_MAX_TOKENS` | RL:94 (`build_recall_payload`, da REC:277) | nella mod | PRESERVE | VERIFIED |
| `recall_max_results` | CFG:15 | `3` | C:97 | `8` | CFG diverso dal default; `HS_CFG_RECALL_MAX_RESULTS` | REC:330, REC:332, MB:166 | nella mod | PRESERVE | VERIFIED |
| `recall_max_results_multibank` | CFG:16 | `5` | C:100 | `null` | CFG diverso dal default; `HS_CFG_RECALL_MAX_RESULTS_MULTIBANK` | REC:330, MB:166 | nella mod | PRESERVE | VERIFIED |
| `recall_per_bank_candidates` | CFG:17 | `6` | C:103 | `5` | CFG diverso dal default; `HS_CFG_RECALL_PER_BANK_CANDIDATES` | MB:165 (`multi_recall`, da REC:297) | nella mod | PRESERVE | VERIFIED |
| `recall_min_rerank_score` | CFG:18 | `0.6` | C:109 | `null` | CFG diverso dal default; `HS_CFG_RECALL_MIN_RERANK_SCORE` | MB:167 (`multi_recall`, da REC:297; solo con 2 o più bank) | nella mod | PRESERVE | VERIFIED |
| `recall_min_semantic` | CFG:19 | `null` | C:117 | `null` | `HS_CFG_RECALL_MIN_SEMANTIC` | RL:114 (`build_recall_payload`, da REC:277) | nella mod | PRESERVE | VERIFIED |
| `recall_min_keyword` | CFG:20 | `null` | C:118 | `null` | `HS_CFG_RECALL_MIN_KEYWORD` | RL:115 (`build_recall_payload`, da REC:277) | nella mod | PRESERVE | VERIFIED |
| `recall_min_reranker` | CFG:21 | `0.45` | C:119 | `null` | CFG diverso dal default; `HS_CFG_RECALL_MIN_RERANKER` | RL:116 (`build_recall_payload`, da REC:277) | nella mod | PRESERVE | VERIFIED |
| `recall_min_final` | CFG:22 | `null` | C:120 | `null` | `HS_CFG_RECALL_MIN_FINAL` | RL:117 (`build_recall_payload`, da REC:277) | nella mod | PRESERVE | VERIFIED |
| `recall_types` | CFG:23 | `["observation", "world", "experience"]` | C:123 | `[]` | CFG diverso dal default; `HS_CFG_RECALL_TYPES` | RL:99 (`build_recall_payload`, da REC:277) | nella mod | PRESERVE | VERIFIED |
| `recall_include_entities` | CFG:24 | `false` | C:128 | `false` | `HS_CFG_RECALL_INCLUDE_ENTITIES` | RL:109 (`build_recall_payload`, da REC:277) | nella mod | PRESERVE | VERIFIED |
| `recall_min_prompt_chars` | CFG:25 | `24` | C:129 | `20` | CFG diverso dal default; `HS_CFG_RECALL_MIN_PROMPT_CHARS` | REC:266 | nella mod | PRESERVE | VERIFIED |
| `recall_max_prompt_chars` | CFG:26 | `1500` | C:135 | `1500` | `HS_CFG_RECALL_MAX_PROMPT_CHARS` | REC:271 | nella mod | PRESERVE | VERIFIED |
| `recall_tags` | CFG:27 | `["claude-code"]` | C:136 | `["claude-code"]` | `HS_CFG_RECALL_TAGS` | RL:95 (da REC:277); fuori dagli hook: `ops/hindsight-reflect.sh:28` | nella mod e resta fuori | PRESERVE | VERIFIED |
| `recall_tags_match` | CFG:28 | `"any"` | C:137 | `"any"` | `HS_CFG_RECALL_TAGS_MATCH` | RL:96 (da REC:277); fuori dagli hook: `ops/hindsight-reflect.sh:29` | nella mod e resta fuori | PRESERVE | VERIFIED |
| `recall_result_filter_enabled` | CFG:29 | `true` | C:140 | `true` | `HS_CFG_RECALL_RESULT_FILTER_ENABLED` | REC:336 | nella mod | PRESERVE | VERIFIED |
| `recall_result_filter_model` | CFG:30 | `"gpt-5.6-luna"` | C:141 | `"gpt-5.6-luna"` | `HS_CFG_RECALL_RESULT_FILTER_MODEL` | REC:255, REC:340, REC:351 | nella mod | PRESERVE: valore `claude-haiku-5-5` via API Anthropic (ADR 0014) | VERIFIED |
| `recall_result_filter_timeout` | CFG:31 | `10` | C:142 | `10` | `HS_CFG_RECALL_RESULT_FILTER_TIMEOUT` | REC:342 | nella mod | PRESERVE | VERIFIED |
| `recall_result_filter_threshold` | CFG:32 | `0.8` | C:143 | `0.8` | `HS_CFG_RECALL_RESULT_FILTER_THRESHOLD` | REC:341 | nella mod | PRESERVE | VERIFIED |
| `recall_pending_ttl` | CFG:33 | `900` | C:147 | `900` | `HS_CFG_RECALL_PENDING_TTL` | REC:75 (passato a `consume_pending` e `discard_pending_if_present` di F) | si toglie al passaggio del recall | REMOVE: la domanda del recall trattiene il prompt fino al clic, al massimo 60 s | VERIFIED; INTENTIONAL CHANGE: niente TTL (ADR 0007) |
| `recall_timeout` | CFG:34 | `10` | C:148 | `6` | CFG diverso dal default; `HS_CFG_RECALL_TIMEOUT` | REC:287-289 (POST singolo bank), MB:163 | nella mod | PRESERVE | VERIFIED |
| `recall_rerank_timeout` | CFG:35 | `6` | C:156 | `6` | `HS_CFG_RECALL_RERANK_TIMEOUT` | MB:164 (`multi_recall`, da REC:297) | nella mod | PRESERVE | VERIFIED |
| `recall_debug_in_context` | CFG:36 | `false` | C:231 | `false` | `HS_CFG_RECALL_DEBUG_IN_CONTEXT` | REC:204, REC:211, REC:237 | nella mod | REPLACE: pannello di debug della mod | VERIFIED |
| `retain_overlap_turns` | CFG:38 | `1` | C:160 | `1` | `HS_CFG_RETAIN_OVERLAP_TURNS` | W:1008 | nella mod | PRESERVE | VERIFIED |
| `retain_tool_calls` | CFG:39 | `false` | C:161 | `false` | `HS_CFG_RETAIN_TOOL_CALLS` | W:662 (con `false` non entra nessun file né comando nella finestra) | nella mod | PRESERVE | VERIFIED |
| `retain_every_n_turns` | CFG:40 | `3` | C:162 | `3` | `HS_CFG_RETAIN_EVERY_N_TURNS` | W:395, W:1007; nome legacy `HS_RETAIN_EVERY_N` in C:238 | nella mod | PRESERVE | VERIFIED |
| `retain_max_files` | CFG:41 | `15` | C:163 | `15` | `HS_CFG_RETAIN_MAX_FILES` | W:694 (agisce solo con `retain_tool_calls` true) | nella mod | PRESERVE | VERIFIED |
| `retain_max_cmds` | CFG:42 | `10` | C:164 | `10` | `HS_CFG_RETAIN_MAX_CMDS` | W:695 (agisce solo con `retain_tool_calls` true) | nella mod | PRESERVE | VERIFIED |
| `retain_gate_model` | CFG:43 | `"gpt-5.6-luna"` | C:174 | `"gpt-5.6-luna"` | `HS_CFG_RETAIN_GATE_MODEL` | G:506; W:768 (solo testo del debug) | nella mod | PRESERVE: valore `gpt-5.6-luna` (ADR 0014) | VERIFIED |
| `retain_gate_timeout` | CFG:44 | `20` | C:175 | `15` | CFG diverso dal default; `HS_CFG_RETAIN_GATE_TIMEOUT` | G:505 | nella mod | PRESERVE | VERIFIED |
| `retain_jev_enabled` | CFG:45 | `true` | C:179 | `true` | `HS_CFG_RETAIN_JEV_ENABLED` | G:609 | nella mod | PRESERVE | VERIFIED |
| `retain_jev_threshold` | CFG:46 | `0.47` | C:180 | `0.47` | `HS_CFG_RETAIN_JEV_THRESHOLD` | G:625; W:772 (solo testo del debug) | nella mod | PRESERVE | VERIFIED |
| `retain_jev_timeout` | CFG:47 | `5` | C:181 | `5.0` | `HS_CFG_RETAIN_JEV_TIMEOUT` | G:615 | nella mod | PRESERVE | VERIFIED |
| `retain_debug_in_context` | CFG:48 | `false` | C:185 | `false` | `HS_CFG_RETAIN_DEBUG_IN_CONTEXT` | W:1072, W:1085, W:1261, W:1318 | nella mod | REPLACE: pannello di debug della mod | VERIFIED |
| `promote_model` | CFG:50 | `"gpt-5.6-luna"` | C:191 | `"gpt-5.6-luna"` | `HS_CFG_PROMOTE_MODEL` | fuori dagli hook: `ops/hindsight-promote.py:203` | nella mod con gli strumenti, dopo il retain | PRESERVE | VERIFIED |
| `reflect_budget` | CFG:52 | `"high"` | C:192 | `"mid"` | CFG diverso dal default; `HS_CFG_REFLECT_BUDGET` | fuori dagli hook: `ops/hindsight-reflect.sh:26` | nella mod con gli strumenti, dopo il retain | PRESERVE | VERIFIED |
| `reflect_max_tokens` | CFG:53 | `4096` | C:193 | `2000` | CFG diverso dal default; `HS_CFG_REFLECT_MAX_TOKENS` | fuori dagli hook: `ops/hindsight-reflect.sh:27` | nella mod con gli strumenti, dopo il retain | PRESERVE | VERIFIED |
| `retain_mission` | CFG:55 | `"Le conversazioni di questo progetto son…` | — | — | non in DEFAULTS: `load_config` la ignora (C:359) | fuori dagli hook: `ops/hindsight-set-mission.sh:33` (legge il JSON, non `load_config`); `tools/hindsight-check.sh:259` | nella mod con gli strumenti, dopo il retain | PRESERVE | VERIFIED |
| `reflect_mission` | CFG:57 | `"Fornisci memoria a lungo termine per Cl…` | — | — | non in DEFAULTS: `load_config` la ignora (C:359) | fuori dagli hook: `ops/hindsight-set-mission.sh:33`; `tools/hindsight-check.sh:259` | nella mod con gli strumenti, dopo il retain | PRESERVE | VERIFIED |
| `observations_mission` | CFG:59 | `"IMPORTANTE: scrivi OGNI observation in …` | — | — | non in DEFAULTS: `load_config` la ignora (C:359) | fuori dagli hook: `ops/hindsight-set-mission.sh:33` | nella mod con gli strumenti, dopo il retain | PRESERVE | VERIFIED |
| `debug_log_enabled` | CFG:61 | `true` | C:227 | `false` | CFG diverso dal default; `HS_CFG_DEBUG_LOG_ENABLED` | DBG:27 (`debug_enabled`, usata da `debug_log` in REC, FC, W); `tools/hindsight-check.sh:437` (solo controllo del default) | nella mod | REDESIGN: interruttore del log della mod | VERIFIED |
| `debug_log_file` | CFG:62 | `""` | C:228 | `""` | bloccata nella config di progetto (C:307); `HS_CFG_DEBUG_LOG_FILE` | DBG:34 (`_log_path`) | nella mod | REDESIGN: file del log della mod; il paletto di progetto resta | VERIFIED |
| `mental_model_max_tokens` | CFG:64 | `1024` | C:194 | `1024` | `HS_CFG_MENTAL_MODEL_MAX_TOKENS` | fuori dagli hook: `ops/hindsight-mental-models.sh:112` | nella mod con gli strumenti, dopo il retain | PRESERVE | VERIFIED |
| `mental_models_inject_max_chars` | CFG:65 | `9500` | C:217 | `9500` | `HS_CFG_MENTAL_MODELS_INJECT_MAX_CHARS` | MM:128 | nella mod | PRESERVE | VERIFIED |
| `mental_models_inject_on_start` | CFG:66 | `true` | C:195 | `false` | CFG diverso dal default; `HS_CFG_MENTAL_MODELS_INJECT_ON_START` | MM:36 | nella mod | PRESERVE | VERIFIED |
| `mental_models_inject_ids` | CFG:67 | `["user-profile", "project-conventions"]` | C:196 | `["user-profile", "project-conventions"]` | `HS_CFG_MENTAL_MODELS_INJECT_IDS` | MM:43, MM:50 | nella mod | PRESERVE | VERIFIED |
| `mental_models` | CFG:71 | `[{"id": "user-profile", "name": "Profilo…` | C:218 | `[]` | CFG diverso dal default; `HS_CFG_MENTAL_MODELS` | fuori dagli hook: `ops/hindsight-mental-models.sh:97`; `tools/hindsight-check.sh:283` | nella mod con gli strumenti, dopo il retain | PRESERVE | VERIFIED |
| `knowledge_pages` | CFG:92 | `[{"name": "Feature Work", "source_query"…` | C:224 | `[]` | CFG diverso dal default; `HS_CFG_KNOWLEDGE_PAGES` | fuori dagli hook: `ops/hindsight-mental-models.sh:155` (MM non la legge: inietta gli id di `mental_models_inject_ids`) | nella mod con gli strumenti, dopo il retain | PRESERVE | VERIFIED |
| `api_url` | — | — | C:60 | `"http://127.0.0.1:8888/v1/default/banks/…` | bloccata nella config di progetto (C:307); `HS_CFG_API_URL` | ramo legacy: `retain_bank_url` C:558 e `recall_bank_urls` C:568,577 (da REC:276, FC:74, W:1036, W:1161); MM:43; fuori dagli hook: `tools/hindsight_export.py:139`, `tools/hindsight_import.py:127`, `tools/hindsight-check.sh:14` | la mod non la porta (punto 7); resta in C finché la usano gli strumenti | REMOVE | VERIFIED |
| `failcheck_enabled` | — | — | C:89 | `true` | `HS_CFG_FAILCHECK_ENABLED` | FC:55 | nella mod | PRESERVE | VERIFIED |
| `failcheck_window_hours` | — | — | C:90 | `24` | `HS_CFG_FAILCHECK_WINDOW_HOURS` | FC:81 | nella mod | PRESERVE | VERIFIED |
| `failcheck_timeout` | — | — | C:91 | `3` | `HS_CFG_FAILCHECK_TIMEOUT` | FC:83 | nella mod | PRESERVE | VERIFIED |
| `failcheck_page_limit` | — | — | C:94 | `100` | `HS_CFG_FAILCHECK_PAGE_LIMIT` | FC:101 | nella mod | PRESERVE | VERIFIED |
| `recall_pending_dir` | — | — | C:146 | `"cache_dir() + \"/hs-recall-pending\""` | bloccata nella config di progetto (C:307); `HS_CFG_RECALL_PENDING_DIR` | REC:74; RCD:118 (solo con `HINDSIGHT_RECORD=1`) | si toglie al passaggio del recall | REMOVE: la mod tiene i pending in `$.store`, senza cartella | VERIFIED |
| `retain_window_max_chars` | — | — | C:167 | `10000` | `HS_CFG_RETAIN_WINDOW_MAX_CHARS` | W:713 (`window_max_chars`), G:512; validata in C:314,332-336 | nella mod | PRESERVE | VERIFIED |
| `mental_model_inject_banks` | — | — | C:223 | `["auto", "core"]` | bloccata nella config di progetto (C:307); `HS_CFG_MENTAL_MODEL_INJECT_BANKS` | MM:46; fuori dagli hook: `tools/hindsight-check.sh:302` (controlla solo la forma) | nella mod | PRESERVE | VERIFIED |

### Variabili d'ambiente lette dai file che vanno nella mod (parti 3a e 3b)

Nomi trovati nei file di hook e di `lib/`, righe da `git grep -w` al tag, senza i commenti, al
massimo 6 per riga (parte 3a). Mancano le variabili interne della shell e quelle lette con un nome
costruito a runtime (`HS_CFG_<CHIAVE>`, sopra). Parte 3b: «Chi la imposta» al tag, destino e proposta.

| Variabile | Righe | Chi la imposta | Destino | Proposta | Stato |
|---|---|---|---|---|---|
| `HINDSIGHT_API_URL` | C:237 | nessuno in produzione (né HJ, né `mise.toml`, né unit systemd); solo i test (`test_hindsight_recall_hook.py:196`, `test_hindsight_mm_inject.py:84`) o l'utente a mano; `ops/hindsight-set-mission.sh:21` la legge per conto suo (fuori dagli hook) | da rimuovere (solo per i test) | REMOVE | VERIFIED |
| `HS_RETAIN_EVERY_N` | C:238 | solo i test (`test_hindsight_check_migrated.py:204`) | da rimuovere (solo per i test) | REMOVE | VERIFIED |
| `HS_CONFIG_FILE` | C:10, C:586 | solo i test (`test_hindsight_check_migrated.py`, `test_inject_core_behavior.py`); letta anche da `hooks/bin/inject-core-behavior.sh:37-38` | da rimuovere (solo per i test) | REMOVE | VERIFIED |
| `CLAUDE_PROJECT_DIR` | C:7, C:285, C:286, C:501 | Claude Code (la passa agli hook); letta anche da `hooks/bin/inject-core-behavior.sh:41` e `tools/hindsight-check.sh:10` | nella mod | REPLACE: radice del progetto dalla piattaforma (`(await $.session.repo())?.root`, fuori da git `$.session.root()`, ADR 0005; all'avvio `root()` vale `CLAUDE_PROJECT_DIR`, spike ICH-191 §7); il bank resta sul `cwd` dell'evento | VERIFIED |
| `XDG_CACHE_HOME` | C:36, C:48, hs-python.sh:14 | sistema o shell dell'utente (standard XDG); i test la puntano a una cartella temporanea; `hs-python.sh:14` e `tools/hindsight-check.sh:180` la leggono (fuori dagli hook) | la mod non la legge; resta per `hs-python.sh` in Trinity | REPLACE: `$.store` della mod | VERIFIED |
| `HINDSIGHT_RECORD` | FC:46, MM:27, REC:33, W:57, RCD:3 | l'utente nella shell, solo per registrare i golden del porting (ICH-173); i test | resta fuori con il recorder (punto 2) | PRESERVE | VERIFIED |
| `HOOK_INPUT` | FC:27, FC:28, FC:60, FC:67, REC:17, REC:18 | l'hook stesso: REC:17 e FC:27 leggono lo stdin e lo esportano; W lo eredita nel processo `--deferred`; `tools/hindsight-check.sh:240` per le prove manuali | da rimuovere | REPLACE: evento dell'hook della mod | VERIFIED |
| `HS_INVALIDATE_PENDING_DIR` | RCD:120, G:838, G:839 | solo i test (`test_hindsight_retain_gate.py:1529`); in produzione vale `cache_dir()/hs-invalidate-pending` | da rimuovere (solo per i test) | REMOVE | VERIFIED |
| `HS_RETAIN_PENDING_DIR` | RCD:119, G:669, G:670 | solo i test (`test_hindsight_recall_hook.py:204`, `test_hindsight_retain_gate.py`); in produzione vale `cache_dir()/hs-retain-pending` | da rimuovere (solo per i test) | REMOVE | VERIFIED |
| `HS_RETAIN_OUTBOX_DIR` | W:260, W:262, RCD:117 | solo i test (`test_hindsight_recall_hook.py:214`, `test_hindsight_recorder.py:371`); in produzione vale `cache_dir()/hs-retain-outbox` | da rimuovere (solo per i test) | REMOVE | VERIFIED |
| `HS_RETAIN_STATE_DIR` | W:245, W:246, RCD:122 | solo i test (`test_hindsight_recall_hook.py:215`, `test_hindsight_check_migrated.py:127`, `test_hindsight_recorder.py:372`); in produzione vale `cache_dir()` | da rimuovere (solo per i test) | REMOVE | VERIFIED |
| `HS_RETAIN_FORCE` | W:391, W:424, W:1020 | i test (`test_hindsight_recall_hook.py:216`) e `tools/hindsight-check.sh:240` (diagnostica manuale, per saltare il throttle ogni N turni); in produzione mai impostata | da rimuovere (solo test e check) | REMOVE | VERIFIED |
| `HS_OPENAI_URL` | W:1404, F:23 | i test (`test_hindsight_recall_hook.py:197`) e `tools/hindsight-check.sh:242` (stub locale del modello); in produzione mai impostata | da rimuovere (solo per i test) | REMOVE | VERIFIED |
| `OPENAI_API_KEY` | F:125, F:127, RCD:46 | shell di login dell'utente (sulla VPS non la vedono i servizi systemd); i test usano un valore finto; `mise.toml:55` la passa al server, `ops/hindsight-promote.py:170` la legge (fuori dagli hook) | nella mod e resta fuori | REDESIGN: serve al gate con luna (ADR 0014); la chiave da `userConfig` sensitive | VERIFIED |
| `TYPESAFE_API_KEY` | RCD:46, G:19, G:461, G:463 | shell dell'utente sul PC (sulla VPS non c'è); la mod la riceverà da `userConfig` sensitive o dall'ambiente (PLAYBOOK §13) | nella mod | REDESIGN: serve a Jev, che resta nel gate (ADR 0014); la chiave da `userConfig` sensitive | VERIFIED |
| `VOYAGE_API_KEY` | FC:302, MB:11, MB:123, MB:125, RCD:46 | shell di login dell'utente; `mise.toml:169` la passa al server (fuori dagli hook); FC:302 la nomina solo in un avviso | nella mod | REDESIGN: chiave da `userConfig` sensitive | VERIFIED |
| `HS_PLUGIN_ROOT` | hs-python.sh:28, hs-python.sh:29, hs-python.sh:30, hs-python.sh:45 | `hs-python.sh` la calcola da sé (`BASH_SOURCE`) | resta fuori | PRESERVE | VERIFIED |
| `HS_CACHE_DIR` | FC:33, MM:23, REC:22, hs-python.sh:14, hs-python.sh:18, hs-python.sh:19 | `hs-python.sh:14,21` la esporta (da `XDG_CACHE_HOME` o `~/.cache`); REC:22, FC:33, MM:23 la usano solo per il file di stderr dell'heredoc Python | resta fuori | PRESERVE (nella mod non serve) | VERIFIED |
| `API_URL` | W:1161 (bank di scrittura: vince su `retain_bank_url`) | solo i test (`test_hindsight_recall_hook.py`:217); `ops/hindsight-set-mission.sh`:40 la legge per conto suo | da rimuovere (solo test) | REMOVE: nome generico, una `API_URL` nella shell dell'utente dirotterebbe le scritture (punto 7) | VERIFIED |

### Note della parte 3b

Note scritte prima del Gate A: dove contraddicono la sezione «Matrice approvata», vale la matrice.

- Nessuna chiave è senza lettori. Nove chiavi sono lette solo fuori dagli hook: `mental_models`, `knowledge_pages`, `mental_model_max_tokens`, `promote_model`, `reflect_budget`, `reflect_max_tokens` e le tre mission (non nei `DEFAULTS`).
- `retain_max_files` e `retain_max_cmds` (W:694-695) contano solo con `retain_tool_calls` a true; in CFG è false, quindi oggi non hanno effetto.
- `api_url`: nessuna fonte la imposta in produzione (non è in CFG; `HINDSIGHT_API_URL` la impostano solo i test). Resta il ramo di compatibilità `_api_url_explicit`, usato da MM e da `tools/`. Destino: la mod non la porta (punto 7, REMOVE).
- Variabili impostate solo dai test: le `HS_*_DIR` dei pending, dell'outbox e dello stato, `HS_CONFIG_FILE`, `HS_RETAIN_EVERY_N`, `HINDSIGHT_API_URL`, `API_URL`. `HS_RETAIN_FORCE` e `HS_OPENAI_URL` le imposta anche `tools/hindsight-check.sh` (righe 240, 242).
- `bank` ha una sotto-chiave fuori dai `DEFAULTS`, `promote_exclude_banks`, letta da `ops/hindsight-promote.py`:125. `inject-core-behavior.sh` (27-28, 43, 45) rilegge `recall_enabled` e `retain_enabled` con una regex, fuori da C (destino legato a ICH-174).

## Codice morto (parte 5a: `vulture`)

Comando, sulla copia del tag estratta con `git archive`:
`mise x pipx:vulture -- vulture hooks/hindsight --min-confidence 60 --exclude '*/test_*.py,*/benchmark/*'`
(vulture 2.16). Test e benchmark sono esclusi perché un uso solo nei test non conta.

Esito: 17 segnalazioni, nessun codice morto confermato. `vulture` non legge gli heredoc Python
dentro gli `.sh`: quasi tutte le segnalazioni sono funzioni usate dall'heredoc di REC.

| Segnalazione | Chiamante trovato | Esito |
|---|---|---|
| `multi_recall` (MB:158) | REC:46 (import), REC:297 | usata |
| `route_results` (F:160) | REC:52 (import), REC:337 | usata |
| `consent_decision` (F:288) | REC:48 (import), REC:246 | usata |
| `discard_pending_if_present` (F:426) | REC:50 (import), REC:182, REC:258 | usata |
| `build_recall_payload` (RL:84) | REC:55 (import), REC:277 | usata |
| `retain_at_prompt` (W:1675) | REC:131, dopo il caricamento per path di W (REC:124-130) | usata |
| `gate_output` (W:1469) | REC:153, REC:172, REC:174 | usata |
| attributi `consent_output`, `saved`, `stop_here` (W:1450-1453, 1739-1742, 1762-1765) | letti da REC:112-115, REC:179-186 | usati |
| attributo `whitespace_split` (W:561) | opzione di `shlex.shlex`, letta dalla libreria standard | falso positivo |

Restano da fare nella parte 5b: i chiamanti per funzione della parte 2b e la copertura con
`coverage`, che non misura il codice nei subprocess. La suite dei test non è stata lanciata:
sulla VPS i test possono scrivere nella cache di Trinity usata dalle sessioni vive (da controllare).

## Copertura e test (parte 5b)

Esecuzione sulla VPS, 2026-10-17, sulla copia del tag estratta con `git archive legacy-baseline`
in `~/.claude/tmp/ich184/5b/src`. Isolamento: namespace di rete senza uscita (`unshare -rn`, solo
`lo`), ambiente pulito (`env -i`), `HOME` e `XDG_CACHE_HOME` temporanei, nessuna chiave API.
Strumento: `coverage` 7.16.2 in un venv temporaneo, con rami e `patch = subprocess`. Script:
`~/.claude/tmp/ich184/5b/run.sh`; log: `~/.claude/tmp/ich184/5b/run.log`.

- **Esito:** 271 test in 57 s; 1 fallito, 1 saltato.
  - Fallito `test_plugin_identity_from_canonical_remote` (`test_hindsight_check_migrated.py`:399): vuole che la radice del plugin sia un clone git con `origin`, e la copia di `git archive` non lo è. È un limite della copia, non del legacy. Prossima prova: copia con `git clone` locale al tag.
  - Saltato: il test solo Windows di `test_hindsight_recorder.py`:349.
- **Isolamento:** i test hanno scritto solo nella cache temporanea (`~/.claude/tmp/ich184/5b/home/.cache/trinity`); dal namespace il server su `127.0.0.1:8888` non era raggiungibile.

Copertura dei file che vanno nella mod (processo dei test più sottoprocessi Python):

| File | Istruzioni | Mancanti | Rami | Rami parziali | Copertura |
|---|---|---|---|---|---|
| W | 777 | 68 | 298 | 40 | 89% |
| C | 229 | 34 | 104 | 8 | 84% |
| G | 338 | 10 | 112 | 5 | 97% |
| F | 231 | 27 | 64 | 5 | 89% |
| MB | 103 | 26 | 36 | 3 | 73% |
| RL | 57 | 8 | 26 | 5 | 84% |
| S | 4 | 0 | 0 | 0 | 100% |
| RCD | 261 | 21 | 56 | 5 | 91% |
| DBG | 32 | 8 | 6 | 2 | 74% |
| LCK | 53 | 15 | 8 | 3 | 70% |

Fuori dalla mod, toccati dai test: `benchmark/hindsight_retain_gate_bench.py` 59%, `benchmark/retain_gate_jev_bench.py` 17%, `ops/hindsight-promote.py` 31%.

Limiti:

- REC, FC e MM passano il loro Python dallo stdin (`"$HS_PY" <<'PY'`, REC:22, FC:33, MM:23): `coverage` non lo collega a un file, quindi la copertura dei tre hook non è misurata. I test li eseguono comunque.
- Le righe mancanti per file si leggono con `coverage report -m` sui dati in `~/.claude/tmp/ich184/5b/cov/`, fuori dal repo.

## Comportamenti (parte 4a: allegato A sui file cambiati dopo `df0b7f6`)

Citazioni dell'allegato A su EU, MM, HJ, `inject-core-behavior.sh` e `core-behavior.md`, rilette al tag.
Le citazioni sugli altri file passano nella parte 4b.

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| A.8, EU:2-6 | nessun avvio locale del server | EU:4-6 | VERIFIED |
| A.10, EU:11-44 | sonda MCP `127.0.0.1:8888/mcp/trinity-project/` per 40 s; con `HINDSIGHT_SSH_TUNNEL` apre `ssh -N -L 8888 -L 9999` | URL EU:11; 40 s EU:13; sonda `initialize` con timeout 2 s EU:25-33; tunnel EU:39-51 (`ssh` EU:45-48) | VERIFIED con righe nuove: EU:11-62 |
| nessuna (comportamento nuovo) | se 15 s dopo l'avvio del tunnel la porta è ancora chiusa, EU smette di aspettare e avvisa | EU:14-19, 58-61 | VERIFIED |
| nessuna (comportamento nuovo) | EU esce sempre con 0; se il server non risponde stampa un avviso | EU:7, 64-65 | VERIFIED |
| A.10, MM:31-149 | inietta `user-profile` e `project-conventions` dal core con GET `?detail=content`, tetto 9500 caratteri | interruttore MM:36-37; bersagli MM:42-56; id da `mental_models_inject_ids` (CFG:67-70); GET MM:72; timeout 2 s, 3 s per la prima richiesta (MM:66, 94); tetto MM:128; output MM:150 | VERIFIED con righe nuove: MM:36-150 |
| A.10 e A.11, `hooks/bin/inject-core-behavior.sh`:19-44 | regole manuali RECALL/RETAIN iniettate con i flag a false | lettura dei flag :19-46; scelta dei blocchi :48-56 | VERIFIED con righe nuove: :19-56 |
| nessuna (comportamento nuovo) | `inject-core-behavior.sh` legge i flag riga per riga, non come JSON: con un file JSON rotto C ignora il file intero (C:350-354), lo script bash no | :24 (commento `ponytail:`) | VERIFIED; punto per il rapporto della parte 6 |
| A.10, `core-behavior.md`:149-198 | blocchi manuali e formato del retain | `RECALL:manual` 149-164; `RETAIN:manual` 166-184; formato di `mcp__hindsight__retain` 186-198 | VERIFIED (file uguale a `df0b7f6`) |
| A.8, HJ:8, 26, 52, 57 | timeout degli hook: ensure-up 50, mm-inject 25, recall 60, failcheck 30 s | stesse righe | VERIFIED |
| A.10, HJ:22-26 | mm-inject solo con il matcher `startup` | HJ:22-26 | VERIFIED |

## Comportamenti (parte 4b: allegato A sugli altri file e comportamenti della issue)

Righe rilette al tag. A.6 e i comportamenti della issue li ha controllati l'orchestratore; le altre
sezioni cinque subagenti in sola lettura, con controlli a campione dell'orchestratore. Sigle in più
in A.7 e A.8: HD = `lib/hindsight_debug.py`, TC = `tools/hindsight-check.sh`, HP = `lib/hs-python.sh`,
PR = `ops/hindsight-promote.py`, FL = `lib/hindsight_file_lock.py` (tutti sotto `hooks/hindsight/`).

### A.1 Finestre e turni

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| W:385-415; CFG:40 | il retain scatta ogni 3 prompt valutati | `retain_every_n_turns` CFG:40 = 3; `should_retain_now` incrementa `stop_count` e ritorna `cnt % every_n == 0` W:411-415 | VERIFIED |
| (senza righe) | `HS_RETAIN_FORCE` salta il throttling senza far avanzare il contatore | `force` ritorna True prima dell'incremento W:391-392, 396-397; lettura env W:1020-1021 | VERIFIED con righe nuove |
| CFG:38; W:1007-1009 | la finestra copre 3+1 = 4 turni (`retain_overlap_turns`) | `retain_overlap_turns` CFG:38 = 1; `window_turns` = every_n + overlap W:1007-1009 | VERIFIED |
| W:460-469 | finestre consecutive condividono 1 turno | commento sull'overlap W:464-466; calcolo reale 3+1 in W:1007-1009 | VERIFIED |
| W:21 | l'ultimo turno di una sessione non viene mai valutato | docstring: «L'ultimo turno di una sessione non ha un prompt dopo: non viene valutato» W:21 | VERIFIED |
| HJ | non c'è hook Stop né SessionEnd; fino a 3 turni dopo l'ultimo multiplo di 3 si perdono | eventi in HJ:3, 39, 48, 69, 77 (`SessionStart`, `SubagentStart`, `UserPromptSubmit`, `PostToolUse`, `Notification`); il «3» è un'inferenza da W:411-415 e W:21 | VERIFIED per HJ; il «3» è un'inferenza |
| W:483-511 | un turno inizia con `user` di testo umano, non vuoto dopo `strip_memory_block` e non iniziante con «<» | `_human_user_text` W:483-492; confini in `slice_last_turns_by_user_boundary` W:495-511 | VERIFIED |
| W:317-336 | `drop_unanswered_tail` toglie il prompt appena inviato | toglie i `user` dopo l'ultimo `assistant` W:317-336 | VERIFIED |
| W:997-1000 | al primo prompt l'esito è `no_transcript` | senza `assistant` `drop_unanswered_tail` ritorna `[]` W:330-331; skip `no_transcript` W:997-1000 | VERIFIED |
| W:223-239 | si leggono solo le ultime 200 righe del transcript | `load_transcript(..., max_lines: int = 200)` W:223; `readlines()[-max_lines:]` W:229 | VERIFIED |
| C:167; W:700-757 | budget 10.000 caratteri, priorità all'ultimo prompt e all'ultima risposta | `retain_window_max_chars` 10000 C:167 (assente in CFG); priorità in `build_content_chunk` W:707-710, 726, 733-748 | VERIFIED |
| CFG:39 | tool call escluse | `retain_tool_calls` false CFG:39; ramo `tool_use` attivo solo se vero W:661-663 | VERIFIED |
| W:620-697 | esiti dei Bash falliti e righe dei test entrano sempre | `command_outcome` fuori dal ramo `retain_tool_calls` W:640-644, 679-682; ma tetto W:686-691 e scartati se manca spazio W:734-737 | VERIFIED |
| W:128, 339-357 | `turn_incomplete`: ultimo `assistant` con `tool_use` oppure rifiuto/interruzione dell'utente | `USER_STOP_PREFIXES` W:128; funzione W:339-357 | VERIFIED |
| W:1001-1005 | il turno si salta prima del throttling e rientra nella finestra dopo | skip prima di `should_retain_now` (W:1003-1005 contro W:1021); rientro nella finestra successiva: docstring W:340-343 | VERIFIED |

### A.2 Gate del retain

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| G:128-154 | una chiamata LLM con `GATE_PROMPT` | `GATE_PROMPT` G:128-154; una sola `api_call` G:509-516 | VERIFIED |
| G:392-403 | input = finestra + memorie esistenti | `gate_input`: «Session window» più «Existing memories» G:392-403 | VERIFIED |
| G:94-124 | schema strict `GATE_SCHEMA` con 8 campi; `durable_claims` max 5 | 8 chiavi G:100-112; `maxItems: 5` G:103; `required` G:114-123; `strict` True in F:139 | VERIFIED |
| CFG:43-44 | modello `gpt-5.6-luna`, timeout 20 s | `retain_gate_model` CFG:43; `retain_gate_timeout` CFG:44 = 20 (default di C:175 è 15) | VERIFIED |
| F:23, 117-157 | chiamata `urllib` POST a `api.openai.com/v1/chat/completions`, Bearer `OPENAI_API_KEY`, `response_format` `json_schema` strict | URL F:23; chiave F:125-127; body F:128-142; Bearer F:147; `urlopen` F:154 | VERIFIED |
| F:23 | URL sovrascrivibile con `HS_OPENAI_URL` | `os.environ.get("HS_OPENAI_URL", ...)` F:23; solo da env F:21-22 | VERIFIED |
| G:509-516 | chiamata del gate | `api_call(model, GATE_PROMPT, gate_input(...), ..., GATE_SCHEMA, timeout)` G:509-516; `api_call` = `api_json` G:495 | VERIFIED |
| (senza righe) | niente LiteLLM | nessuna occorrenza di `litellm` in F e G (ricerca testuale) | VERIFIED |
| G:186-389 | candidati di dedup: recall sui `recall_banks`, solo `world`/`experience`, top-8 | `DEDUP_CANDIDATE_TYPES` G:194; `max_candidates` = 8 G:349; payload G:371-376; banche da `recall_bank_urls` W:1036, C:563-569 | VERIFIED |
| G:186-389 | completamento per documento con GET `/memories/list?document_id&state=valid`, fino a 40 | GET con `document_id` e `state=valid` G:264-267; `DEDUP_MAX_TOTAL_CANDIDATES` = 40 G:241; tetto 20 fatti per documento G:240 | VERIFIED |
| W:1149 | estrazione sul server asincrona (`async:true`) | `payload = {"items": [item], "async": True}` W:1149 | VERIFIED |
| MISE:84-86; CFG:55 | server: `gpt-5.6-luna`, provider `openai-responses`, con `retain_mission` | `RETAIN_LLM_PROVIDER` MISE:84, `RETAIN_LLM_MODEL` MISE:85; `retain_mission` CFG:55 | VERIFIED |
| G:637-646; W:1135-1136 | il client mette claims e preview in testa alla finestra | `claims_content` G:637-639; `guided_content` G:642-646; uso W:1135-1136 | VERIFIED |
| G:602-608; W:1052-1081 | errore tecnico o schema violato → nessun salvataggio | `except` ritorna `skip`/`gate_error` G:602-608; ramo `gate.error` ritorna senza POST W:1052-1081 | VERIFIED |

Note

- A.1, esiti Bash (W:620-697): «entrano sempre» vale solo rispetto a `retain_tool_calls`; sono limitati da `OUTCOMES_MAX_CHARS` (W:686-691) e tolti se i turni protetti non hanno spazio (W:734-737).
- A.1, «fino a 3 turni si perdono»: nessuna riga lo dice; è dedotto da W:21 e W:411-415 (al più 2 valutazioni non multiple di 3 più l'ultimo turno).
- A.2: il server ignora `limit` e il top-8 lo applica il client con il ciclo G:379-388 (docstring G:365-366); in più, su errore tecnico del gate il contatore torna indietro di 1 (W:419-439, 1031-1033), fatto non citato nell'allegato.
- Nel PLAYBOOK la citazione «C:167» punta a `retain_window_max_chars`, presente solo nei default di `hindsight_config.py`, non in `hindsight.config.json`.

### A.3 JEV

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| G:414-415 | POST `https://api.typesafe.ai/v1/systemone`, modello `jev-latest` | URL G:414; modello G:415; metodo POST G:474 | VERIFIED |
| G:461-463 | Chiave `TYPESAFE_API_KEY` | `os.environ.get("TYPESAFE_API_KEY")` G:461; `RuntimeError` se assente G:462-463 | VERIFIED |
| G:417-487 | 10 domande `"noul"` sulla finestra | 10 chiavi in `QUESTIONS` G:423-434; `"type": "noul"` G:468 | VERIFIED |
| G:417-487 | Ogni risposta è una probabilità 0–1 | validazione `0 <= p <= 1` con `ValueError` G:483-485 | VERIFIED |
| G:439-446 | F1 = max(radice, scartato, vincolo) × (1−effimero) × (1−recuperabile dal repo) | `jev_score` G:439-446, formula identica | VERIFIED |
| CFG:46; G:625 | Soglia 0.47 | `retain_jev_threshold` 0.47 CFG:46; default 0.47 e confronto `<` G:625 | VERIFIED |
| CFG:47 | Timeout 5 s | `retain_jev_timeout` 5 CFG:47; default 5 G:615 | VERIFIED |
| G:73-91 | Ternario del gate `retain`/`skip`/`uncertain` | `GATE_ACTIONS` G:73; `REASONS_BY_ACTION` G:75-91 | VERIFIED |
| G:609-610 | Jev solo sui `retain` | ritorno anticipato se `action != "retain"` o Jev spento G:609-610 | VERIFIED |
| G:625-626 | Sotto soglia → `skip` `jev_rejected` | G:625-626 | VERIFIED |
| G:617-624 | Errore, timeout o chiave assente → `skip` `gate_error` | `except Exception` G:618-624; la chiave assente solleva in G:463 | VERIFIED |

### A.4 `uncertain` e consenso

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| W:1177-1185 | `uncertain` o context vuoto → `save_retain_pending`; senza pending non si chiede e non si salva | `needs_context` W:1177; condizione W:1178; salvataggio e uscita W:1179-1185 | VERIFIED |
| G:728-739 | `save_retain_pending` salva la POST pronta in `hs-retain-pending` | G:728-739; directory G:667-670 | VERIFIED |
| F:300-304, 348-391 | File `<sha256(session\0cwd)>.json` | `_pending_path` F:300-304 (digest troncato a 32 caratteri hex, F:303); `save_pending` F:348-391 | VERIFIED |
| W:1189-1260 | Canale `systemMessage` visibile («Hindsight: Vuoi che salvi questa memoria? — … (sì/no)») | `visible` W:1239-1240; `systemMessage` W:1254; testo domanda W:1190 | VERIFIED |
| W:1189-1260 | Canale `additionalContext`: Claude chiude la risposta con la domanda | `instruction` W:1191-1197; `additionalContext` W:1257; "very last thing" W:1193 | VERIFIED |
| W:1199-1230 | Con context vuoto: «Salvo questa memoria con context «<PROPOSTA>»? (sì / no / context: …)» | testo per `retain` W:1206; per `uncertain` senza context il testo è diverso, W:1219-1222 | VERIFIED |
| REC:98-105 | Esito da outbox fuso nel JSON se pronto entro 3 s | `RETAIN_PICKUP_BUDGET_S = 3.0` REC:105; commento REC:98-104 | VERIFIED |
| REC:147-167 | `emit` fonde `systemMessage` e `additionalContext` dell'esito nel JSON del recall | `emit` REC:147-167; `gate_output(T0 + RETAIN_PICKUP_BUDGET_S)` REC:153 | VERIFIED |
| W:1469-1540 | Se l'outbox non è pronto, l'esito va al prompt dopo | `gate_output` con polling fino alla deadline e `carried_over` W:1509-1516 | VERIFIED |
| W:1696-1713 | Pickup al prompt successivo dell'esito non arrivato | `_read_outbox` W:1701; `picked_up` W:1707-1713 | VERIFIED |
| W:1714-1743 | Risposta al prompt successivo, sincrona | `handle_retain_consent` chiamato in linea W:1721-1724; esito W:1738-1743 | VERIFIED |
| G:742-826 | `handle_retain_consent` gestisce la risposta | G:742-826 | VERIFIED |
| F:261-285; G:673-683 | Sì: sì, ok, va bene, certo, procedi, yes, perfetto | `standalone_positive` F:270-271 (include anche `si`, `okay`, `vai`, `d accordo`, `si grazie`) | VERIFIED |
| F:261-285; G:673-683 | Anche «salvala» | `explicit_positive` con `salvala` G:678 | VERIFIED |
| G:661-664 | Anche `context: <testo>` | `RETAIN_CONTEXT_REPLY_RE` G:661-664; `retain_consent_context` G:686-692 | VERIFIED |
| G:771-797 | Dopo un sì: POST, timeout 10 s | `urlopen(..., timeout=10)` G:789; POST G:783-788 | VERIFIED |
| G:698-725, 771-797 | Context in ordine esplicito → gate → proposta nel transcript → repo/branch | G:771-781; funzioni `retain_context_from_transcript` G:698-708, `fallback_context` G:711-725 | VERIFIED |
| G:798-817 | POST fallita → pending ripristinato | `save_retain_pending` nell'`except` G:805-811; `restored` G:816 | VERIFIED |
| W:1607-1623 | Qualsiasi altro prompt scarta il pending con avviso | avviso solo su `reason == "new_prompt"` W:1614-1623; con «no» silenzioso W:1607 | VERIFIED |
| G:649, 746 | TTL retain `RETAIN_PENDING_TTL = 900.0`, non configurabile | costante G:649; default parametro G:746; nessuna chiave in CFG | VERIFIED |
| CFG:33 | `recall_pending_ttl` = 900 | CFG:33 | VERIFIED |
| REC:75, 248, 258 | `recall_pending_ttl` vale solo per i medium del recall | letto REC:75; `consume_pending` REC:248; `discard_pending_if_present` REC:258 | VERIFIED |

### A.5 Contraddizioni e invalidazione

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| G:105-108, 138-142, 548-571 | `contradicted` + `contradiction_reason` nella stessa chiamata del gate | schema G:105-108; prompt G:141-142; validazione G:548-571 | VERIFIED |
| W:817-879 | Domanda «Ritiro la memoria contraddetta? — «…» (bank X) Motivo: … (sì/no)» | composizione W:856-861; testo di testa nei marker W:1550-1551 | VERIFIED |
| W:817-879 | Mai automatica: serve un pending e la domanda | `ask_invalidation` agisce solo in `deferred` W:825-827; istruzione W:866-867 | VERIFIED |
| G:837-853 | Pending in `hs-invalidate-pending` | directory G:839; `save_invalidate_pending` G:842-853 | VERIFIED |
| G:856-916 | PATCH solo dopo un sì | `invalidate_memory` PATCH G:868-877; chiamato solo se `decision == "positive"` G:892-901 | VERIFIED |
| W:1637 | Ritiro reversibile | «Per ripristinarla: invalidate_memory con restore=true» W:1637 | VERIFIED |
| W:882-956, 1273-1276 | Con la domanda del retain già posta, il ritiro va al primo turno libero | `defer_invalidation` W:889-917; `ask_deferred_invalidation` W:920-956; chiamata W:1273-1276 | VERIFIED |
| MISE:225-226 | Sul server recency decay esponenziale a 60 giorni | `RECENCY_DECAY_FUNCTION = "exponential"` MISE:225; `HALFLIFE_DAYS = "60"` MISE:226 | VERIFIED |
| (assenza di codice) | Nessuna logica di obsolescenza nel client | grep di `recency`, `decay`, `halflife`, `obsolesc` in `hooks/` e CFG: nessuna occorrenza utile | VERIFIED |

Note

- Nessuna affermazione WRONG nelle tre sezioni.
- A.4, W:1199-1230: con context vuoto il `systemMessage` è diverso da quello classico (W:1242-1246, «il gate propone di salvare — …»); la domanda «Salvo questa memoria…» è solo in `additionalContext`.
- A.4: per `uncertain` senza context la domanda è «Vuoi che salvi… Context proposto: «<PROPOSTA>» (sì / no / context: …)» (W:1219-1222), non «Salvo…».
- A.4: `handle_invalidate_consent` usa lo stesso `RETAIN_PENDING_TTL` (G:881) e i ritiri rinviati scadono dopo lo stesso TTL (W:933).
- A.4: il file pending usa solo i primi 32 caratteri esadecimali dello sha256 (F:303).

### A.6 Recall

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| CFG:25; REC:266-268; C:129 | soglia `len(prompt.strip()) < 24`; default nel codice 20 | `strip()` in REC:71; confronto in REC:266-267; CFG:25 = 24; C:129 = 20 | VERIFIED |
| REC:270-274 | troncamento a 1500 caratteri | REC:270-274 (`recall_max_prompt_chars`, CFG:26) | VERIFIED |
| REC:242-264 | il consenso ai medium si gestisce prima della soglia | `consent_decision` in REC:246, esiti in REC:247-264, soglia dopo (REC:266) | VERIFIED |
| REC:279-295; CFG:34 | POST `/memories/recall`, timeout 10 s | un bank: REC:279-295 (`recall_timeout` in REC:287-289); più bank: `multi_recall` in REC:297 | VERIFIED |
| C:517-526 | nel repo Trinity `auto` = core, quindi 1 bank | `auto` vale il core quando l'identità git del cwd è quella del plugin (C:517-526) | VERIFIED |
| REC:329-334 | taglio a 3 risultati, 5 con più bank, prima del filtro | REC:329-334 (`recall_max_results`, `recall_max_results_multibank`) | VERIFIED |
| RL:84-122; CFG:13-28 | payload: `budget` mid, `max_tokens` 2048, tag `claude-code` any, `types`, `entities` null, `min_scores.reranker` 0.45 | `budget` RL:93; `max_tokens` RL:94; tag RL:95-96; `types` RL:99-101; `entities` null RL:109-110; `min_scores.reranker` RL:116-121 | VERIFIED |
| MB:52-88 | più bank in parallelo, al massimo 6 risultati per bank, dedup sul testo | un thread per bank MB:60-70; taglio per bank MB:61 (`recall_per_bank_candidates`, CFG:17 = 6); dedup MB:74-85 | VERIFIED |
| MB:31, 114, 194; CFG:18, 35 | rerank del client solo con più bank: Voyage REST, modello `rerank-2.5`, soglia 0.6, timeout 6 s | URL MB:31; modello e timeout di default MB:114-115; chiamata MB:194-195; CFG:18 = 0.6; CFG:35 = 6 | VERIFIED |
| MB:203-208 | se il rerank fallisce con la soglia attiva: zero risultati; senza soglia: alternanza dei bank | MB:201-208 (`rerank-failed-min-score`, lista vuota); MB:209-210 (`interleave-fallback`) | VERIFIED |
| F:240-252 | filtro rotto: inietta tutto | F:240-252: tutti i risultati in `automatic` con `route` `fail_open` e `confidence` high | VERIFIED |
| REC:388-397 | con almeno un high (o un bypass) entra solo quello; i medium cadono senza domanda | REC:388-397 (`emit_context` e poi `finish()`; commento della decisione in REC:389) | VERIFIED |
| REC:399-412 | solo medium: pending e domanda «Ho delle memorie che potrebbero essere utili…» | `save_pending` REC:400; testo della domanda REC:405; output REC:407 | VERIFIED |
| REC:195-239 | iniezione: «## Hindsight persistent memory (advisory, source: fresh)» con righe «- (type) testo» + trailer | righe REC:207, con `[entities: …]` se il risultato ha entità (REC:203-207); intestazione REC:225; trailer «Use as consultative context. Verify mutable facts against the repo.» REC:227 | VERIFIED |
| nessuna (dettaglio) | con `recall_debug_in_context` cambia l'intestazione e lo stesso blocco va anche in `systemMessage` | «## Hindsight recall debug» con modello, rotte e latenza REC:211-222; righe con `[route]` REC:205; `systemMessage` REC:237-238 | VERIFIED |
| REC:302-327 | marker del reranker degradato | REC:302-325: rerank multi-bank fallito o risultati senza `scores.reranker` (fallback RRF) → righe in `hs-reranker-degraded.log` | VERIFIED |
| F:172-177 | bypass del filtro se `scores.reranker` ≥ 0.8 | F:172-177 (soglia `recall_result_filter_threshold`, CFG:32) | VERIFIED |
| CFG:29-32 | filtro LLM acceso, modello `gpt-5.6-luna`, timeout 10 s | `recall_result_filter_enabled` CFG:29; modello CFG:30; timeout CFG:31; soglia del bypass CFG:32 | VERIFIED |
| F:25-75 | classificatore high/medium/low | motivi `CLASSIFIER_REASONS` F:25-34; schema strict `CLASSIFIER_SCHEMA` F:36-61 (`confidence` e `reason` a enum); `CLASSIFIER_PROMPT` F:63-75 | VERIFIED |
| F:189-239 | una chiamata per i candidati non bypassati; high entra, medium va al consenso, low cade | chiamata F:190-197; indici o campi non validi → eccezione, quindi ramo F:240 (F:198-219); high in `automatic`, medium in `optional`, low in `discarded` (F:226-231) | VERIFIED |
| MISE:165-186 | rerank del server: `litellm-sdk`, `voyage/rerank-3`, timeout 8 s, failover `rrf` | provider MISE:165; modello MISE:168; timeout MISE:174; failover MISE:186 | VERIFIED |

### A.7 Redazione dei segreti

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| W:575-613; S:25-59 | in produzione si redigono solo gli esiti dei Bash nella finestra del retain, prima di gate, Jev e POST | `command_outcome` W:575-613 (filtro righe W:580, comando W:596); chiamata da `summarize_window` W:642; gate W:1035 dopo `summarize_window` W:1010; pattern `OUTCOME_SECRET_PATTERNS` S:25-59; unici usi nel worker W:580, 596 | VERIFIED |
| S:23-24 | il dialogo non viene filtrato per scelta (fuori perimetro) | commento S:23-24 «il dialogo no (filtrarlo e' fuori perimetro)» | VERIFIED |
| (senza citazione) | il prompt del recall va in chiaro a Hindsight, Voyage e OpenAI | Hindsight `"query": prompt` RL:92; Voyage `global_rerank(prompt, …)` MB:194-196 con `query` nel body MB:129-131; OpenAI `classifier_input(prompt, …)` F:90-91, `OPENAI_URL` F:23; nessuna redazione in REC | VERIFIED |
| `hindsight_debug.py`:43-62 | il debug log non è redatto | `debug_log` scrive `rec.update(fields)` senza filtro, HD:43-62 | VERIFIED |
| REC:361-386 | il debug log del recall registra il prompt in chiaro | `debug_log(cfg, "recall", query=prompt, …)` REC:361-386 | VERIFIED |
| W:1279-1292 | il debug log del retain registra prompt e assistant (300 caratteri) | `debug_log(… "retain", prompt=log_prompt[:300], assistant=log_assistant[:300], cmds=…)` W:1279-1292 | VERIFIED |
| (senza citazione) | `hs-retain.log` non è redatto | è stdout+stderr del figlio `--deferred` W:1414-1420 (apertura W:1782); nessun filtro oltre W:580, 596; stampa `[retain] OK … body[:200]` W:1304 | VERIFIED |
| RCD:44-54, 389-447 | il recorder redige tutto prima di scrivere | costanti `REDACTED`, `KEY_ENV`, `SECRET_NAME` RCD:44-54; `_scrub` su round trip JSON RCD:389-436; `_write` RCD:439-447 | VERIFIED |
| CFG:55 | sul server solo l'istruzione «NON estrarre segreti» nella mission | `retain_mission` CFG:55 contiene «NON estrarre: segreti/token/API key/password» | VERIFIED |

### A.8 Cache, timeout, fallback, asincronia, concorrenza

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| `tools/hindsight-check.sh`:108-114 | nessuna cache sui risultati del recall né sulle classificazioni | sezione «6. Recall sempre fresco»: grep di `recall_cache_dir` e `recall_cache_ttl` e `HINDSIGHT_CACHE_*` TC:108-114 (è un controllo di assenza, non una prova) | VERIFIED |
| C:383-485 | slug git per cwd, TTL 24 h | `_REPO_CACHE_TTL = 86400` C:387; commento da C:383; `_git_root_and_slug` C:417-485 con cache su file C:435-481; cache di processo C:378-380 | VERIFIED |
| `lib/hs-python.sh`:40-101 | cache del path dell'interprete Python | `_hs_mise_python` con `hs-python-real.path` HP:40-50; `hs-python-final.path` HP:57-59, 100 | VERIFIED |
| `ops/hindsight-promote.py`:19-22 | verdetti del triage di promote cachati | docstring: stato in `logs/promote-state.json`, chiave `triage` PR:19-22 | VERIFIED |
| (senza citazione) | `~/.cache/trinity/hs-recall-cache` è un residuo | `git grep hs-recall-cache` sul tag: zero occorrenze; presenza su disco non verificabile al tag | VERIFIED |
| CFG | timeout chiamate: recall 10, Voyage 6, filtro 10, gate 20, Jev 5 s | `recall_timeout` CFG:34; `recall_rerank_timeout` CFG:35; `recall_result_filter_timeout` CFG:31; `retain_gate_timeout` CFG:44; `retain_jev_timeout` CFG:47 | VERIFIED |
| W:1302; G:789, 868 | POST e PATCH 10 s | POST `timeout=10` W:1302; POST del sì G:789; PATCH `invalidate_memory(… timeout: float = 10)` G:868 | VERIFIED |
| REC:105 | outbox 3 s | `RETAIN_PICKUP_BUDGET_S = 3.0` REC:105; usato REC:174 | VERIFIED |
| (senza citazione) | fallback: filtro → inietta comunque | eccezione del classificatore → tutto `fail_open` F:240-245; senza consenso sicuro `fail_open` REC:413-420 | VERIFIED |
| MB:201-210 | rerank multi-bank: zero risultati con soglia attiva, altrimenti alternanza | `except` MB:201; `min_score` attivo → `[]` e `rerank-failed-min-score` MB:203-208; altrimenti `interleave` MB:209-210 | VERIFIED |
| (senza citazione) | fallback: server → RRF | il failover RRF del server è solo rilevato (manca `scores.reranker`) e segnalato come degrado REC:302-311; il codice non lo esegue | VERIFIED |
| W:418-444 | gate/Jev → nessun salvataggio, un avviso per sessione, contatore indietro di uno | `note_gate_error`: `stop_count` meno 1 W:439, `gate_error_notified` W:440-441, ritorna `first`; commento fail-closed W:1030-1034 | VERIFIED |
| W:959-974; FC:143-195 | POST non arrivata → riga in `hs-retain-failed.log`, segnalata dal failcheck | `note_post_failure` W:959-974, chiamata W:1315; lettura locale FC:143-195 | VERIFIED |
| W:1388-1427, 1767-1797 | a ogni prompt `worker --deferred <session>` staccato, niente coda | `_spawn_deferred` detached W:1388-1427; lancio in `retain_at_prompt` W:1780-1785 | VERIFIED |
| W:285-298, 1812-1826 | outbox scritto in modo atomico solo se c'è qualcosa da mostrare | `_write_outbox` tmp + `os.replace` W:285-298; `if out:` in `run_deferred` W:1825-1826 | VERIFIED |
| W:1149 | POST `async:true` | `payload = {"items": [item], "async": True}` W:1149 | VERIFIED |
| FC:104-141 | i fallimenti lato server li vede solo il failcheck | fan-out su `/operations?status=failed` per bank FC:104-141 | VERIFIED |
| W:1509-1516, 1696-1713 | sessioni interrotte: esito del gate raccolto al prompt dopo | `carried_over` a fine budget W:1509-1516; `picked_up` dell'outbox rimasto W:1696-1713 | VERIFIED |
| W:418-444; W:1771 | finestra rivista dopo un errore del gate; pending ripristinato dopo un sì fallito | rollback contatore W:439; `result._busy` se `restored` W:1771 (commento W:1690-1693) | VERIFIED |
| F:321-345 | lo sweep di 24 h tocca solo i pending; outbox orfani mai puliti | `_sweep_stale` F:327-345, `_SWEEP_AGE = 86400` F:324, su dir `hs-recall-pending` C:146; toglie anche `.tmp` e `.lock` orfani; outbox in `hs-retain-outbox` W:262 senza sweep | VERIFIED |
| W:1120-1130 | `document_id` = `session-sha256[:12]` del contenuto → upsert | `digest = sha256(content)[:12]`, `doc_id = f"{session_id}-{digest}"` W:1126-1128, calcolato prima di `guided_content` W:1136 | VERIFIED |
| G:572-586 | `covered_by` → `skip duplicate` | `duplicate_of = covered_by if action == "skip"` G:581; `reason = "duplicate"` G:582-583 | VERIFIED |
| FC:238-263, 342-355 | failcheck dedup in `hs-failcheck-seen.json` | lettura `notified` FC:253-259, `fresh` FC:261; aggiornamento e potatura FC:342-355 | VERIFIED |
| F:394-423 | pending consumato una volta sotto lock | `consume_pending`: `file_lock` F:407, `path.unlink()` F:419-422 | VERIFIED |
| REC:179-182; W:1744-1750 | lo stesso sì non vale per due domande | `discard_pending_if_present` se `RETAIN.saved` REC:179-182; pending di ritiro scartato W:1744-1750 | VERIFIED |
| `lib/hindsight_file_lock.py`; W:402, 430 | lock best-effort flock/msvcrt su pending e `hs-retain-state.json` | `file_lock` flock/msvcrt, non solleva mai, `acquired` FL:10-22; usato W:402, 430 (timeout 5 s) e F:407 | VERIFIED |
| W:360-382 | scritture atomiche | `_write_retain_state` tmp + `os.replace` con 5 retry W:360-382 | VERIFIED |
| FC:148-172 | race sul log dei fallimenti risolta con rename in `.reading` | commento anti-race FC:148-155; `os.replace(local_file, local_reading)` FC:170; `.reading` orfano FC:162-168 | VERIFIED |
| FC:253-259, 350-355 | `hs-failcheck-seen.json` non protetto | lettura senza lock FC:253-259; scrittura diretta senza lock né rename FC:350-355 | VERIFIED |
| W:1414, 1782 | `hs-retain.log` condiviso e azzerato a ogni lancio | `open(log_path, "w")` W:1414; path unico `hs-retain.log` W:1782 | VERIFIED |
| W:1780-1785 | due `--deferred` della stessa sessione sovrapposti, non protetti | lancio senza guardia né lock W:1780-1785; outbox per sessione W:282 | VERIFIED |

Note
- Nessun item WRONG. Le sigle nuove usate nelle celle: HD = `lib/hindsight_debug.py`, TC = `tools/hindsight-check.sh`, HP = `lib/hs-python.sh`, PR = `ops/hindsight-promote.py`, FL = `lib/hindsight_file_lock.py`.
- Il tag è `2e58aaf` (non `df0b7f6`): tutte le righe citate coincidono, nessuna è slittata.
- Imprecisione minore: «lo sweep tocca solo i pending» (F:327-345) vale per i `.json` ma lo sweep elimina anche `.tmp` e `.lock` orfani della stessa cartella.
- TC:108-114 non prova l'assenza di cache: fa un grep di due nomi di chiave in REC e C.
- «server → RRF»: il codice al tag non esegue RRF, rileva solo il degrado del server (REC:302-311).

### A.9 Operazioni distruttive su Hindsight

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| G:868-877 | unica operazione distruttiva degli hook: PATCH `state: invalidated` con `reason` su `{bank}/memories/{id}` | `invalidate_memory` G:868-877; chiamata G:901; nessun altro PATCH/DELETE in `hooks/hindsight/` fuori da ops/tools | VERIFIED |
| G:868-877 | l'invalidazione avviene dopo un sì | `handle_invalidate_consent` G:880-901, ramo non positivo G:892-897 scarta | VERIFIED con righe nuove (G:880-901) |
| G:194 | le candidate di dedup sono solo `world` ed `experience` | `DEDUP_CANDIDATE_TYPES` G:194, usato nel payload G:374 | VERIFIED |
| G:302-303 | ogni candidata porta il bank di provenienza `_bank_url` | `r.setdefault("_bank_url", url)` G:302-303 | VERIFIED |
| W:845-851 | scope = id delle candidate smentite sul loro bank | `_contradicted_memories` W:845-851 (`id`, `text`, `bank_url`) | VERIFIED |
| W:1126-1130 | sovrascrittura implicita: `document_id` = `session-sha256[:12]` del contenuto, upsert | W:1126-1130, assegnato all'item W:1147 | VERIFIED |
| G:783-789 | upsert per `document_id` nel retain da consenso (POST `/memories`) | POST G:783-789; commento sul `document_id` stabile G:802 | VERIFIED con righe nuove (G:798-803) |
| righe 242-301 | `--move`: POST sincrona sul core con `document_id` `promoted:{bank}:{doc}` | `async: False` promote:270-271; `document_id` promote:264 | VERIFIED |
| righe 242-301 | poi DELETE `{bank}/documents/{doc_id}` sul bank di progetto | DELETE promote:291-293 | VERIFIED |
| righe 242-301 | annullata se `content_hash` è cambiato | hash promote:246, confronto promote:281-290, `return 1` senza delete | VERIFIED |
| CFG:7; righe 119-128 | esclusioni `promote_exclude_banks` | CFG:7 `["obsidian"]`; `list_project_banks` promote:119-128 | VERIFIED |
| righe 21, 39-44 | `hindsight-set-mission.sh`: PATCH `/config` | `API_URL` set-mission:21; `urllib.request.Request` PATCH `/config` set-mission:39-44 | VERIFIED |
| righe 1-17 | `hs-db-restore.sh`: restore integrale, solo VPS | intestazione restore:2-5 (fotografia integrale), restore:10 (SOLO sulla VPS), sequenza restore:10-17 | VERIFIED |
| (nessuna riga) | `hs-db-dump.sh`: tiene gli ultimi 5 dump | `KEEP` default 5 dump:17; rotazione dump:59-63 | VERIFIED con righe nuove (dump:17, 59-63) |
| righe 7-10 | `hindsight_import.py`: solo POST; wipe manuale | POST import:68 (unico `method=`); wipe come passo 2 import:8 | VERIFIED |
| MISE:249-259 | allowlist MCP con `invalidate_memory`, `update_memory`, `delete_document` | `HINDSIGHT_API_MCP_ENABLED_TOOLS` MISE:259; commento MISE:249-258 | VERIFIED |
| `commands/dream.md`:290-294 | `/trinity:dream apply`: PATCH invalidate | `hs-invalidate` dream:290 | VERIFIED |
| `commands/dream.md`:290-294 | PATCH text | `hs-update` dream:292 | VERIFIED |
| `commands/dream.md`:290-294 | DELETE documents | `hs-delete-doc` dream:291; `hs-correct-doc` dream:293 | VERIFIED |

### A.10 Altre funzionalità (resto)

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| mcp/hindsight-mcp-shim.sh (intestazione) | lo shim è registrato a scope user (definizione unica del server) | mcp/hindsight-mcp-shim.sh:2-8 | VERIFIED con righe nuove |
| mcp/hindsight-mcp-shim.sh:58-92 | bank per progetto: `resolve_bank` con `retain_bank`, percent-encoding, fallback `trinity-project` | mcp/hindsight-mcp-shim.sh:58-73 | VERIFIED |
| mcp/hindsight-mcp-shim.sh:58-92 | attesa readiness (`initialize`, al massimo 20 s) poi `exec` di `mcp-remote` con `--allow-http` | mcp/hindsight-mcp-shim.sh:75-92; ricerca di `proxy.js` alle righe 40-56 | VERIFIED |
| ops/hindsight-promote.py + commands/promote.md | promote: `--scan`, `--triage`, `--move`, `--reject`, `--status`, richiamato dal comando | ops/hindsight-promote.py:8-17; commands/promote.md:18,25,42,83 | VERIFIED |
| ops/hindsight-reflect.sh + commands/reflect.md:48 | `reflect.md` richiama lo script come fallback del tool MCP `reflect` | commands/reflect.md:43-49; ops/hindsight-reflect.sh:1-25 | VERIFIED |
| ops/hindsight-set-mission.sh, testi CFG:55-59 | mission: `retain_mission`, `reflect_mission`, `observations_mission` in CFG, applicate via PATCH `/config` | CFG:55,57,59; ops/hindsight-set-mission.sh:2-9,21 | VERIFIED |
| ops/hindsight-mental-models.sh | sottocomandi `seed`, `seed-kp`, `list`, `show`, `refresh` | ops/hindsight-mental-models.sh:73,83,94,124,141; uso a riga 190 | VERIFIED |
| CFG:71+ | definizioni dei mental model in `mental_models` (`user-profile`, `project-conventions`, `recurring-learnings`) | CFG:71-90 | VERIFIED |
| CFG:92+ | definizioni in `knowledge_pages` (5 pagine), lette da `seed-kp` | CFG:92-118; ops/hindsight-mental-models.sh:155 | VERIFIED |
| lib/hindsight_recorder.py, `HINDSIGHT_RECORD=1` | il recorder si importa solo con `HINDSIGHT_RECORD=1` | lib/hindsight_recorder.py:1-14; REC:31-33; W:57 | VERIFIED |
| hooks/hindsight/README.md:64-94 | sezione «Recorder dei golden», dal titolo ai limiti | hooks/hindsight/README.md:64-94 | VERIFIED |
| lib/hindsight_debug.py, CFG:61 | log JSONL attivo con `debug_log_enabled` (true in CFG) | lib/hindsight_debug.py:1-14,26-27,43-61; CFG:61 | VERIFIED |
| `logs/hindsight-debug.log`, rotazione 5 MB | percorso predefinito `logs/hindsight-debug.log`, rotazione a `.1` oltre 5 000 000 byte | lib/hindsight_debug.py:23,40,55-56 | VERIFIED |
| REC:204-238 | `recall_debug_in_context`: righe con route, blocco «recall debug», `systemMessage` | REC:204,211-222,237-238 | VERIFIED |
| W:760-806 | `retain_debug_in_context`: blocco «retain debug» in `systemMessage` e `additionalContext` | `gate_debug_context` W:760-794, `gate_debug_output` W:797-806; flag letto a W:1072,1085,1261,1318 | VERIFIED con righe nuove |
| RL:14-29 | anti-loop: `strip_memory_block` toglie `<hindsight_memories>` e i blocchi «## Hindsight …» | `_MEMORY_BLOCK_RE` RL:20-24; funzione RL:26-29 | VERIFIED |
| RL:14-29 | trailer: il blocco finisce con «Verify mutable facts against the repo.» | RL:22; emesso da REC:221,227 e W:793 | VERIFIED |
| W:189-220 | `build_tags`: solo `claude-code` e `repo:<nome>`, tag ad alta cardinalità esclusi | W:189-220 (tag a 215-219) | VERIFIED |
| W:1090-1097 | `observation_scopes`: `[["claude-code"]]` sul core, altrimenti `[tags]` | W:1090-1097; usato nel payload a W:1142 | VERIFIED |
| MISE:47-259 | blocco `[env]` del runtime server (LLM, embedding, reranker, audit, MCP) | MISE:47-259 (ultima riga 259 `HINDSIGHT_API_MCP_ENABLED_TOOLS`) | VERIFIED |
| MISE:47-259 | embedding `gemini-embedding-001` a 1536 dimensioni | MISE:120,126-127 | VERIFIED |
| MISE:47-259 | audit log attivo, retention 30 giorni | MISE:228-238 | VERIFIED |
| MISE:47-259 | `FAIL_ON_EXTRACTION_ERRORS` = true | MISE:240-247 | VERIFIED |
| MISE:47-259 | Control Plane | task `control-plane` a MISE:291-304; solo menzioni nei commenti a 5,13,20-21,232 | VERIFIED con righe nuove |
| `lib/tls-compat/` | contiene solo un `.pyc` | nessun file tracciato in `tls-compat` al tag; `.gitignore:3-4` ignora `__pycache__/` e `*.pyc` | UNVERIFIED |
| cache `hs-recall-cache` | presente in cache | fuori dal repo | UNVERIFIED |
| cache `hs-retain-drain.log` | presente in cache | fuori dal repo | UNVERIFIED |

Note
- `lib/tls-compat/` non esiste nell'albero tracciato al tag: il `.pyc` può essere solo un residuo non tracciato (ignorato da `.gitignore`), quindi la frase va riformulata come «residuo locale non versionato».
- CFG:92+ non sono mental model veri ma `knowledge_pages`: la frase «mental model … definizioni CFG:71+ e 92+» accorpa due chiavi diverse (`mental_models` 71-90, `knowledge_pages` 92-118, lette da `seed-kp`).
- Il Control Plane non è configurato in MISE:47-259: il task sta a MISE:291-304.

### A.11 Cosa resta attivo con `recall_enabled` e `retain_enabled` a false

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| (nessuna riga) | `ensure-up` a ogni SessionStart | HJ:3-9; nessun riferimento ai flag in `hindsight-ensure-up.sh` | VERIFIED |
| (nessuna riga) | `mm-inject` allo startup | HJ:21-27 (matcher `startup`); dipende solo da `mental_models_inject_on_start` | VERIFIED |
| (nessuna riga) | `inject-core-behavior` con le regole manuali | HJ:10-14; legge i flag per scegliere il testo, `inject-core-behavior.sh`:19-28 | VERIFIED |
| (nessuna riga) | `hindsight-recall.sh` a ogni prompt | HJ:48-53 (UserPromptSubmit senza matcher) | VERIFIED |
| (nessuna riga) | raccoglie l'outbox | `_read_outbox` W:1701-1706 | VERIFIED |
| (nessuna riga) | gestisce consenso e invalidazione dei pending ancora validi | consenso W:1714-1725 (anche con recall spento); ritiro W:1744-1750 | VERIFIED |
| W:1774-1777 | non lancia il worker con `retain_enabled` false | `retain_skip disabled` e `return result` W:1774-1777 | VERIFIED |
| REC:190-192 | esce con `recall_skip disabled` | `if not cfg.get("recall_enabled", True)` REC:190-192, poi `finish()` | VERIFIED |
| (nessuna riga) | `failcheck` a ogni prompt, indipendente dai flag | HJ:54-58; FC:11 e FC:54 (non dipende da recall/retain_enabled) | VERIFIED |
| (nessuna riga) | shim MCP resta attivo | `git grep` di `recall_enabled` e `retain_enabled` sotto `hooks/hindsight/mcp/`: vuoto; lo shim si registra a mano, scope user (citato solo da `README.md` e `skills/hindsight/SKILL.md`, non da file del plugin) | VERIFIED |

### A.12 Test e fixture

| Citazione nell'allegato A | Affermazione | Righe al tag | Esito |
|---|---|---|---|
| `skills/hindsight/README.md`:174-177 | comando `cd … && PYTHONUTF8=1 python -m unittest discover -s . -p 'test_*.py'` | comando in README:166-169, con `cd "$TRINITY_PLUGIN_DIR/hooks/hindsight"` invece di `/e/AI/Claude/Trinity`; 174-177 parla di `hindsight-check.sh` | VERIFIED con righe nuove (README:166-169) |
| (nessuna riga) | nessun task mise di test | task mise.toml:261-342 (`install-hindsight`, `db-dump`, `db-restore`, `control-plane`, `embed-bench`, `nb-check`, `yt-check`, excalidraw, `release`), nessuno di test | VERIFIED |
| MISE:19 | Python 3.13 | `python = "3.13"` MISE:19 | VERIFIED |
| (nessuna riga) | servono `bash` nel PATH | `shutil.which("bash")` in `test_hindsight_recall_hook.py`:46, `test_hindsight_recorder.py`:29, ecc. | VERIFIED |
| (nessuna riga) | mock HTTP e `HS_OPENAI_URL`, `ask_jev` patchato | `HS_OPENAI_URL` `test_hindsight_recall_hook.py`:197; patch `ask_jev` `test_hindsight_retain_gate.py`:81 | VERIFIED |
| (conteggio) | `test_hindsight_retain_gate.py` 153 | `git grep -c 'def test_'` = 153 | VERIFIED |
| (conteggio) | `test_hindsight_check_migrated.py` 34 | `git grep -c` = 34 | VERIFIED |
| (conteggio) | `test_hindsight_recall_hook.py` 20 | `git grep -c` = 20 | VERIFIED |
| (conteggio) | `test_hindsight_retain_gate_bench.py` 20 | `git grep -c` = 20 | VERIFIED |
| (conteggio) | `test_hindsight_recall_filter.py` 16 | `git grep -c` = 16 | VERIFIED |
| (conteggio) | `test_hindsight_recorder.py` 9 | `git grep -c` = 9 | VERIFIED |
| (conteggio) | 33 `subTest` in totale | righe con `subTest`: recall_filter 4, recall_hook 2, recorder 1, retain_gate 26 = 33 | VERIFIED |
| (nessuna riga) | un test solo su Windows | non è un `subTest`: è un metodo con `skipUnless(sys.platform == "win32")`, `test_hindsight_recorder.py`:349; un ramo gira solo fuori da Windows, `test_hindsight_recall_filter.py`:243 | VERIFIED con righe nuove |
| (nessuna riga) | versionati `benchmark/gold_questions.json`, `benchmark/bench_corpus_*.json` | `ls-tree`: `gold_questions.json`, `bench_corpus_embed_hard.json`, `bench_corpus_rerank.json` | VERIFIED |
| `.gitignore:10` | gitignorato `benchmark/artifacts/` | `.gitignore:10` `hooks/hindsight/benchmark/artifacts/` | VERIFIED |
| `.gitignore:10` | contenuto di `artifacts/` (`jev2/`, 200 finestre, `batch01..06`, `jev/` 120, `ich84/`, `ich89/`, `ich149/`) | file ignorati, assenti dal tag | UNVERIFIED |
| Incongruenza 1 | il README dice `rerank-2.5` anche per il server, che usa `voyage/rerank-3` (MISE:166-168) | `skills/hindsight/README.md`:256 dice già `voyage/rerank-3` per il server e `rerank-2.5` solo per il merge multi-bank, come `README.md`:641; la stringa vecchia «reranker effettivo: voyage/rerank-2.5» sta in `commands/dream.md`:181 | WRONG per i README; incongruenza reale in `commands/dream.md`:181 |
| Incongruenza 2 | un commento in `mise.toml` dà `recall_min_reranker` 0.40 | MISE:164 | VERIFIED |
| Incongruenza 2 | la config dà `recall_min_reranker` 0.45 | `hindsight.config.json`:21 | VERIFIED |

Note
- A.12 Incongruenza 1 è falsa al tag: `skills/hindsight/README.md`:256 distingue già server (`voyage/rerank-3` dal 2026-10-04) e merge client-side multibank (`rerank-2.5`, `hindsight_multibank.py`:8, 114). L'incongruenza reale sta in `commands/dream.md`:181.
- A.12 comando: `skills/hindsight/README.md`:166-169 usa `$TRINITY_PLUGIN_DIR`, non `/e/AI/Claude/Trinity`; le righe 174-177 non contengono il comando.
- A.9 `hindsight_retain_gate.py`:194 è il filtro dei tipi, non l'id; l'id delle candidate smentite passa da G:302-303 e W:845-851 (e G:901).
- Al tag `hindsight.config.json`:10-11 ha `recall_enabled` e `retain_enabled` a `false` (Trinity `76c064d`, 2026-10-16): il caso di A.11 è la config reale del legacy congelato.

### Comportamenti elencati nella issue

Ogni comportamento ha le sue righe al tag. Quando un'altra tabella lo copre già, la colonna «Dove» la indica.

| Comportamento | Dove | Righe al tag | Esito |
|---|---|---|---|
| knowledge pages e mental model a SessionStart | parte 4a (MM); A.10 resto | MM:36-150 solo con il matcher `startup` (HJ:22-26); definizioni `mental_models` CFG:71-90 e `knowledge_pages` CFG:92-118 | VERIFIED |
| multi-bank: default e risoluzione dei bank | qui | default `bank` C:74-79 (`retain_bank` `auto`, `recall_banks` [`auto`, `core`]); `resolve_bank` C:488-533 (`auto` = slug del repo; core fuori da git e nel repo del plugin, per identità di `origin`); URL percent-encodati C:536-551; bank di lettura deduplicati C:563-577 | VERIFIED |
| multi-bank: confine di fiducia | qui | `PROJECT_BLOCKED_KEYS` C:293-307: la config di progetto non cambia `api_url`, `bank`, `recall_pending_dir`, `debug_log_file`, `mental_model_inject_banks`; config di progetto caricata con `trusted=False` C:591-593 | VERIFIED |
| multi-bank: bank creato al primo retain | qui | nessun provisioning nel client; lo dicono il commento W:1160 e `README.md`:638 | VERIFIED sul client; lato server non controllato |
| multi-bank: config a strati | qui | `DEFAULTS`, poi `HS_CONFIG_FILE` oppure plugin → progetto (C:580-593), poi env con nomi legacy e `HS_CFG_<CHIAVE>` (C:595-617); CLI `--get` C:633, `--banks` C:636 | VERIFIED |
| multi-bank: recall in parallelo, rerank del client | A.6 | MB:52-88, 194-210 | VERIFIED |
| limite noto del multi-bank | qui | due repo con lo stesso nome condividono il bank (commento C:527-532) | VERIFIED |
| failcheck | qui; A.8 per log e dedup | interruttore C:89 (default true) e FC:55; finestra 24 h C:90, FC:81-82; GET `/operations?status=failed` paginata su ogni bank FC:101-118; marker `hs-retain-failed.log` FC:156; marker `hs-reranker-degraded.log` FC:204, avviso FC:295-303; output `additionalContext` FC:308-313 | VERIFIED |
| consenso ai medium del recall | A.6 | REC:242-264, 399-412 | VERIFIED |
| risposta `context: …` | qui; A.4 | l'intero prompt è `context: <testo>` su una riga, anche dopo «sì,» (G:655-664, `retain_consent_context` G:686-692); proposta di Claude letta nel transcript (G:651-653, 698+) | VERIFIED |
| ritiro della memoria contraddetta e rinvio | A.5 | domanda W:817-879; rinvio al primo turno libero W:889-956, chiamata W:1273-1276 | VERIFIED |
| `turn_incomplete` | A.1 | W:128, 339-357; turno saltato prima del throttling W:1001-1005 | VERIFIED |
| `document_id` stabile | A.8 | `session-sha256[:12]` del contenuto, upsert W:1120-1130 | VERIFIED |
| regole manuali di `inject-core-behavior.sh` | parte 4a | `hooks/bin/inject-core-behavior.sh`:19-56; `core-behavior.md`:149-198 | VERIFIED |
