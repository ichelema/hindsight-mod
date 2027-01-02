---
name: server-hindsight
description: server Hindsight sulla VPS, 1.4.1 dal 2026-12-29 (contratto e tipi riallineati lo stesso giorno; decision model Jev; differenze dalla 1.3.1, dalla 1.3.0 e dalla 1.2.1 sugli endpoint della mod e sui tool MCP; forma del GET di una memoria; PATCH e refresh di pagine e mental model, provati il 2026-12-19) e misure della 1.2.1 del 2026-11-15 (durata del reflect, mission e mental model per bank, documenti, retain_params)
metadata:
  type: reference
---

# Server Hindsight sulla VPS: versione 1.4.1 (2026-12-29)

- **Versione:** sulla VPS (host `ov-beb073`) gira `hindsight-api-slim` 1.4.1, processo `hindsight-local-mcp` su
  `127.0.0.1:8888`, dal 2026-12-29 alle 00:26 (journal: `Version: v1.4.1`). Il contratto, i tipi e l'elenco dei tool MCP
  in `doc/api/` sono della 1.4.1 dallo stesso giorno (commit su `master` senza issue, su decisione dell'utente).
- **Differenze per la mod dalla 1.3.1** (confronto dei due `/openapi.json` con i `$ref` risolti, 2026-12-29): negli
  endpoint che la mod usa nessuna, nemmeno nelle descrizioni. 104 → 114 percorsi, 133 → 146 operazioni, nessuna tolta.
  L'unico cambio non compatibile è in `GET /pages/search`, che la mod non chiama: `score` è diventato `scores`. Tool
  MCP: gli stessi 18, con `observation_scopes` in `retain` e `sync_retain` e `min_scores` in `search_pages`. Elenco
  completo in `doc/api/endpoints.md`.
- **Comportamenti nuovi con lo stesso contratto:** dalla 1.3.2 il prompt di estrazione chiede che ogni fatto dica chi
  parla, quindi un fatto può iniziare con «Claude Code riferisce che…». Dal 2026-12-29 il server usa il decision model
  TypeSafe Jev per consolidation, reflect e refresh `delta` delle pagine; il recall resta su Voyage e i refresh `full`,
  come quelli di questo bank, restano senza Jev (`mise.toml` di Trinity, commit `4bdf919`).
- **Versione precedente:** il pacchetto 1.3.1 è installato il 2026-12-02 alle 19:39 e il servizio `hindsight.service` è
  ripartito subito dopo: nel journal ogni avvio dal 2026-12-02 19:39 stampa `Version: v1.3.1`, quelli dal 2026-11-28
  al 2026-12-02 16:38 `v1.3.0` (controllato il 2026-12-10, anche con `/version` e `info.version` di `/openapi.json`).
  Le prove dal vivo dal 2026-12-02 sera, compresa ICH-501 del 2026-12-05, hanno quindi usato la 1.3.1. La memoria e
  `doc/api/` sono rimasti a 1.3.0 fino al 2026-12-10: un aggiornamento del pacchetto non avvisa nessuno, quindi prima
  di fidarsi della versione scritta qui conviene leggere `/version`.
- **Differenze per la mod dalla 1.3.0 alla 1.3.1** (confronto dei due `/openapi.json` con i `$ref` risolti, 2026-12-10): 103 → 104
  percorsi, 132 → 133 operazioni, nessuna tolta. `GET` e `PATCH /memories/{memory_id}` hanno ora lo schema
  `MemoryUnitResponse` (prima la risposta 200 era senza schema); `RecallResult` ha il campo nuovo `proof_count`;
  `detail` del mental model accetta anche `basic`; le operazioni hanno `started_at` e `completed_at`. Tool MCP: gli
  stessi 18, senza più `title`.
- **`GET /memories/{memory_id}`** (sorgente del server 1.3.1 e `get_memory` provato il 2026-12-10 sul bank
  `hindsight-mod`, sola lettura): risponde con `id`, `text`, `context`, `state` (`valid` dalla tabella `memory_units`,
  `invalidated` da `invalidated_memory_units`), `invalidation_reason`, `invalidated_at`, `edited_at` e gli altri campi;
  `404` con `Memory unit '<id>' not found` se la memoria non c'è (il 404 non è nel contratto). Il `text` è identico,
  carattere per carattere, a quello del recall sulla stessa memoria (anche la coda `| When: … | Involving: …`).
  `GET /memories/list` legge la stessa colonna `text` di `memory_units`, senza trasformazioni (sorgente,
  `engine/memories/pg/curation.py`). La PATCH di ritiro salva `reason` in `invalidation_reason` così com'è.
- **Differenze per la mod dalla 1.2.1 alla 1.3.0** (confronto dei due `/openapi.json` con i `$ref` risolti, 2026-12-01): 86 → 103 percorsi,
  109 → 132 operazioni, nessuna rimossa. Uguali `POST`/`DELETE /memories`, `POST /memories/recall`,
  `PATCH /memories/{memory_id}` (il ritiro di ICH-259) e `GET`/`PATCH`/`DELETE /mental-models/{id}`; in
  `GET /memories/list` cambia solo la descrizione di `limit` (ridotto a 1000). Unica differenza di struttura: in
  `GET /operations` il parametro `limit` non ha più `maximum: 100`.
- **`limit` oltre 100 su `GET /operations`** (provato il 2026-12-01 sul bank `hindsight-mod`, sola lettura):
  `limit=101` e `limit=5000` → 200, con `limit` 100 nella risposta e 100 operazioni; il `422` della 1.2.1 non c'è
  più. Il controllo di `failcheck_page_limit` ≤ 100 della mod resta (ADR 0030, nota del 2026-12-01).
- **Tool MCP:** 18 invece di 16. Nuovi `search_pages` e `get_page`, in sola lettura; `list_operations` perde
  `maximum: 100` su `limit`; gli altri 15 sono uguali. La mod li servirà tutti e 18 (`spec/tool-mcp/spec.md`).
- **Comportamenti visti con la prova di ICH-256:** un recall su un bank che non esiste dà 404
  `Bank '<nome>' not found` e non crea il bank; la prima POST `/memories` lo crea. `DELETE /banks/{id}` dà 200 con
  `deleted_count` (35 righe per 3 documenti). Bank di prova `hsmod-prova-ich256` cancellato con il consenso dell'utente.
- **Visti con la prova di ICH-501 (2026-12-05):** `PATCH /memories/{id}` accetta anche `text`: risponde 200, imposta
  `edited_at` e lascia `state` `valid`. `{"state":"valid"}` ripristina una memoria ritirata (`invalidated_at` torna
  null, il recall la trova di nuovo): è il ripristino REST su qualunque bank. Il tool MCP `invalidate_memory` ha solo
  `memory_id`, `reason` e `restore`, quindi agisce sul bank dello shim. Una POST `/memories` con `async: false` aspetta
  l'estrazione (2 fatti `world` e 5 observation per due item brevi). `DELETE /banks/hsmod-prova-ich501` → 200,
  `deleted_count` 26 (4 documenti).
- **Backup e ripristino (2026-12-05, ICH-501):** il DB del server è l'istanza pg0 `hindsight-mcp`, con i dati in
  `/mnt/data/home-offload/.pg0/instances/hindsight-mcp/data` dal 2027-01-02 (prima in `~/.pg0`, dove restano i binari)
  (PostgreSQL 18.7, porta 5432). `mise -C $TRINITY_PLUGIN_DIR run db-dump` scrive un dump in formato custom in
  `~/backups/hindsight` (230 MB, file `LATEST`, tiene gli ultimi 5) con le estensioni `btree_gin`, `pg_trgm` e
  `vector`. Il PostgreSQL di sistema non ha `vector`: per un ripristino di prova servono i binari di
  `~/.pg0/installation/18.7.0/bin` (`initdb` in una cartella temporanea, socket nella cartella, `listen_addresses=''`,
  `pg_restore --no-owner --no-acl -j 4`: 8 s). Le tabelle `banks`, `documents` e `memory_units` stanno in `public`.
- **Pagine e mental model, visti il 2026-12-19 sulla VPS (bank `hindsight-mod`, senza issue, su richiesta
  dell'utente):** `GET /mental-models` elenca anche le pagine ma lascia a null `source_query`, `content`, `max_tokens`
  e `trigger`: si leggono con `GET /mental-models/{id}`. `PATCH /pages/nodes/{node_id}` con `source_query` e `tags`
  avvia da solo la riscrittura della pagina, anche con valori uguali a quelli già sul bank; con il solo `trigger` non
  la avvia. `trigger` è una patch parziale, su `PATCH /pages/nodes/{node_id}` e su `PATCH /mental-models/{id}`:
  `{"trigger": {"mode": "full"}}` lascia `refresh_cron`, `full_refresh_cron`, `fact_types` ed
  `exclude_mental_models`. `PATCH /mental-models/{id}` con `source_query` e `max_tokens` uguali non avvia la
  riscrittura: la avvia `POST /mental-models/{id}/refresh`, che con `{"mode": "full"}` riscrive da zero qualunque sia
  `trigger.mode`. `PATCH /config` con `{"updates": {...}}` cambia solo le chiavi inviate. Fino a quel giorno i 6
  elementi del bank (5 pagine e `recurring-learnings`) erano in `delta`, dove un elenco intero è un blocco solo, e
  `recurring-learnings` aveva `max_tokens` 1024 con un testo di 6293 caratteri; ora sono in `full`, con `max_tokens`
  2500 per il mental model, e la pagina «Feature Work» non ha più il filtro `knowledge:feature-work`. Le 6 riscritture
  complete sono finite in 40 s. Procedura: `.claude/skills/hindsight-bank/SKILL.md`.

# Server Hindsight 1.2.1 sulla VPS: misure e stato (2026-11-15)

- **Reflect** con `budget: high`, `max_tokens: 4096`, `tags: ["claude-code"]`, `tags_match: any` (i parametri di
  `/trinity:reflect`): sei richieste su `hindsight-mod` e `trinity-project`, da 31,3 a 39,4 s, tutte 200. Supera il tetto
  di 30 s di `$.http.fetch`: vale anche per il tool `reflect` della spec dei tool MCP (ICH-467).
- **Mission e mental model per bank:** `hindsight-mod`, `ratacharm`, `Remit_Mappa`, `notcursesruby` e `zj-radar` hanno
  mission proprie e mental model con knowledge page; `trinity-project` ha `user-profile`, `project-conventions`,
  `recurring-learnings` e cinque pagine; `zeshij`, `typingcode`, `my-bazar`, `charming` e `Smith` hanno le mission del
  core (1320, 628 e 675 caratteri) senza mental model; `Obsidian_Sinapsi` non ha mission. Nessuno script del tag le ha
  scritte.
- **Documenti:** 865 in tutto su 12 bank (`trinity-project` 705). La lista dei documenti porta `content_hash`,
  `retain_params` e `text_length`; su `hindsight-mod` `retain_params` ha solo `context`.
- `GET /mental-models` elenca anche le knowledge page (`is_page`); il contratto 1.2.1 ha `pages` e `pages/tree` accanto
  a `knowledge-base/*`. `/reflect` non ha un modo asincrono; `context` è deprecato.
- Sulla VPS il 2026-12-19 esistono `logs/promote-state.json` e `logs/dream/` di Trinity: `logs/dream/state.json` cita un `last_report` in `E:/msys64/…` e in `logs/dream/projects/` c'è il report di progetto di ratacharm del 2026-12-19. La loro presenza non prova che promote e dream siano partiti qui.
- **Transfer nativo** (prove del 2026-11-15 per ICH-492): `POST /banks/{b}/transfer/export` asincrono, poi
  `GET /operations/{id}` e download da `GET /v1/default/files/download/<storage_key>`. `hindsight-mod` < 1 s, 57 KB;
  `trinity-project` 6 s, 29,4 MB. L'archivio ZIP ha `manifest.json` (`schema_version` 1), documenti con i fatti,
  observation, mental model, pagine e `banks.json` con config e mission; resta anche nello storage del server, senza un
  endpoint per toglierlo. `transfer/import`: il bank nel percorso deve esistere (404 altrimenti), la destinazione va in
  `target_bank_id` (default: il bank dell'archivio); ripristino di 10 documenti in ~4 s senza LLM; ripristino su un
  bank esistente → 400 subito; unione con `document_conflict=skip` salta i documenti, mental model e pagine senza
  doppioni. Bank di prova `hsmod-prova-import` cancellato con il consenso dell'utente.
- **Altre letture:** `GET /` → 404; `/health` → 200 `healthy`; `/version` con `document_export_api` e
  `document_import_api`; il recall ignora `limit`; una lettura su un bank inesistente → 404 senza crearlo; `GET /tags`
  ordina per conteggio e accetta `q`; nel core `event_date` sta in 281 `retain_params` su 705, `observation_scopes` in 68,
  e ci sono 3 documenti `check-1234-…` della diagnostica del legacy.

