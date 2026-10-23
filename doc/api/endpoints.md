# API HTTP di Hindsight: contratto, tipi e mappa d'uso

## File di questa cartella

| File | Contenuto |
|---|---|
| `openapi-1.0.0.local.json` | Contratto OpenAPI 3.1 del server sulla VPS (`hindsight-api-slim` 1.0.0, verificato il 2026-10-16), scaricato via tunnel da `http://127.0.0.1:8888/openapi.json`. **Fonte di verità per il codice.** |
| `hindsight-api-1.0.0.d.ts` | Tipi TypeScript generati da `openapi-1.0.0.local.json`, per la mod (`$.http.fetch`). **Usare questi.** Passano `tsc --noEmit --strict`. |

### Differenze fra le versioni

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
import type { paths, components } from './hindsight-api-1.0.0'
type RecallBody = paths['/v1/default/banks/{bank_id}/memories/recall']['post']['requestBody']['content']['application/json']
type RetainBody = paths['/v1/default/banks/{bank_id}/memories']['post']['requestBody']['content']['application/json']
```

Verificato con `tsc --strict`: body validi compilano; un campo inesistente (`limit` nel recall)
è un errore di compilazione.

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

## Fatti noti sull'API (contratto 1.0.0, ricontrollati il 2026-10-16)

- `POST /memories/recall` ignora `limit` (non è nello schema `RecallRequest`): il tetto dei
  candidati è lato client. Con i tipi generati, `limit` è un errore di compilazione.
- Nei risultati del recall (`RecallResult`) il tipo del fatto è nella chiave `type`, non `fact_type`.
- `GET /v1/default/operations` (senza bank) non esiste: usare `/banks/{bank_id}/operations`.
- `RetainRequest` ha `items`, `async`, `document_tags`, `operation_id`.
