# Macro spec — Memoria Hindsight in una sola mod TypeScript

Stato: bozza · Mod: `trinity-memory` · Repo del codice: `E:\AI\Claude\Trinity`

Questo documento è la spec di livello alto. Le micro spec (user story) stanno
nelle cartelle di area e rimandano qui per contesto, milestone e decisioni
globali.

## 1. Contesto

Oggi la memoria Hindsight del plugin Trinity vive in hook Bash + Python
(`hooks/hindsight/`, circa 5500 righe di Python più 5 hook shell e i test).

| Evento Claude Code | Hook | Ruolo |
|---|---|---|
| `SessionStart` | `hindsight-ensure-up.sh` | avvia il server MCP e la sentinella |
| `SessionStart` | `hindsight-mm-inject.sh` | inietta le knowledge page (mental model) |
| `UserPromptSubmit` | `hindsight-recall.sh` | recall + filtro; lato prompt del retain (consenso, gate differito) |
| `UserPromptSubmit` | `hindsight-failcheck.sh` | avvisa sui retain async falliti lato server |
| `Stop` | `hindsight-retain.sh` | accoda il turno per il gate |
| (dopo la chiusura) | `hindsight-sentinel.sh` | drain delle code, stop di server e Postgres |

Fuori dagli hook: `ops/` (promote, drain, mental model, reflect, mission,
stop servizi) e `tools/` (check, export/import, dump/restore del DB).

Limiti del modello attuale: processi detached, file di coda/outbox/pending,
chiamate a OpenAI con `OPENAI_API_KEY`, rumore nel contesto del modello
(`additionalContext`, domande di consenso), un drain che gira dopo la
chiusura di Claude Code.

## 2. Obiettivo

Portare tutta la gestione della memoria Hindsight in **una sola mod di
Claude Code in TypeScript**. Il codice Python sparisce.

La mod gira dentro il processo Claude Code. La mod:

- usa l'OAuth della sessione per i modelli (`$.model.complete`), senza API key;
- disegna l'interfaccia fuori dal contesto del modello (`AbovePrompt`, toast);
- non dipende da processi esterni per il ciclo prompt → turno.

## 3. Milestone

Le milestone seguono la roadmap della spec ICH-171 (`spec.md` §11).

| ID | Milestone | Issue | Stato |
|---|---|---|---|
| M1 | Mod `trinity-memory` + bridge LLM; retain gate su Haiku | ICH-171 | Todo — spec in `spec.md` |
| M2 | Filtro del recall su Haiku (benchmark prima) | — | da specificare |
| M3 | Promote su Haiku; rimozione di `api_json` e di ogni `OPENAI_*` | — | da specificare |
| M4 | Trigger del retain nella mod (`classic.Stop` asincrono): via coda, processo detached, outbox, drain | — | da specificare |
| M5 | Recall, iniezione, mental model, failcheck nella mod; ICH-165 come UI | ICH-165 | da specificare |
| M6 | Ritiro degli hook Python e della sentinella | — | da specificare |

## 4. Aree

Ogni area è una cartella con le sue user story.

| Cartella | Area | Cosa sostituisce oggi |
|---|---|---|
| `fondamenta/` | scheletro della mod, installazione, config, client HTTP Hindsight, chiamate LLM, log di debug, segreti | `lib/hindsight_config.py`, `hindsight_debug.py`, `hindsight_secrets.py`, `hindsight_file_lock.py`, `api_json` |
| `retain/` | finestra del turno, gate, dedup, Jev, pending, consenso, invalidate | `hindsight-retain.sh`, `hindsight-retain-worker.py`, `lib/hindsight_retain_gate.py` |
| `recall/` | recall al prompt, filtro, multibank, consenso medium, iniezione dei mental model | `hindsight-recall.sh`, `lib/hindsight_recall_*.py`, `hindsight_multibank.py`, `hindsight-mm-inject.sh` |
| `diagnostica/` | failcheck, UI di debug (ICH-165), check di salute | `hindsight-failcheck.sh`, `tools/hindsight-check.sh` |
| `server/` | ciclo di vita del server Hindsight e del Postgres embedded | `hindsight-ensure-up.sh`, `hindsight-sentinel.sh`, `mcp/`, `ops/hindsight-stop-services.sh` |
| `ops-tools/` | strumenti fuori sessione | `ops/*.py`, `ops/*.sh`, `tools/hindsight_{export,import}.py`, `tools/hs-db-*.sh` |
| `ritiro-python/` | parità dei test, rimozione del Python, documentazione | test Python, README, riferimenti nel repo |

## 5. Convenzioni delle micro spec

- Nome del file: `us-NN-<slug>.md` dentro la cartella dell'area
  (es. `retain/us-01-domanda-consenso.md`). `NN` è progressivo nell'area.
- Intestazione di ogni user story:

  ```markdown
  # US <area>-NN — <titolo>

  Milestone: Mx · Area: <area> · Stato: bozza | in discussione | approvata · Issue: ICH-… | —
  ```

- Sezioni: Contesto · Cosa vogliamo fare · Decisioni (D1, D2, …) ·
  Specifiche approvate.
- Le decisioni valide per tutta la mod stanno qui, in §6 (G1, G2, …).
  Le user story rimandano a `00-macro.md` §6.
- Lingua: italiano. Le spec copiate da Linear (es. `spec.md`) restano in inglese.

## 6. Decisioni globali

### G1 — Il codice Python sparisce: tutta la logica va nella mod TypeScript

- **Decisione:** la destinazione del progetto è eliminare il codice Python
  degli hook Hindsight. La logica passa nella mod, in TypeScript.
- **Conseguenza:** nessuna nuova funzione si appoggia al Python con
  `$.process.run` o flag del worker. Esempio: al «Sì» del consenso, la mod
  esegue la POST a Hindsight in TypeScript.
- **Coerenza con M1:** ICH-171 (M1) tiene ancora il Python e cambia solo la
  chiamata al modello. Le due direzioni vanno allineate prima di M4.
- Origine: D3 di `retain/us-01-domanda-consenso.md`.

### G2 — La mod si progetta e si sviluppa in un progetto a sé, fuori da Trinity

- **Decisione (2026-10-10):** un progetto unico,
  `D:\Sviluppo\Progetti\hindsight-mod\` (repo `ichelema/hindsight-mod`), con
  la progettazione (spec, piano, memorie, contratto API) e il codice della
  mod, nella sottocartella `trinity-memory/`. Uso locale con junction/symlink
  in `~/.claude/mods/trinity-memory` (task mise `install-memory-mod`).
- **Conseguenza:** le modifiche al Python (bridge, recorder, cutover in
  `hooks.json`) restano PR su Trinity, il codice TypeScript va in questo repo.
  Una issue che tocca entrambi, come ICH-171, produce due PR.
- **Distribuzione:** dentro Trinity o dal marketplace, da decidere (§7).
- Sostituisce la decisione del 2026-10-09 (`mods/trinity-memory/` nel repo
  Trinity, da `spec.md` §4 di ICH-171).

## 7. Punti aperti

- Strumenti fuori sessione (`ops-tools/`): script Bun `.mjs`/`.ts` chiamati
  da task mise, oppure comandi della mod?
- Il drain dopo la chiusura: con il gate in M4 la mod valuta l'ultimo turno
  prima dell'uscita. Serve ancora qualcosa dopo la chiusura?
- `ensure-up` deve finire prima che il client MCP si connetta: una mod a
  `SessionStart` rispetta questa sequenza?
- Comportamento senza mod caricata (es. `claude -p`, altro host): fail-closed
  ovunque, o un minimo di funzioni senza mod?
- Ordine delle milestone: la domanda di consenso (`retain/us-01`) richiede M4
  (gate nella mod), oppure può arrivare prima leggendo i file del worker?
- Distribuzione della mod (G2): dentro Trinity (`mods/`) o come plugin dal
  marketplace?
- Config con la mod fuori da Trinity (ADR-003): il file base
  `hindsight.config.json` oggi è nella root del plugin Trinity, non in quella
  della mod. Da dove lo legge la mod finché il Python esiste?
