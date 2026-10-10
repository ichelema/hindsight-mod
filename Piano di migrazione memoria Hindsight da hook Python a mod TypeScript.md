# Piano di migrazione: memoria Hindsight da hook Python a mod TypeScript

2026-10-09 · Ichelema · revisione 2 (fatti verificati su codice, tipi delle mod, contratto OpenAPI 0.10.3, documentazione mod 2.1.290)

## TL;DR e primo passo

La strategia è un porting **guidato da golden test registrati dal codice Python**, con cutover **evento per evento** (strangler fig: il nuovo sistema avvolge il vecchio e lo sostituisce un pezzo alla volta). Le mod espongono ogni evento hook classico come `classic.<Event>` con lo stesso JSON stdin, quindi gli entrypoint restano identici.

La sequenza non è libera: segue le **milestone M1-M6 di `spec/00-macro.md` §3**, già decise, e le decisioni globali **G1** (via tutto il Python) e **G2** (codice in `E:\AI\Claude\Trinity\mods\trinity-memory/`). Questo piano dice *come* eseguire ogni milestone con parità verificabile.

1. Python resta in produzione finché ogni evento non ha parità verificata.
2. Prima si registrano input e chiamate HTTP reali degli hook Python (golden fixture), poi si porta il codice.
3. Ogni modulo Python diventa un modulo TS con lo stesso nome e la stessa responsabilità; una issue Linear = una sessione Claude Code = un branch.
4. La mod gira in *shadow mode* (scrive su un bank clonato) prima di sostituire gli hook Python di quell'evento.
5. L'avanzamento vive in due posti: Linear (cosa fare) e `mods/trinity-memory/PORTING.md` (cosa è verificato).

**Inizia da qui:** ICH-171 (M1) è già specificata ed è in stato Todo. Il primo passo di questo piano è **M1.2 Recorder Python**, che si può fare in parallelo a ICH-171 senza toccare il comportamento.

## Dove vive cosa: integrazione con la struttura esistente

Tre cartelle con ruoli distinti. Nessuna duplica le altre.

| Cartella | Ruolo | Contenuto |
| --- | --- | --- |
| `C:\Download\hindsight-mod\` (questo repo git, branch `master`) | **Progettazione e conoscenza** | `spec/` (macro spec, user story, ICH-171), `doc/api/` (contratto OpenAPI + tipi, fonte di verità), `memory/` (base di conoscenza indicizzata), `docs/inventory.md`, `docs/adr/`, questo piano |
| `E:\AI\Claude\Trinity\hooks\hindsight\` | **Sistema Python in produzione** (da sostituire) | 6 hook `.sh` + worker, `lib/` (8 moduli), `ops/`, `tools/`, `benchmark/`, 5 file `test_*.py` (254 test), `README.md` (mappa autorevole) |
| `E:\AI\Claude\Trinity\mods\trinity-memory\` (G2, da creare in M1) | **Codice della mod** | `.claude-plugin/plugin.json`, `hooks/register.ts`, `src/`, `tests/`, `fixtures/golden/`, `PORTING.md`. Caricata da `~/.claude/mods/trinity-memory` tramite junction (`mklink /J`) o `ln -sfn`; task mise `install-memory-mod` |

**Sistema Python oggi (verificato in `hooks/hooks.json`):**

| Evento | Script | Timeout | Cosa fa |
| --- | --- | --- | --- |
| `SessionStart` | `hindsight-ensure-up.sh` | 50 s | avvia server e Postgres embedded; lancia la sentinella (`setsid nohup`) |
| `SessionStart` | `hindsight-mm-inject.sh` | 25 s | inietta le knowledge page (`GET /mental-models/{id}?detail=content`) |
| `UserPromptSubmit` | `hindsight-recall.sh` | 60 s | recall multi-bank, filtro, iniezione; poi `retain_at_prompt` (vedi sotto) |
| `UserPromptSubmit` | `hindsight-failcheck.sh` | 30 s | segnala operazioni fallite (`GET /operations?status=failed`) |
| `Stop` | `hindsight-retain.sh` | 10 s | **solo accoda** il payload in `hs-retain-queue/`; zero LLM |
| (nessuno) | `hindsight-sentinel.sh` | — | **non è un hook**: processo che gira dopo la chiusura di Claude. `SessionEnd` non esiste: Claude Code lo cancella (issue #32712) |

**Flusso del retain (il pezzo che decide il design di M4):**

```mermaid
flowchart LR
  A[Stop: retain.sh accoda] --> Q[(hs-retain-queue)]
  P[Prompt dopo: recall.sh → retain_at_prompt] --> O1[legge outbox del prompt prima]
  P --> C[consenso pending sincrono]
  P --> W[spawn detached: worker --queued]
  Q --> W
  W --> G[evaluate → evaluate_retain: dedup, LLM, Jev]
  G --> H[POST /memories async=true]
  G --> O[(outbox session.out.json)]
  O -. entro 3 s o al prompt dopo .-> P
  S[sentinella dopo chiusura] --> D[worker --drain: uncertain → skip]
  Q --> D
```

Il retain non gira a fine sessione: gira al prompt successivo, in un processo staccato, oppure nel drain dopo la chiusura. Il limite di 1,5 s di `session.end` quindi **non è il problema**; il problema di M4 è sostituire il processo staccato e il drain.

**Dipendenze fra i moduli `lib/` (grafo per l'ordine di porting, dalle foglie):**

| Livello | Modulo | Righe | Importato da |
| --- | --- | --- | --- |
| 0 | `hindsight_config.py` | 637 | tutti gli hook, worker, retain_gate, ops, tools, benchmark |
| 0 | `hindsight_debug.py` | 62 | failcheck, recall, worker, check |
| 0 | `hindsight_secrets.py` | 59 | worker, benchmark |
| 0 | `hindsight_file_lock.py` | 80 | worker, recall_filter |
| 1 | `hindsight_recall_lib.py` | 122 | recall, worker, retain_gate |
| 1 | `hindsight_multibank.py` | 210 | recall, retain_gate |
| 2 | `hindsight_recall_filter.py` | 452 | recall, worker, retain_gate, benchmark |
| 3 | `hindsight_retain_gate.py` | 916 | worker, benchmark, test |
| 4 | `hindsight-retain-worker.py` | 2031 | recall.sh (`retain_at_prompt`), sentinella (`--drain`) |
| 5 | handler: `recall.sh`, `mm-inject.sh`, `failcheck.sh`, `retain.sh`, `ensure-up.sh` | — | `hooks.json` |

## Come avviene la transizione

Sei milestone, tre meccanismi di sicurezza sempre attivi.

```mermaid
flowchart TB
  M1[M1 ICH-171: mod + bridge LLM<br/>retain gate su Haiku. Python intatto] --> M2[M2 recall filter su Haiku via bridge]
  M2 --> M3[M3 promote via bridge<br/>via api_json e OPENAI_*]
  M3 --> M4[M4 trigger retain nella mod<br/>porting bottom-up config→gate→worker]
  M4 --> M5[M5 recall, iniezione, mental model, failcheck<br/>ICH-165 come UI]
  M5 --> M6[M6 ritiro Python e sentinella]
  R[recorder golden in Python] -.attivo da M1.-> M4
  S[shadow bank + diff log] -.per evento.-> M4
  S -.per evento.-> M5
```

**Meccanismo 1: il bridge (M1-M3) sposta solo il modello.** Il Python resta intero. La mod legge `<id>.req.json` nella cartella `HS_LLM_BRIDGE_DIR`, chiama `$.model.complete` (Haiku 5.5, `low`), scrive `<id>.resp.json`. È il primo modulo reale della mod (`ModelPort`) e il primo strangler: dopo M3 non esiste più `OPENAI_API_KEY`. Dettagli in `spec/spec.md` §3.

**Meccanismo 2: flag per evento `off | shadow | live`.** Ogni handler TS nasce dietro un flag in `userConfig`. In `shadow` la mod esegue la stessa logica del Python ma scrive su un bank clonato e in un diff log; il Python resta l'unico a scrivere sul bank reale. In `live` la mod scrive sul bank reale e l'hook Python di quell'evento viene rimosso da `hooks.json` nello stesso commit. Il rollback è un commit: flag `off` e hook Python di nuovo in `hooks.json`.

**Meccanismo 3: golden fixture.** Il Python è l'oracolo. Un recorder dietro `HINDSIGHT_RECORD=1` salva, per ogni invocazione, stdin, richieste HTTP (metodo, path, body), risposte, stdout, exit code, file di stato prima e dopo. Il TS deve produrre le stesse richieste normalizzate.

**Ordine del cutover (M4-M6), dal meno rischioso al più rischioso:**

1. `SessionStart` mental model (sola lettura).
2. `UserPromptSubmit` failcheck (sola lettura).
3. `UserPromptSubmit` recall e iniezione (lettura + filtro Haiku; scrive solo pending/consenso).
4. `Stop` + trigger del retain (scrive su Hindsight: dedup, invalidate, POST).
5. Drain dopo la chiusura e `ensure-up` (vedi punti aperti).

**Due punti aperti che bloccano il design di M4 (00-macro §7), da chiudere con ADR prima di iniziare M4:**

- **Drain dopo la chiusura.** Una mod non gira dopo la chiusura di Claude Code. `session.end` ha 1,5 s totali: basta per accodare, non per un gate LLM. Opzioni: (a) il gate gira dentro `classic.Stop` senza aspettare (il tempo in `$.model.complete` non conta nel budget di 10 s dell'hook; conta solo il codice proprio), e `session.end` registra in `$.store` ciò che resta; (b) la sentinella resta fino a M6 solo per il drain e lo stop dei servizi; (c) la coda in `$.store` si svuota al `session.start` successivo. Con `operation_id` deterministico il retry di un retain asincrono non duplica (verificato nel contratto: `RetainRequest.operation_id`).
- **`ensure-up` prima del client MCP.** Oggi `hindsight-ensure-up.sh` avvia il server a `SessionStart` e deve finire prima che il client MCP si connetta. Da verificare con uno spike se una mod a `session.start` rispetta la sequenza; altrimenti il ciclo di vita del server resta nei task mise (come già scritto in ICH-171 §11 fase 6).

## Principi della migrazione

Sette regole valgono per ogni sessione. Vivono nella memoria `memory/feedback_regole-porting.md`.

1. **Architettura invariata, mappa 1:1.** Ogni file Python o shell del percorso hook ha un file TS gemello con lo stesso nome in `kebab-case` (es. `lib/hindsight_multibank.py` → `src/core/hindsight-multibank.ts`). Stesse funzioni pubbliche, stessi confini. Niente refactoring durante il porting: i miglioramenti vanno in issue `post-port`. **Unica eccezione:** il Python costruisce le richieste con `urllib.request` a mano in ogni file; nella mod passano da un client tipizzato sottile in `src/hindsight/`. Il golden test verifica che le richieste restino identiche.
2. **Parità comportamentale prima di tutto.** Un modulo è "portato" quando, dato lo stesso input, produce le stesse chiamate HTTP (metodo, path, body normalizzato) e lo stesso output del Python.
3. **Core puro, `$` solo ai bordi.** La logica di dominio riceve porte iniettate (`HttpPort`, `StorePort`, `ClockPort`, `EnvPort`, `FsPort`, `ModelPort`). Solo `hooks/register.ts` e gli adapter conoscono `$`. Compatibile con ICH-171 §4 (`hooks/bridge.ts` = helper puri); l'aggiunta di `src/core` e `src/ports` alla struttura di §4 va annotata nella spec ICH-171 quando parte M4.
4. **Python sempre funzionante fino al cutover.** Nessun commit rompe gli hook Python; il cutover è reversibile evento per evento.
5. **Una issue, una sessione, un branch.** Se una issue richiede più di un modulo o più di ~400 righe Python, va spezzata prima di iniziare. `hindsight_retain_gate.py` (916 righe) e il worker (2031) si spezzano per funzione.
6. **Tipi Hindsight generati, non scritti a mano.** Fonte di verità: `doc/api/openapi-0.10.3.local.json` (dal server installato). Si rigenerano solo con il comando di `doc/api/endpoints.md`, sempre con `--default-non-nullable false`. Il file `.d.ts` viene **copiato** in `mods/trinity-memory/src/hindsight/` (il codice sta in Trinity, il contratto qui); un cambio di versione del server è una issue a sé.
7. **G1: niente nuova logica appoggiata al Python.** Nessuna funzione nuova della mod chiama il worker Python con `$.process.run` o flag. Esempio: al «Sì» del consenso la mod fa la POST in TS (D3 di `us-01`).

## Mappatura Python → mod

Ogni hook Python diventa un handler `on('classic.<Event>', …)` che riceve lo stesso JSON stdin (verificato nei tipi installati: `e` è lo stdin, `additionalContext?: string[]` in uscita). Gli eventi nativi (`prompt.submit`, `turn.complete`, `session.end`) si usano dove l'hook classico non basta. Fonti: [riferimento](https://code.claude.com/docs/en/plugins/mods/reference), [eventi](https://code.claude.com/docs/en/plugins/mods/events). **I tipi della build installata prevalgono sulla doc** (`~/.claude/mods/<mod>/.claude-plugin/types/claude-code/index.d.ts`).

| Oggi in Python | Nella mod | Nota verificata |
| --- | --- | --- |
| Script in `hooks.json` per `SessionStart`, `UserPromptSubmit`, `Stop` | `on('classic.SessionStart', …)` e analoghi in `hooks/register.ts` | `e` è lo stdin JSON, incluso `transcript_path` |
| Iniezione di contesto via stdout `additionalContext` | `classic.UserPromptSubmit` → `additionalContext: string[]`, oppure `prompt.submit` → `next({ ...e, context: [...] })` | Entrambe nei tipi. ICH-171 §11 fase 5 sceglie `prompt.submit`; confermare in ADR-001 |
| `urllib.request` verso Hindsight | `$.http.fetch` dietro `HttpPort` | Il tempo dentro `$.http.fetch` e `$.model.complete` **non conta** nel budget di 10 s dell'hook; conta l'attesa di promise proprie e `$.clock.sleep` |
| File di stato (`hs-retain-queue/`, `hs-retain-pending/`, outbox, cache) | `$.store` (KV condiviso fra sessioni, 4 MiB JSON totali) o `$.fs` (4 MiB per file, **scrittura non atomica**, nessun delete) | Stato piccolo → `$.store`; file grandi → `$.fs` o Hindsight. Finché il Python legge gli stessi file (M1-M3) la mod deve scrivere **gli stessi file** |
| `hindsight.config.json` + override `HS_CFG_*` + bank per progetto | **Resta `hindsight.config.json`** letto via `$.fs` finché il Python esiste (parità); `userConfig`/`pluginConfigs` solo per i flag della mod | Decisione da scrivere in ADR-003 |
| Chiavi API (`TYPESAFE_API_KEY`, `VOYAGE_API_KEY`) | `$.env.get` | `OPENAI_API_KEY` sparisce dopo M3 |
| Processo detached `--queued`, sentinella `--drain` | ADR-002 (vedi punti aperti) | `$.process.run`: 30 s default, 10 min max; `$.process.spawn` esiste. Vietato verso il Python (G1) |
| Logging su `logs/hindsight-debug.log` | `$.ui.log(msg, {to:"debug"})` + `$.fs` per il log persistente | Il log è letto da `tools/hindsight-check.sh` e dai test: stesso formato |
| Test `unittest` (254 test in 5 file) | `vitest` per core e client; `claude plugin test` per gli handler (5 s per test, senza login né rete) | Vedi Strategia di test |

**Limiti che cambiano il design (verificati):**

- `session.end`: 1,5 s per tutta la catena. Serve solo ad accodare.
- Hook: 10 s di codice proprio per dispatch; `$.session.messages()` restituisce al massimo 4.096 voci.
- `$.fs.write` non è atomico: nel bridge ICH-171 il Python fa polling di `<id>.resp.json` ogni 50 ms e può leggere un file a metà. **Mitigazione da aggiungere a ICH-171:** il Python ritenta se il JSON non si parsa.
- Reload: `claude --plugin-dir <dir>` ricarica il modulo hook al salvataggio e `/reload-plugins` ricarica le mod installate. Non serve riavviare Claude Code a ogni modifica (corregge la memoria `reference_api-mod-verificate`).

**Perimetro.** Si porta il percorso automatico di `doc/api/endpoints.md`: 6 endpoint, 7 chiamanti. `ops/` e `tools/` restano in Python; il loro destino è il punto aperto "ops-tools" di 00-macro §7 (script Bun o comandi della mod).

**API esterne (da `doc/api/endpoints.md` e dal codice):**

| Servizio | Dove oggi | Nella mod |
| --- | --- | --- |
| OpenAI `gpt-5.6-luna`, chiave `OPENAI_API_KEY` | `api_json` in `lib/hindsight_recall_filter.py`, usato dal **retain gate** (fino a ICH-171), dal **filtro del recall** e da `ops/hindsight-promote.py` | Haiku via bridge: M1 gate, M2 recall filter, M3 promote; poi via `api_json` e `OPENAI_*` |
| TypeSafe Jev, chiave `TYPESAFE_API_KEY` | `lib/hindsight_retain_gate.py` (`jev_score`), soglia 0.47 | resta esterna: `$.http.fetch` + `$.env.get`; soglia da ricalibrare su Haiku |
| Voyage rerank, chiave `VOYAGE_API_KEY` | `lib/hindsight_multibank.py` (`global_rerank`) | resta esterna: `$.http.fetch` + `$.env.get` |

**Fatti dell'API Hindsight da preservare (verificati sul contratto 0.10.3):**

- URL = `bank.api_base` + `/banks/<nome percent-encodato>` + endpoint; nessuna autenticazione sul server locale.
- `POST /memories/recall` ignora `limit`: con i tipi generati `limit` è un errore di compilazione.
- Nei risultati del recall il tipo del fatto è in `type`, non in `fact_type`.
- `RetainRequest` ha `items`, `async`, `document_tags`, `operation_id`. Con lo stesso `operation_id` il server restituisce l'operazione originale e non crea lavoro nuovo: i retry sono idempotenti.
- Le operazioni si leggono solo per bank (`GET /banks/{bank_id}/operations`).
- `POST /banks/{bank_id}/clone` ha i parametri `target_bank_id` (obbligatorio), `include_data`, `include_bank_config`, `include_history`.
- I webhook non servono: la mod non riceve HTTP in ingresso.

## Strategia di test

Il Python è l'oracolo. Cinque livelli.

| Livello | Cosa verifica | Strumento | Comando |
| --- | --- | --- | --- |
| 1. Unit core | Funzioni pure portate | `vitest`, test portati 1:1 dai 254 `unittest` | `mise run test-mod` |
| 2. Golden parity | Stesso stdin → stesse richieste HTTP e stesso output | `vitest` + `FakeHttpPort`; fixture in `fixtures/golden/<evento>/` | `mise run test-mod` |
| 3. Handler mod | Registrazione eventi, flag, stub di `http.fetch`, `store`, `env`, `clock` | `claude plugin test` + kit `claude-code/testing` (`mock.store`, `mock.env`, `mock.clock`, `mock.session`; le API `$` si stubbano per nome con `on('http.fetch', …)`) | `mise run test-mod-handlers` |
| 4. Esito retain/recall | Dopo un retain i fatti attesi sono richiamabili | `vitest` su un bank di test, in `tests/live/`; porting di `test_hindsight_recall_hook.py` (22 test e2e) | `mise run test-mod-live` |
| 5. Performance e diagnostica | p50/p95 per endpoint e per hook; `tools/hindsight-check.sh` (36 controlli) resta verde | `bench/` + `hindsight-check.sh` | `mise run bench-mod`, `mise run hindsight-check` |

**Test Python esistenti (baseline da portare):** `test_hindsight_retain_gate.py` (162 test: gate, consenso, `evaluate_queued`, `retain_at_prompt`), `test_hindsight_check_migrated.py` (34), `test_hindsight_recall_hook.py` (22, e2e con server mock), `test_hindsight_recall_filter.py` (16), `test_hindsight_retain_gate_bench.py` (20). Si lanciano con:

```bash
cd /e/AI/Claude/Trinity/hooks/hindsight && PYTHONUTF8=1 python -m unittest discover -s . -p 'test_*.py'
```

Benchmark esistenti in `benchmark/`: `retain_gate_jev_bench.py` (gate contro Jev, 200 finestre), `hindsight_retain_gate_bench.py`, `hindsight_recall_quality_bench.py` (MRR, R@1, R@3), `hindsight_recall_result_filter_bench.py`, `hindsight_embed_bench.py`, `hindsight_bench.rb`, `hindsight_rerank_bench.rb`.

Tutti i test girano **solo in locale**: nessuna CI. I comandi sono task mise nel repo Trinity (`mise -C E:/AI/Claude/Trinity run <task>`), come `install-hindsight`, `start-hindsight` e `stop-hindsight` già esistenti.

**Golden fixture.** Il recorder (`HINDSIGHT_RECORD=1`) salva `fixtures/golden/<evento>/<timestamp>.json` con stdin, richieste HTTP, risposte, stdout, exit code, file di stato prima e dopo. Le risposte registrate diventano il fake server del test TS.

- **Normalizzazione:** timestamp, UUID, `operation_id`, `query_timestamp` sostituiti da segnaposto con una `normalize()` condivisa e testata.
- **Sanitizzazione:** `lib/hindsight_secrets.py` ha già `SECRET_PATTERNS`: il recorder li applica prima di scrivere; un hook git pre-commit locale blocca il commit se trova segreti.
- **Copertura:** almeno 3 casi per evento (normale, errore 4xx/5xx, transcript vuoto o enorme).

**Gate di parità per ogni modulo:** test Python portati verdi, golden del modulo verdi, coverage del modulo non inferiore al Python; per i moduli coperti dai test live, stesso esito di retain/recall e p95 entro il +10% della baseline (soglia da confermare).

## Milestone e micro-step

Ogni riga `- [ ]` è una issue Linear (team `ICH`, progetto `Trinity`) e una sessione Claude Code. I prefissi (`M4.3`) vanno nel titolo della issue. Le milestone Linear si chiamano come in 00-macro §3.

### M1 — Mod `trinity-memory` + bridge LLM, retain gate su Haiku (ICH-171, spec pronta)

- [ ] **M1.1** ICH-171 come specificata: `mods/trinity-memory/` con `register.ts`, `bridge.ts`, `tests/`; `hindsight_llm_bridge.py`; stub del bridge in `hindsight-check.sh` §5.5 con Jev spento; task `install-memory-mod`.
- [ ] **M1.2 Recorder Python** dietro `HINDSIGHT_RECORD=1`, senza cambiare il comportamento. Indipendente da M1.1: può partire subito.
- [ ] **M1.3 Spike iniezione contesto** (ADR-001): `classic.UserPromptSubmit` con `additionalContext` o `prompt.submit` con `context`. Decide anche se i `SessionStart` della mod rispettano la sequenza con `ensure-up`.
- [ ] **M1.4 Correzione ICH-171:** retry del parse in Python se `resp.json` è a metà (`$.fs.write` non atomico).

### M2 — Filtro del recall su Haiku via bridge (benchmark prima)

- [ ] **M2.1** Benchmark del filtro con Haiku (`hindsight_recall_result_filter_bench.py` con bridge) contro Luna.
- [ ] **M2.2** Switch del filtro al bridge; `api_json` resta solo per promote.
- [ ] **M2.3 Raccolta golden:** qualche giorno di sessioni reali con il recorder acceso, più casi forzati (Hindsight spento, 4xx, transcript vuoto).

### M3 — Promote via bridge, via `api_json` e `OPENAI_*`

- [ ] **M3.1** `ops/hindsight-promote.py` sul bridge.
- [ ] **M3.2** Rimozione di `api_json`, `OPENAI_URL`, `OPENAI_API_KEY`; aggiornamento di `hindsight-check.sh` e dei test.
- [ ] **M3.3 Sanitizzazione e `normalize()`** delle fixture raccolte; pre-commit per i segreti.

### M4 — Trigger del retain nella mod (porting bottom-up fino al worker)

Gate: tutti i moduli del retain `verified` in `PORTING.md`; evento `Stop` in `live`.

- [ ] **M4.0 ADR-002 (worker e drain) e ADR-003 (config):** decisioni sui punti aperti di 00-macro §7.
- [ ] **M4.1 Scaffold:** `tsconfig` strict, `vitest`, porte e adapter (`src/ports/`), fake per i test, harness golden, task mise `test-mod*`, copia del `.d.ts` in `src/hindsight/`.
- [ ] **M4.2** `hindsight_config.py` → `src/core/hindsight-config.ts` (`cache_dir`, `load_config`, `resolve_bank`, `retain_bank_url`, `recall_bank_urls`, `window_max_chars`).
- [ ] **M4.3** `hindsight_debug.py`, `hindsight_secrets.py`, `hindsight_file_lock.py` (tre moduli piccoli, una issue).
- [ ] **M4.4** Client Hindsight tipizzato in `src/hindsight/`: 6 endpoint, timeout ed errori identici al Python.
- [ ] **M4.5** `hindsight_recall_lib.py` e `hindsight_multibank.py` (servono al dedup del gate).
- [ ] **M4.6** `hindsight_recall_filter.py` (pending, consenso, lock; `api_json` non c'è più).
- [ ] **M4.7a-d** `hindsight_retain_gate.py` spezzato per funzione: `evaluate_retain` (dedup + LLM + validazione fail-closed), `jev_score`, `handle_retain_consent` + `save_retain_pending`, `handle_invalidate_consent` + `invalidate_memory`.
- [ ] **M4.8a-c** `hindsight-retain-worker.py` secondo ADR-002: finestra del turno (`evaluate`), coda e outbox, `retain_at_prompt`.
- [ ] **M4.9** Handler `classic.Stop` + consenso in `AbovePrompt` (`us-01`, D1-D3) dietro flag; shadow bank; diff log; 7 giorni di shadow.
- [ ] **M4.10** Cutover di `Stop`: flag `live`, rimozione di `hindsight-retain.sh` da `hooks.json`, stesso commit.

### M5 — Recall, iniezione, mental model, failcheck nella mod; ICH-165 come UI

- [ ] **M5.1** Handler `SessionStart` mental model (`hindsight-mm-inject.sh`): shadow, poi live.
- [ ] **M5.2** Handler failcheck (`hindsight-failcheck.sh`): shadow, poi live.
- [ ] **M5.3** Handler recall e iniezione (`hindsight-recall.sh`, secondo ADR-001): shadow, poi live.
- [ ] **M5.4** ICH-165: UI di debug del retain nella mod.

### M6 — Ritiro del Python e della sentinella

- [ ] **M6.1** Drain e ciclo di vita del server secondo ADR-002 (`ensure-up`, stop dei servizi: mod o task mise).
- [ ] **M6.2** Rimozione di `hooks/hindsight/*.py`, `*.sh` del percorso automatico; archiviazione delle fixture come regressione permanente; apertura delle issue `post-port`.
- [ ] **M6.3** Destino di `ops/` e `tools/` (punto aperto 00-macro §7).

**Shadow bank (M4.9, M5.x).** Clone con `POST /v1/default/banks/{bank_id}/clone?target_bank_id=<shadow>&include_bank_config=false`: senza il flag la configurazione clonata include i webhook, e il bank shadow chiamerebbe gli stessi endpoint del bank reale. Il clone è asincrono: attendere `completed` su `GET .../operations/{operation_id}`.

**Struttura di `mods/trinity-memory/` (in Trinity, G2):**

```text
mods/trinity-memory/
  .claude-plugin/plugin.json      # manifest + userConfig (flag per evento)
  hooks/hooks.json                # "modules": ["./register.ts"]
  hooks/register.ts               # unico punto che conosce $ e i flag
  hooks/bridge.ts                 # helper puri del bridge (ICH-171 §4)
  hooks/handlers/<script>.ts      # un file per script hook, stesso nome (es. hindsight-recall.ts; da M4)
  src/core/                       # moduli di dominio, gemelli dei .py
  src/hindsight/                  # client tipizzato + copia del .d.ts
  src/ports/                      # interfacce, adapter su $, fake
  fixtures/golden/<evento>/       # registrate dal Python
  tests/unit/  tests/golden/      # vitest
  tests/mod/*.test.ts             # claude plugin test
  tests/live/                     # esito retain/recall
  bench/  bench/results/          # performance + baseline Python
  PORTING.md                      # matrice di parità
  README.md
```

Ciclo di sviluppo locale: `claude --plugin-dir E:/AI/Claude/Trinity/mods/trinity-memory` ricarica il modulo hook al salvataggio; in produzione la junction in `~/.claude/mods` e `/reload-plugins`.

## Workflow per sessione con Claude Code

Il contesto tra sessioni vive nel repo, non nella memoria del modello: `memory/` (indicizzata da `CLAUDE.md`), `docs/inventory.md`, `docs/adr/` qui; `PORTING.md` accanto al codice. Il workflow riusa i command Trinity esistenti: `commands/workflow/0_create-issue.md`, `2_work-issue.md`, `4_review-fix-loop.md`.

**Ciclo di una sessione**

1. Scegli la prossima issue *Todo* della milestone corrente su Linear.
2. Crea il branch con il nome proposto da Linear (contiene `ich-<n>`): branch e commit si collegano alla issue da soli.
3. Avvia Claude Code (Fable) da `C:\Download\hindsight-mod` in plan mode con il prompt template. Approva il piano solo se tocca un unico modulo.
4. Claude scrive prima i test (port degli `unittest` + golden), li fa fallire, poi porta il codice fino al verde.
5. Claude aggiorna `PORTING.md`, `memory/`, e scrive la nota di handoff come commento sulla issue.
6. Lancia i task mise di test in locale, rivedi il diff, fai il merge su `master`. **Il push lo fai tu dopo conferma** (`git push --follow-tags origin master`).

**Base di conoscenza: `CLAUDE.md`, `CLAUDE_FABLE.md`, `memory/`** (attiva e verificata con una sessione headless)

| File | Chi lo carica | Quando | Contenuto |
| --- | --- | --- | --- |
| `CLAUDE.md` (6 righe) | Claude Code, nativo | ogni sessione, ogni modello | scopo della cartella, regola "un fatto nuovo = un file più una riga", import `@memory/MEMORY.md` |
| `memory/MEMORY.md` | import da `CLAUDE.md` | ogni sessione | indice, una riga per memoria |
| `memory/<tipo>_<nome>.md` | Claude, quando serve | su richiesta | una conoscenza per file, frontmatter `name`, `description`, `type` |
| `CLAUDE_FABLE.md` | hook Trinity `inject-model-behavior.sh` | solo con Fable | comportamento del modello, mai conoscenze |
| `core-behavior.md` (in Trinity) | hook Trinity `inject-core-behavior.sh` | ogni progetto, ogni modello | regole generali; il `CLAUDE.md` locale ha precedenza |

Memorie esistenti (8): `project_obiettivo-mod-unica`, `project_stato-e-roadmap`, `project_decisioni-prese`, `project_architettura-python-attuale`, `reference_benchmark-ich170`, `reference_api-mod-verificate`, `reference_struttura-cartella`, `feedback_insidie-ambiente`.

Memorie da aggiungere con il piano:

- [x] `feedback_regole-porting.md`: le sette regole dei Principi, più i divieti: niente import di `claude-code` in `src/core`, niente `any` nei tipi Hindsight, niente modifiche a fixture registrate né ai file in `doc/api/`, niente `$.process.run` verso il Python (G1).
- [x] `reference_comandi.md`: task mise di test e benchmark, comando `unittest` del Python, mappa `.py`/`.sh` → `.ts`.
- [ ] `reference_grafo-moduli.md`: la tabella dei livelli di dipendenza di questo piano, aggiornata da `docs/inventory.md`.
- [ ] Una memoria per ogni ADR (`project_adr-001-context-injection`, `project_adr-002-worker-drain`, `project_adr-003-config`): decisione in due righe e link a `docs/adr/`.

Regole di manutenzione: un fatto nuovo = un file + una riga in `MEMORY.md`; un fatto che cambia = aggiorni il file esistente; a fine sessione Claude salva in `memory/` ogni fatto verificato (passo del prompt template); `project_stato-e-roadmap` contiene solo la milestone corrente e rimanda a Linear e `PORTING.md`; `memory/` è versionata in git.

**Prompt template (M4-M5)**

```text
Issue ICH-<n>: porta <modulo_python>.py in <modulo-ts>.ts.

Contesto: leggi le memorie pertinenti in memory/ (l'indice è già in contesto), la riga del modulo in
docs/inventory.md e in E:/AI/Claude/Trinity/mods/trinity-memory/PORTING.md.
Sorgente: E:/AI/Claude/Trinity/hooks/hindsight/<path>/<modulo_python>.py e i suoi test.

Passi:
1. Porta gli unittest del modulo in tests/unit/<modulo-ts>.test.ts.
2. Aggiungi i golden test per le fixture che toccano questo modulo.
3. Esegui i test e mostrami che falliscono.
4. Porta il modulo mantenendo nomi, firme e comportamento. Nessun refactoring. Nessun import di claude-code in src/core.
5. Itera fino a `mise run test-mod` verde e coverage >= quella Python.
6. Aggiorna PORTING.md e memory/ (fatti nuovi + riga in MEMORY.md), scrivi l'handoff sulla issue. Non fare push.

Se trovi un comportamento Python che sembra un bug, NON correggerlo: replicalo e apri una issue con label post-port.
```

**Nota di handoff (commento sulla issue, 5 righe):** cosa è fatto, cosa resta, decisioni prese, divergenze trovate, prossima issue sbloccata.

**Quando una sessione si allunga:** se Claude chiede di toccare un secondo modulo o il contesto si avvicina alla compattazione, ferma, fai scrivere l'handoff e spezza la issue.

## Tracciamento degli avanzamenti

Linear dice cosa fare; `PORTING.md` dice cosa è verificato. Non duplicare.

**Linear** (team `ICH`, progetto `Trinity`, dove stanno già ICH-165, ICH-170, ICH-171; script `skills/linear/scripts/linear.py`)

| Elemento | Configurazione |
| --- | --- |
| Milestone | `M1 Bridge`, `M2 Recall filter`, `M3 Promote`, `M4 Retain nella mod`, `M5 Recall nella mod`, `M6 Ritiro Python` |
| Label | `layer:core`, `layer:client`, `layer:handler`, `layer:infra`; `type:port`, `type:test`, `type:spike`, `type:adr`; `bug-parity`; `post-port` |
| Dipendenze | *blocked by* secondo la tabella dei livelli: la vista *Ready* mostra solo issue sbloccate |
| Stima | 1 punto = 1 sessione; più di 1 punto → spezzare |
| Documento | questo piano collegato al progetto con `documentCreate` |

Template issue `type:port`:

```markdown
## Modulo
<modulo_python>.py → mods/trinity-memory/src/core/<modulo-ts>.ts

## Dipende da
ICH-xx, ICH-yy

## Done quando
- [ ] unittest portati e verdi
- [ ] golden: <elenco fixture> verdi
- [ ] nessun import claude-code nel core
- [ ] PORTING.md aggiornato
- [ ] handoff scritto
```

**`PORTING.md` (matrice di parità)**

```markdown
| Python | TypeScript | Issue | Unit | Golden | Coverage py/ts | Stato |
|---|---|---|---|---|---|---|
| lib/hindsight_multibank.py | src/core/hindsight-multibank.ts | ICH-23 | 14/14 | 6/6 | 88/91 | verified |
| lib/hindsight_retain_gate.py | src/core/hindsight-retain-gate.ts | ICH-25 | 9/12 | 0/4 | - | in progress |
```

Stati: `todo`, `in progress`, `verified`, `shadow ok`, `live`.

**Git (repo Trinity, branch `master`)**

- Commit atomici; nessun push automatico; `git push --follow-tags origin master` solo dopo conferma.
- Nessuna CI: la nota di handoff riporta l'esito dei task mise di test eseguiti in locale.
- Tag `memory-mod/m<n>` a ogni gate di milestone superato: punto di rollback.

**Rituale settimanale (10 minuti):** vista *Ready* della milestone corrente, percentuale di `verified` in `PORTING.md`, spostare in `post-port` ciò che non serve alla parità.

## Rollback e rischi

Il rollback di un evento è un solo commit: flag `off` e hook Python di nuovo in `hooks.json`. Il Python si cancella solo in M6.

| Rischio | Segnale | Mitigazione |
| --- | --- | --- |
| Doppie scritture su Hindsight durante la migrazione | Memorie duplicate nel bank | Flag per evento; shadow scrive solo sul bank clonato; `operation_id` deterministico |
| Python legge un `resp.json` scritto a metà dalla mod | Timeout o errore di parse nel bridge | Retry del parse in Python (M1.4); `$.fs.write` non è atomico |
| Il gate nel drain dopo la chiusura sparisce con la sentinella | Finestre in coda mai valutate | ADR-002 prima di M4; sentinella tenuta fino a M6 |
| API delle mod giovane | Test che si rompono dopo un aggiornamento di Claude Code | Core dietro le porte; tipi della build installata come fonte; `claude plugin validate --strict` nei task di test |
| Drift dell'API Hindsight | Golden che falliscono dopo un upgrade del server | Versione OpenAPI bloccata; upgrade con issue dedicata e rigenerazione dei tipi |
| Comportamenti impliciti del Python (encoding, ordinamento, `None`) | Divergenze in shadow | Golden con casi limite; ogni divergenza è una issue `bug-parity` |
| Soglia Jev 0.47 calibrata su Luna | Più `jev_rejected` o più falsi positivi con Haiku | Ricalibrare con `retain_gate_jev_bench.py` dopo M1 |
| Sessioni Claude troppo lunghe | Compattazione, porting parziali | Una issue = un modulo; handoff obbligatorio |
| `$.store` oltre 4 MiB | Errori di scrittura | Solo stato minimo nello store |

**Fonti verificate:** [Riferimento mod](https://code.claude.com/docs/en/plugins/mods/reference), [Eventi](https://code.claude.com/docs/en/plugins/mods/events), [Test](https://code.claude.com/docs/en/plugins/mods/test), tipi installati `index.d.ts`, `doc/api/openapi-0.10.3.local.json`, `hooks/hooks.json` e `hooks/hindsight/` in Trinity, `spec/00-macro.md`, `spec/spec.md`, `spec/retain/us-01-domanda-consenso.md`.
