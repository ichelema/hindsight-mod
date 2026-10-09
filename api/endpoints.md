# API HTTP di Hindsight: contratto, tipi e mappa d'uso

## File di questa cartella

| File | Contenuto |
|---|---|
| `openapi-0.10.3.local.json` | Contratto OpenAPI 3.1 del server **installato** (0.10.3 dal 2026-10-09), scaricato da `http://127.0.0.1:8888/openapi.json`. **Fonte di verità per il codice.** |
| `hindsight-api-0.10.3.d.ts` | Tipi TypeScript generati da `openapi-0.10.3.local.json`, per la mod (`$.http.fetch`). **Usare questi.** |
| `openapi-0.10.3.json` | Contratto 0.10.3 scaricato dal sito di Hindsight (copia di `C:\Download\openapi.json`). |
| `openapi-0.10.2.json`, `hindsight-api-0.10.2.d.ts` | Versione precedente del server, tenuta come storico. |
| `gen.log` | Log della prima generazione dei tipi; si può cancellare. |

### Differenze fra le versioni

- **0.10.2 → 0.10.3 (server locale):** stessi 77 endpoint e 195 schemi. Cambia solo il testo
  della descrizione di due campi: `MemoryItem.document_id` (body del retain) e
  `MinScores.reranker`. I tipi sono equivalenti.
- **0.10.3 sito ↔ 0.10.3 locale:** differiscono solo `Body_file_retain`,
  `Body_import_bank_transfer`, `Body_import_documents`: i file in upload sono descritti come
  `format: binary` (sito) o `contentMediaType` (server). Stesso significato; vale il file del
  server.

## Come rigenerare i tipi

```bash
cd /c/Download/hindsight-mod/api
curl -s http://127.0.0.1:8888/openapi.json -o openapi-<versione>.local.json
bunx openapi-typescript@7 openapi-<versione>.local.json --default-non-nullable false -o hindsight-api-<versione>.d.ts
```

`--default-non-nullable false` è necessario: senza l'opzione, i campi con un default sul server
(per esempio `budget` del recall) diventano obbligatori nei body delle richieste.

Uso nella mod:

```ts
import type { paths, components } from './hindsight-api-0.10.3'
type RecallBody = paths['/v1/default/banks/{bank_id}/memories/recall']['post']['requestBody']['content']['application/json']
type RetainBody = paths['/v1/default/banks/{bank_id}/memories']['post']['requestBody']['content']['application/json']
```

Verificato con `tsc --strict`: body validi compilano; un campo inesistente (`limit` nel recall)
è un errore di compilazione.

## Endpoint usati oggi dal Python di Trinity

URL: `bank.api_base` di `hindsight.config.json` (`http://127.0.0.1:8888/v1/default`) +
`/banks/<nome>` da `bank_url()` (`hooks/hindsight/lib/hindsight_config.py`, nome
percent-encodato) + endpoint. Nessuna autenticazione (server locale). Client: `urllib.request`,
una richiesta costruita a mano in ogni file, nessun modulo client condiviso.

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
| `/operations`, `/banks` | `ops/hindsight-drain-retain.py` |
| `/mental-models` (GET, POST, `/refresh`) | `ops/hindsight-mental-models.sh` |
| `/reflect` | `ops/hindsight-reflect.sh` |
| PUT del bank (mission) | `ops/hindsight-set-mission.sh` |
| `/documents`, `/memories` | `tools/hindsight_export.py`, `tools/hindsight_import.py` |
| `/health`, `/memories/recall`, `/mental-models` | `tools/hindsight-check.sh` (curl) |

### API esterne chiamate dal Python (con chiave)

| Servizio | Chiave | Dove | Destino |
|---|---|---|---|
| OpenAI (`gpt-5.6-luna`) | `OPENAI_API_KEY` | `lib/hindsight_recall_filter.py` (`api_json`), `ops/hindsight-promote.py`; gate fino a ICH-171 | Haiku via mod (ICH-171 fasi 1-3) |
| TypeSafe Jev | `TYPESAFE_API_KEY` | `lib/hindsight_retain_gate.py` (`ask_jev`) | resta esterna |
| Voyage rerank | `VOYAGE_API_KEY` | `lib/hindsight_multibank.py` | resta esterna |

## Endpoint non usati ma utili per la mod

| Endpoint | Possibile uso | Nota |
|---|---|---|
| `POST /banks/{bank_id}/memories/dry-run-extract` | vedere i fatti estratti da una finestra senza salvarla (test del retain) | |
| `POST/GET /banks/{bank_id}/webhooks` | notifica di fine operazione invece del polling | la mod non può ricevere chiamate HTTP: da verificare |
| `GET /banks/{bank_id}/llm-requests` | debug delle chiamate LLM del server | |
| `GET /banks/{bank_id}/stats` | attesa di estrazione e consolidamento (`pending_operations`) | |

## Fatti noti sull'API (verificati in passato)

- `POST /memories/recall` ignora `limit` (non è nello schema `RecallRequest`): il tetto dei
  candidati è lato client. Con i tipi generati, `limit` è un errore di compilazione.
- Nei risultati del recall il tipo del fatto è nella chiave `type`, non `fact_type`.
- `GET /v1/default/operations` (senza bank) restituisce 404: usare `/banks/{bank_id}/operations`.
