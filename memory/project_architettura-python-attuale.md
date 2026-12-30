---
name: architettura-python-attuale
description: come funzionano oggi gli hook Hindsight di Trinity (legacy congelato, dopo a0ed3ce e ac5d887): retain dentro l'hook del recall, niente Stop hook né coda, server solo sulla VPS; numeri di produzione, soglia Jev, file chiave
metadata:
  type: project
---

# Architettura Python attuale (legacy congelato)

Stato al 2026-10-16, Trinity `master` @ `df0b7f6`. Il percorso hook resta com'è come riferimento
fino al passaggio alla mod (`PLAYBOOK.md` §1). Dettagli con path:linea: `PLAYBOOK.md`, allegato A.
Dal 2026-10-17 il riferimento è il tag `legacy-baseline` (`2e58aaf`): tra `df0b7f6` e il tag
cambiano solo EU, MM, `hooks/hooks.json`, `inject-core-behavior.sh` e tre test; inventario in
`doc/inventario-legacy.md`.

- **Hook** (`hooks/hooks.json`): `SessionStart` → `hindsight-ensure-up.sh` (sui PC apre il tunnel
  SSH verso la VPS, poi attende l'MCP) e, solo allo startup, `hindsight-mm-inject.sh` (knowledge page);
  `UserPromptSubmit` → `hindsight-recall.sh` e `hindsight-failcheck.sh`. Nessun hook `Stop` né
  `SessionEnd`.
- **Retain** (dal commit `a0ed3ce`): gira dentro `hindsight-recall.sh`. A ogni prompt raccoglie
  l'esito del giro prima (outbox), gestisce consenso e ritiri in sospeso, poi lancia staccato
  `hindsight-retain-worker.py --deferred <session>`. Ogni 3 prompt valutati il worker costruisce una
  finestra di 4 turni (3 + 1 di overlap), chiama il gate (`gpt-5.6-luna`, schema strict) e Jev sui
  soli `retain`, poi fa la POST asincrona oppure salva un pending con la domanda in chat. L'esito
  entra nel recall se è pronto entro 3 s. Niente coda, drain o sentinella: gli ultimi turni della
  sessione non si valutano mai.
- **Server** (dal commit `ac5d887`): solo sulla VPS `infomaniak`, su `127.0.0.1:8888` (dai PC via tunnel);
  nessun server né Postgres locale, nessun fallback.
- **Interruttori:** `recall_enabled` e `retain_enabled` sono `false` dal commit `76c064d` (recall e
  retain si fanno a mano via MCP); torneranno con la mod. Dal 2026-12-24 è spento anche mm-inject (ICH-505: le pagine le dà la mod). Restano attivi ensure-up,
  failcheck e la gestione dei pending ancora validi.
- **Regole manuali e flag della mod** (ICH-504, PR ichelema/Trinity#110, 2026-12-29): `inject-core-behavior.sh` toglie il
  blocco manuale RECALL o RETAIN se il flag del legacy è `true` oppure se quello della mod è `live`. Lo stato della mod lo
  legge da `pluginConfigs["hindsight-mod@inline"].options` in `~/.claude/settings.json` (o in `$CLAUDE_CONFIG_DIR`), poi da
  `hindsight-mod.json` alla radice git, che può solo abbassarlo. Se la mod non è installata (cartella non trovata tramite
  `CLAUDE_CODE_PLUGIN_DIRS`, o `"hindsight-mod@inline": false` in `enabledPlugins`) decide solo il legacy. Limiti noti:
  - una mod installata che si rompe al caricamento, o spenta nei settings di un progetto, con il flag a `live` lascia la
    sessione senza regole manuali e senza recall o retain, senza avviso;
  - i file si leggono come testo: un `hindsight-mod.json` malformato lo ignora la mod ma non lo script, e recall o retain
    possono essere doppi;
  - `--settings` e `--plugin-dir` non si vedono (`reference_verifica-dal-vivo.md`);
  - in un worktree con una cartella git che non si chiama `.git`, `hindsight-mod.json` si legge dal worktree.
- **Produzione 6–9 ottobre 2026** (184 eventi del gate, col flusso di allora basato sullo Stop
  hook): 45 `jev_rejected`, 38 `retain`, 22 `uncertain`, 26 `duplicate`. Evento `retain_gate` in
  `logs/hindsight-debug.log` di Trinity sul PC.
- **Soglia Jev** `0.47`, calibrata sui verdetti di luna: da ricontrollare se cambia il modello del
  gate (ADR di ICH-192).
- **File chiave:** `hooks/hindsight/hindsight-retain-worker.py` (1856 righe),
  `lib/hindsight_retain_gate.py` (916: `GATE_PROMPT`, `GATE_SCHEMA`, `evaluate_retain`),
  `lib/hindsight_config.py` (643), `lib/hindsight_recall_filter.py` (452, `api_json` verso OpenAI),
  `hindsight.config.json`.
