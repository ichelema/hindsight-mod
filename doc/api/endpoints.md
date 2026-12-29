# API HTTP di Hindsight: contratto, tipi e mappa d'uso

## File di questa cartella

| File | Contenuto |
|---|---|
| `openapi-1.4.1.local.json` | Contratto OpenAPI 3.1 del server sulla VPS (`hindsight-api-slim` 1.4.1, verificato il 2026-12-29), scaricato da `http://127.0.0.1:8888/openapi.json`. **Fonte di verità per il codice.** |
| `hindsight-api-1.4.1.d.ts` | Tipi TypeScript generati da `openapi-1.4.1.local.json` con `openapi-typescript` 7.13.0, per la mod (`$.http.fetch`). **Usare questi.** Passano `tsc --noEmit --strict`. |
| `hindsight-mcp-tools-1.4.1.json` | Risposta di `tools/list` dell'endpoint MCP `/mcp/trinity-project/` del server sulla VPS (1.4.1, 2026-12-29): i 18 tool dell'allowlist del server, con nome, descrizione e `inputSchema`. **Fonte di verità dei tool MCP della mod** (`spec/tool-mcp/spec.md`). |

### Differenze fra le versioni

- **1.3.1 → 1.4.1 (2026-12-29, su decisione dell'utente, senza issue):** da 104 a 114 percorsi, da 133 a 146
  operazioni, da 241 a 285 schemi; nessuna operazione e nessuno schema tolti. Nuove: le 8 operazioni `sessions`,
  `POST /memories/get` e `POST /memories/invalidate` (più memorie in una chiamata), `GET /mental-models/search`,
  `POST /documents/delete` e `GET /llm-requests/{request_id}`. **Negli endpoint che la mod usa, con i `$ref` risolti,
  non cambia nulla**, nemmeno le descrizioni: `POST /memories/recall`, `POST` e `DELETE /memories`,
  `GET /memories/list`, `GET` e `PATCH /memories/{memory_id}`, `GET /mental-models/{mental_model_id}`,
  `GET /operations`.

  Fuori dagli endpoint della mod:
  - `GET /pages/search` e `knowledge-base/search`: il campo `score` dei risultati **non c'è più**, al suo posto
    `scores` (`final`, `semantic`, `keyword`), obbligatorio; nuovo parametro `min_scores`. È l'unico cambio non
    compatibile;
  - `GET /documents`: nuovi filtri (`tag_groups`, date) e `cursor` con `next_cursor`, alternativo a `offset`, che
    resta;
  - `POST /reflect`: `abstain` nella richiesta e `abstained` nella risposta, facoltativi;
  - `GET /export` e `POST /import` (template del bank): `retain_chunking` e le opzioni `session_*`; `sessions` fra le
    funzioni di `/version`; `transfer`, `clone` e `pages` (tranne la ricerca) invariati.

  **Tool MCP:** gli stessi 18, nello stesso ordine; `retain` e `sync_retain` hanno il parametro nuovo
  `observation_scopes`, `search_pages` ha `min_scores`. Nel testo di `recall` il `context` di ogni risultato è ora
  `context_ref`, con i testi in `contexts` in coda (dalla 1.3.2, ADR 0033); la risposta REST tiene `context`. I file
  1.3.1 restano nella storia git.

- **1.3.0 → 1.3.1 (2026-12-10, su decisione dell'utente, senza issue):** da 103 a 104 percorsi, da 132 a 133
  operazioni, da 235 a 241 schemi; nessuna operazione e nessuno schema tolti. Nuova: `GET banks/{bank_id}/stats/summary`
  (riepilogo delle memorie in una finestra di date). Negli endpoint che la mod usa, con i `$ref` risolti:
  - `GET` e `PATCH /memories/{memory_id}`: la risposta 200 non è più senza schema, ma `MemoryUnitResponse` (schema
    nuovo): `id` obbligatorio; `text`, `context`, `state` (`valid` o `invalidated`, schema `MemoryUnitState`),
    `invalidation_reason`, `invalidated_at`, `edited_at` e gli altri campi facoltativi, con chiavi in più ammesse.
    Il 404 per una memoria assente resta fuori dal contratto (lo dà il server, con `Memory unit '<id>' not found`);
  - `POST /memories/recall`: `RecallResult` ha il campo nuovo `proof_count` (intero o null), anche dentro
    `source_facts`;
  - `GET /mental-models/{mental_model_id}`: `detail` accetta anche `basic` (come `metadata`); la mod manda `content`;
  - `GET /operations`: le operazioni hanno i campi nuovi `started_at` e `completed_at`, facoltativi;
  - `POST /memories` e `GET /memories/list`: invariati.

  Fuori dagli endpoint della mod: `detail=basic` anche in `GET /mental-models`, `knowledge-base/tree` e `pages/tree`;
  `otel_trace_id` in `GET /llm-requests`; `duration_ms` ed `errors` nelle statistiche delle richieste LLM; `started_at`
  in `OperationStatusResponse`; in `DryRunExtractRequest` cambiano solo le descrizioni. **Tool MCP:** gli stessi 18,
  nello stesso ordine; l'unica differenza è che nessun tool porta più `title`, che la mod comunque non passa
  (`spec/tool-mcp/spec.md`). I file 1.3.0 restano nella storia git.

- **1.2.1 → 1.3.0 (2026-12-01, su decisione dell'utente, senza issue):** da 86 a 103 percorsi, da 109 a 132
  operazioni, da 203 a 235 schemi; nessuna operazione e nessuno schema tolti. Nuove: le 22 operazioni `knowledge-banks/*`
  e `GET banks/{bank_id}/observations/tree`. Negli endpoint che la mod usa, con i `$ref` risolti:
  - `GET /operations`: `limit` non ha più `maximum: 100`; la descrizione dice che il server riduce a 100 i valori più
    alti. Provato sulla VPS: `limit=101` e `limit=5000` → 200 con `limit` 100 nella risposta, non più `422`. La regola
    della mod (`failcheck_page_limit` oltre 100 non valido, ADR 0030) resta;
  - `GET /memories/list`: cambia solo la descrizione di `limit` (il server riduce a 1000 i valori più alti);
  - `POST`/`DELETE /memories`, `POST /memories/recall`, `PATCH /memories/{memory_id}` e
    `GET`/`PATCH`/`DELETE /mental-models/{id}`: invariati.

  Fuori dagli endpoint della mod cambiano gli schemi `VersionResponse` e `FeaturesInfo` (funzioni nuove in `/version`),
  `BankTemplateConfig`, `CreateWebhookRequest` e le tracce di `reflect` e dei mental model. `reflect`, `pages`,
  `transfer` e `clone` sono invariati. **Tool MCP:** da 16 a 18, con `search_pages` e `get_page` in sola lettura;
  `list_operations` perde `maximum: 100` su `limit`; gli altri 15 tool sono uguali, nello stesso ordine. I file 1.2.1
  restano nella storia git.
- **1.0.0 → 1.2.1 (2026-11-14, ICH-468):** da 77 a 86 percorsi, da 99 a 109 operazioni, da 195 a 203 schemi;
  nessuna operazione tolta. Nuovi: `audit-logs/{log_id}`, `documents/{document_id}/history` e le pagine (`pages`,
  `pages/*`), con gli schemi `Page*` al posto di `KnowledgePage*` e `KnowledgeNode` (le operazioni `knowledge-base/*`
  restano). Negli schemi che la mod usa:
  - `RecallRequest`: nuovo `rerank` (`prune` e `dedup` del modello di decisione, schema `RerankOptions`);
    `prefer_observations` perde il default `false` e diventa nullabile: omesso, vale la config del bank o globale,
    `false` se non impostata. Il 2026-11-14 la config effettiva di `trinity-project` ha `recall_prefer_observations`,
    `recall_decision_model_prune` e `recall_decision_model_dedup` a `false`. Le spec non mandano nessuno dei due campi,
    quindi il recall non cambia;
  - `UpdateMemoryRequest` (PATCH del ritiro): nuovo `mentioned_at`, facoltativo;
  - `MentalModelResponse`: nuovi `is_page`, `is_knowledge_page` (deprecato) e `last_full_refreshed_at`, facoltativi;
  - `MemoryItem` (body del retain), `MinScores` e `GET /memories/list`: cambiano solo le descrizioni;
  - `RetainRequest`, `RecallResult`, `/operations` e `/mental-models/{id}`: invariati.

  Con i tipi rigenerati compilano gli stessi body, e `limit` nel recall resta un errore. I file 1.0.0 restano nella
  storia git.
- **0.10.3 → 1.0.0 (2026-10-16, ICH-187):** contratto identico a parte `info.version`: stessi 77
  percorsi (99 operazioni) e 195 schemi, nessuna differenza nemmeno nelle descrizioni. I tipi
  generati sono identici riga per riga. Gli endpoint usati dagli hook (sotto) non cambiano.
  I file 0.10.3, compresa la copia presa dal sito di Hindsight, restano nella storia git.
- **0.10.2 → 0.10.3:** stessi 77 percorsi e 195 schemi. Cambia solo il testo della descrizione di
  due campi: `MemoryItem.document_id` (body del retain) e `MinScores.reranker`.

## Come rigenerare i tipi

```bash
cd doc/api   # dalla radice del repo; sul PC serve il tunnel attivo
curl -s http://127.0.0.1:8888/openapi.json -o openapi-<versione>.local.json
bunx openapi-typescript@7 openapi-<versione>.local.json --default-non-nullable false -o hindsight-api-<versione>.d.ts
```

`--default-non-nullable false` è necessario: senza l'opzione, i campi con un default sul server
(per esempio `budget` del recall) diventano obbligatori nei body delle richieste.

Uso nella mod:

```ts
import type { paths, components } from './hindsight-api-1.4.1'
type RecallBody = paths['/v1/default/banks/{bank_id}/memories/recall']['post']['requestBody']['content']['application/json']
type RetainBody = paths['/v1/default/banks/{bank_id}/memories']['post']['requestBody']['content']['application/json']
```

Verificato con `tsc --strict`: body validi compilano; un campo inesistente (`limit` nel recall)
è un errore di compilazione.

## Come rigenerare gli schemi dei tool MCP

Il server MCP è stateful e risponde in SSE: prima `initialize`, poi `tools/list` con l'header `mcp-session-id` ricevuto.

```bash
cd doc/api   # dalla radice del repo; sul PC serve il tunnel attivo
U=http://127.0.0.1:8888/mcp/trinity-project/
H=(-H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream')
S=$(curl -s -D - -o /dev/null "${H[@]}" -X POST $U -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"rigenera","version":"0"}}}' | grep -i '^mcp-session-id' | cut -d' ' -f2 | tr -d '\r')
curl -s -o /dev/null "${H[@]}" -H "mcp-session-id: $S" -X POST $U -d '{"jsonrpc":"2.0","method":"notifications/initialized"}'
curl -s "${H[@]}" -H "mcp-session-id: $S" -X POST $U -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | sed -n 's/^data: //p' | jq . > hindsight-mcp-tools-<versione>.json
curl -s -o /dev/null -H "mcp-session-id: $S" -X DELETE $U
```

## Endpoint usati oggi dal Python di Trinity

URL: `bank.api_base` di `hindsight.config.json` (`http://127.0.0.1:8888/v1/default`) +
`/banks/<nome>` da `bank_url()` (`hooks/hindsight/lib/hindsight_config.py`, nome
percent-encodato) + endpoint. Il server gira solo sulla VPS su `127.0.0.1:8888`; dai PC ci si
arriva con il tunnel SSH. Nessuna autenticazione: il contratto prevede un parametro `authorization`
facoltativo, ma il server non lo richiede. Client: `urllib.request`, una richiesta costruita a mano
in ogni file, nessun modulo client condiviso.

### Percorso automatico (hook) — da portare nella mod

| Endpoint | Metodo | Chiamante | Uso |
|---|---|---|---|
| `/memories/recall` | POST | `lib/hindsight_multibank.py` (`fetch_bank_results`), `hindsight-recall.sh` | recall a ogni prompt, multi-bank in parallelo; candidati di dedup del gate |
| `/memories` | POST | `hindsight-retain-worker.py` | retain (`async=true`) |
| `/memories` | POST | `lib/hindsight_retain_gate.py` (`handle_retain_consent`) | retain dopo il «sì» a un `uncertain` |
| `/memories/list?document_id=…&state=valid` | GET | `lib/hindsight_retain_gate.py` (`fetch_document_facts`) | completamento per documento nel dedup |
| `/memories/{memory_id}` | PATCH | `lib/hindsight_retain_gate.py` (`invalidate_memory`) | ritiro di una memoria contraddetta |
| `/mental-models/{id}?detail=content` | GET | `hindsight-mm-inject.sh` | knowledge page a SessionStart |
| `/operations?status=failed` | GET | `hindsight-failcheck.sh` | segnalazione delle operazioni fallite |

### Strumenti manuali (ops/tools)

| Endpoint | Chiamante |
|---|---|
| `/banks`, `/documents`, `/documents/{id}` (GET, DELETE), `/memories` (POST) | `ops/hindsight-promote.py` |
| `/mental-models` (GET, POST, `/refresh`) | `ops/hindsight-mental-models.sh` |
| `/reflect` | `ops/hindsight-reflect.sh` |
| PATCH `/config` del bank (mission) | `ops/hindsight-set-mission.sh` |
| `/documents`, `/memories` | `tools/hindsight_export.py`, `tools/hindsight_import.py` |
| `/health`, `/banks`, `/tags`, `/memories/recall`, `/mental-models` | `tools/hindsight-check.sh` (curl) |

### API esterne chiamate dal Python (con chiave)

| Servizio | Chiave | Dove | Destino |
|---|---|---|---|
| OpenAI (`gpt-5.6-luna`) | `OPENAI_API_KEY` | `lib/hindsight_recall_filter.py` (`api_json`, usato dal gate e dal filtro del recall), `ops/hindsight-promote.py` | resta per il gate; il filtro passa ad Haiku via API Anthropic (ADR 0014) |
| TypeSafe Jev | `TYPESAFE_API_KEY` | `lib/hindsight_retain_gate.py` (`ask_jev`) | resta esterna |
| Voyage rerank | `VOYAGE_API_KEY` | `lib/hindsight_multibank.py` | resta esterna |

## Endpoint non usati ma utili per la mod

| Endpoint | Possibile uso | Nota |
|---|---|---|
| `POST /banks/{bank_id}/memories/dry-run-extract` | vedere i fatti estratti da una finestra senza salvarla (test del retain) | |
| `POST/GET /banks/{bank_id}/webhooks` | notifica di fine operazione invece del polling | la mod non può ricevere chiamate HTTP: da verificare |
| `GET /banks/{bank_id}/llm-requests` | debug delle chiamate LLM del server | |
| `GET /banks/{bank_id}/stats` | attesa di estrazione e consolidamento (`pending_operations`) | |

## Fatti noti sull'API (contratto 1.4.1, ricontrollati il 2026-12-29)

- `POST /memories/recall` ignora `limit` (non è nello schema `RecallRequest`): il tetto dei
  candidati è lato client. Con i tipi generati, `limit` è un errore di compilazione.
- Nei risultati del recall (`RecallResult`) il tipo del fatto è nella chiave `type`, non `fact_type`.
- `GET /v1/default/operations` (senza bank) non esiste: usare `/banks/{bank_id}/operations`.
- `RetainRequest` ha `items`, `async`, `document_tags`, `operation_id`.
