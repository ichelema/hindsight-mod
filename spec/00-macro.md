# Macro spec — Memoria Hindsight in una sola mod TypeScript

Stato: bozza · Mod: `hindsight-mod` · Codice: `hindsight-mod/` in questo repo (G2) · Piano: `PLAYBOOK.md`

Questo documento è la spec di livello alto. Le micro spec (user story) stanno
nelle cartelle di area e rimandano qui per contesto e decisioni globali.
Fasi, milestone e decisioni complete stanno in `PLAYBOOK.md`; il lavoro da
fare sta su Linear, progetto «Hindsight-mod».

## 1. Contesto

Oggi la memoria Hindsight del plugin Trinity vive in hook Bash + Python
(`hooks/hindsight/` di Trinity). Stato al 2026-10-16 (dopo i commit `a0ed3ce`
e `ac5d887`):

| Evento Claude Code | Hook | Ruolo |
|---|---|---|
| `SessionStart` | `hindsight-ensure-up.sh` | apre il tunnel SSH verso il server sulla VPS e attende l'MCP |
| `SessionStart` (startup) | `hindsight-mm-inject.sh` | inietta le knowledge page (mental model) |
| `UserPromptSubmit` | `hindsight-recall.sh` | recall + filtro; consenso e ritiri in sospeso; lancia staccato il worker del retain (`--deferred`) e raccoglie il suo esito |
| `UserPromptSubmit` | `hindsight-failcheck.sh` | avvisa sui retain falliti lato server e sul reranker degradato |

Non ci sono più hook `Stop`, coda, drain né sentinella; il server non gira più
in locale. Fuori dagli hook: `ops/` (promote, mental model, reflect, mission) e
`tools/` (check, export/import, dump/restore del DB sulla VPS). Dettagli con
path:linea in `PLAYBOOK.md`, allegato A.

Limiti del modello attuale: processi staccati, file di outbox e pending,
chiamate a OpenAI con `OPENAI_API_KEY` dal PC, rumore nel contesto del modello
(`additionalContext`, domande di consenso in chat), ultimi turni della
sessione mai valutati.

## 2. Obiettivo

Portare la gestione automatica della memoria Hindsight in **una sola mod di
Claude Code in TypeScript**, secondo l'**opzione B**: stessa logica del Python
(finestre, soglie, filtri, prompt del gate, payload verso Hindsight), meccanismi
nuovi (tempi, consenso con interfaccia, stato, processi), codice riscritto da
zero. Ogni scostamento dalla logica richiede una ADR approvata.

La mod gira dentro il processo Claude Code. La mod:

- disegna l'interfaccia fuori dal contesto del modello (pannello del consenso,
  sempre per il recall; per salvataggio e ritiro la fascia sopra il prompt sotto
  la soglia del pannello, 144 colonne o 110 dopo la prima apertura, ADR 0008;
  riga di stato, toast);
- non dipende da processi esterni per il ciclo prompt → turno;
- chiama i modelli con `$.http.fetch`: luna + Jev nel gate, Haiku via API Anthropic nel filtro
  (ADR 0014).

## 3. Milestone

Milestone, issue e gate stanno in `PLAYBOOK.md` §6 e su Linear: «M0 — Evidence»,
«M1 — Design & Feasibility», «M2 — Foundation», «M3 — Memory Engine»,
«M4 — Native Control UI», «M5 — Verification», «M6 — Release». Le milestone
M1–M6 basate sul bridge (ICH-171) sono superate: ICH-171 è stata cancellata il
2026-10-16.

## 4. Aree

Ogni area è una cartella con le sue user story. Le spec del Gate C (ICH-193) seguono l'elenco
deciso con l'utente il 2026-10-24: fondamenta, knowledge page e failcheck, recall, retain, UI.

| Cartella | Area | Cosa sostituisce oggi |
|---|---|---|
| `fondamenta/` | scheletro della mod, installazione, config, bank, client Hindsight e porta HTTP, log di debug, segreti, stato di sessione | `lib/hindsight_config.py`, `hindsight_debug.py`, `hindsight_secrets.py`, `hindsight_file_lock.py` |
| `knowledge-page-failcheck/` | mental model all'avvio, failcheck | `hindsight-mm-inject.sh`, `hindsight-failcheck.sh` |
| `retain/` | finestra del turno, gate, dedup, Jev, consenso, ritiri, coda di fine sessione | `hindsight-retain-worker.py`, `lib/hindsight_retain_gate.py`, la parte retain di `hindsight-recall.sh` |
| `recall/` | recall al prompt, filtro, multibank, consenso dei medium | `hindsight-recall.sh`, `lib/hindsight_recall_*.py`, `hindsight_multibank.py` |
| `ui/` | pannello e fascia del consenso, riga di stato, Inspector (ICH-165), Settings (ICH-172) | domande in chat, `*_debug_in_context` |
| `server/` | **fuori dalla mod** (decisione del 2026-10-21): server Hindsight, backup notturno, restore, tunnel ed `ensure-up`; la mod controlla solo la salute del server | — |
| `ops-tools/` | **nella mod dopo il retain** (G1, 2026-10-21): comandi `promote`, `reflect`, `dream`; mission, mental model e knowledge pages; export e import; diagnostica; tool MCP al posto dello shim; benchmark | `ops/`, `tools/hindsight-check.sh`, `tools/hindsight_export.py`, `tools/hindsight_import.py`, `mcp/hindsight-mcp-shim.sh`, `benchmark/` |
| `ritiro-python/` | passaggio funzione per funzione, rimozione del percorso hook, documentazione | percorso hook in `hooks/hooks.json`, test Python, README |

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
- Le decisioni valide per tutta la mod stanno qui, in §6 (G1, G2, …), e in
  `PLAYBOOK.md` §1. Le user story rimandano a `00-macro.md` §6.
- Lingua: italiano. Le spec copiate da Linear (es. `spec.md`) restano in inglese.
- Le spec di area del Gate C nascono con `/trinity:to-spec` e stanno in `<area>/spec.md`, con le
  sezioni della skill. La copia nel repo è versionata e la stessa spec sta su Linear (per esempio
  `fondamenta/spec.md`, ICH-195).

## 6. Decisioni globali

L'elenco completo delle decisioni del 2026-10-16 sta in `PLAYBOOK.md` §1.

### G1 — Il Python del percorso hook sparisce: la logica va nella mod TypeScript

- **Decisione:** la destinazione è eliminare il codice Python degli hook
  Hindsight. La logica passa nella mod, in TypeScript.
- **Perimetro (2026-10-21, ICH-190):** il percorso degli hook e, dopo il retain,
  gli strumenti manuali (`/promote`, `/reflect`, `/dream`, mission, mental model
  e knowledge pages, export/import, `hindsight-check.sh`, benchmark) e lo shim
  MCP. Restano fuori il server Hindsight, il backup notturno, il restore e il
  tunnel. Dal 2026-10-16 al 2026-10-21 il perimetro era solo il percorso degli
  hook.
- **Conseguenza:** nessuna funzione della mod si appoggia al Python con
  `$.process.run` o flag del worker. Esempio: al «Sì» del consenso la mod
  esegue la POST a Hindsight in TypeScript.
- Origine: D3 di `retain/us-01-domanda-consenso.md`.

### G2 — La mod si progetta e si sviluppa in un progetto a sé, fuori da Trinity

- **Decisione (2026-10-10):** un progetto unico,
  `D:\Sviluppo\Progetti\hindsight-mod\` (repo `ichelema/hindsight-mod`), con
  la progettazione (piano, spec, memorie, contratto API) e il codice della
  mod, nella sottocartella `hindsight-mod/`. In sviluppo la mod si carica con
  `claude --plugin-dir`; la junction in `~/.claude/mods/hindsight-mod` (task
  mise `install-memory-mod`) si crea solo dallo shadow in poi.
- **Conseguenza:** le modifiche al Python e il passaggio in `hooks.json`
  restano PR su Trinity, il codice TypeScript va in questo repo.
- **Distribuzione:** dentro Trinity o dal marketplace, da decidere (§7).

## 7. Punti aperti

- Distribuzione della mod (G2): dentro Trinity (`mods/`) o come plugin dal
  marketplace?
- Configurazione: precedenza tra `/config` (`userConfig`) e il file di
  override della mod nel progetto (ADR di ICH-192). La mod non legge il
  `hindsight.config.json` di Trinity (decisione del 2026-10-21).
- Comportamento senza mod caricata: da definire nelle spec. In `claude -p` e nei
  subagenti la mod salta il consenso e non salva niente (spike ICH-191, punto 6;
  decisione del 2026-10-21).

Punti chiusi il 2026-10-21 (ICH-190): strumenti nella mod dopo il retain; nome
della mod `hindsight-mod`; config della mod; consenso nel pannello. La matrice
approvata sta in `doc/inventario-legacy.md`, sezione «Matrice approvata».

Punti chiusi il 2026-10-16: strumenti fuori sessione (restano come sono), drain
dopo la chiusura (non esiste più; la coda di fine sessione va in ADR), `ensure-up`
prima del client MCP (resta fuori dalla mod), ordine delle milestone
(`PLAYBOOK.md` §6), consenso prima del gate (si porta con il retain).
