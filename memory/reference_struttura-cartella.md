---
name: struttura-cartella
description: cosa contiene ogni file e cartella di questo repo (PLAYBOOK.md, handoff.md, LOOP.md, spec, doc, doc/api, doc/inventario-legacy.md, doc/baseline-legacy.md, fixtures, hindsight-mod, CLAUDE_*.md)
metadata:
  type: reference
---

# Struttura della cartella

| Percorso | Contenuto |
|---|---|
| `PLAYBOOK.md` | **piano unico** del progetto: decisioni, fasi M0–M6, ciclo per issue, test, rilascio, allegati con i fatti verificati |
| `CLAUDE.md` | regole di comportamento, brevi: struttura delle cartelle, tabella dei percorsi sul PC e sulla VPS, ripresa del lavoro, workflow delle issue, chiusura dopo il merge, fine della sessione con le regole per riscrivere `handoff.md`, uso di `memory/` e di Hindsight; importa `memory/MEMORY.md` |
| `handoff.md` | solo il passaggio di consegne: milestone corrente (la riga la legge `loop/iterazione.sh`), prossimo passo, domande per l'utente; niente storia né conoscenza. Si riscrive a fine sessione con le regole di `CLAUDE.md`, anche dal loop; lo indica l'hook `SessionStart` |
| `.claude/` | `settings.json` (hook `SessionStart` che indica `handoff.md`, regola `allow` per `tmux -L hsverify`, `deny` di lettura del legacy e hook `PreToolUse` per la clean room), `hooks/` (`clean-room.sh`, lo script dell'hook, e la sua prova `clean-room.test.sh`), `skills/verify/` (ricetta delle prove dal vivo), `worktrees/` (worktree delle issue, fuori da git) |
| `LOOP.md` | piano del loop autonomo sulla VPS: decisioni, script, permessi, uso, cosa manca sulla VPS |
| `loop/` | script, prompt, regole `deny` e unit systemd del loop (`LOOP.md` §3); `loop/STOP` mette in pausa il loop ed è fuori da git |
| `CLAUDE_*.md` | comportamento di ciascun modello (`CLAUDE_FABLE.md`, `CLAUDE_OPUS.md`, `CLAUDE_SONNET.md`, `CLAUDE_GPT.md`, copie di Trinity), iniettato dall'hook `inject-model-behavior.sh` di Trinity; fuori da git dal 2026-11-14 (`.gitignore`), locale a ogni macchina |
| `hindsight.config.json` | override per-progetto della config Hindsight di Trinity (2026-11-14): mission del bank `hindsight-mod`, mental model `recurring-learnings` e knowledge page; le mission si applicano al bank con una PATCH su `/banks/hindsight-mod/config` (fino al commit Trinity `52b1326` del 2026-11-22 `hindsight-set-mission.sh` scriveva solo sul core; secondo il messaggio di quel commit, non provato, ora applica le mission del progetto al suo bank), pagine e mental model con `hindsight-mental-models.sh seed` e `seed-kp` lanciati dalla radice del repo |
| `memory/` | base di conoscenza indicizzata: `MEMORY.md` è l'indice (una riga per memoria), ogni file è una memoria con frontmatter |
| `spec/00-macro.md` | **macro spec**: contesto, obiettivo, aree, convenzioni delle user story, decisioni globali G1-G2. Milestone e decisioni complete in `PLAYBOOK.md` |
| `spec/<area>/us-NN-<slug>.md` | **user story** (micro spec) per area: `fondamenta`, `knowledge-page-failcheck`, `retain`, `recall`, `ui`, `server`, `ops-tools`, `ritiro-python`. In italiano |
| `spec/<area>/spec.md` | **spec di area** del Gate C (ICH-193), scritte con `/trinity:to-spec` e pubblicate anche su Linear: `fondamenta/spec.md` approvata il 2026-10-24 (ICH-195) |
| `spec/retain/us-01-domanda-consenso.md` | user story del **consenso del retain** (domanda Sì/No fuori contesto). D1 valida, D2 superata dall'opzione B, D3 promossa a G1 |
| `spec/spec.md` | spec di **ICH-171** (retain gate su Haiku via bridge), **cancellata** il 2026-10-16: resta come storico e per il testo dell'addendum del gate (§5.2). In inglese |
| `doc/` | documentazione esterna: PDF sull'architettura dei function hooks; `doc/claude-mod/` e `doc/claude-code-mods-documentazione/` sono basi di conoscenza sulle mod, tracciate in git dal 2026-11-23 (decisione dell'utente) |
| `doc/api/` | contratto OpenAPI di Hindsight, tipi TypeScript generati (`hindsight-api-<versione>.d.ts`), mappa degli endpoint usati. Vedi `doc/api/endpoints.md` |
| `doc/inventario-legacy.md` | **inventario del legacy** Hindsight di Trinity al tag `legacy-baseline` (ICH-184): una riga per file, hook, funzione, chiave di config e comportamento, con chiamanti reali, destino, proposta e prova; la tabella «Stato del lavoro» dice quali parti mancano |
| `doc/benchmark-modelli.md` | **benchmark dei modelli** (ICH-194): Haiku contro luna su gate (`jev2`, con e senza Jev) e filtro (18 domande gold), soglie di Jev candidate, metodo e comandi; dati per finestra in `doc/benchmark-modelli/` |
| `doc/benchmark-esiti.md` | **benchmark del gate con e senza gli esiti dei comandi** (ICH-598, ADR 0031): luna + Jev su `jev2` in tre varianti, confronto a parità di falsi, metodo e comandi; dati per finestra in `doc/benchmark-esiti/` |
| `doc/prova-ich501.md` | **prova dal vivo del retain live con le domande** (ICH-501): salvataggi, POST fallita, ritiro completo e parziale, memoria cambiata, scope sui bank di produzione e ripristino del dump, con i finding F1–F3 |
| `doc/prova-ich662.md` | **prova dal vivo di altezza e focus del pannello `hindsight-domande`** (ICH-662, finding F2 di ICH-501): altezza conservata da Claude Code (`pluginPanes.inlineRows`), ordine di Ctrl+X Tab fra fascia e pannello, layout normale e fullscreen in tmux, `label` del campo |
| `doc/baseline-legacy.md` | **baseline del legacy** (ICH-186): numeri dell'uso reale dal log di debug, gate su `jev2`, durata dell'hook del recall sulla VPS, con metodo e comandi; gli script stanno in `doc/baseline-legacy/` |
| `fixtures/` | dataset etichettati del benchmark legacy, redatti (ICH-185): `jev2` (200 finestre), `jev` (120), `ich84`, `ich89`, `ich149`, più `gold_questions.json` e i corpus versionati; `hs-golden/`: registrazioni redatte dell'hook del recall (domande gold e prompt reali) ed esiti del rilancio (ICH-186); origine, regole di redazione e file esclusi in `fixtures/README.md`, script `fixtures/redact.py` |
| `docs/agents/issue-tracker.md` | config delle skill di Matt per Linear (ICH-189): CLI, ID di team, progetto e label, relazioni `blocks`, label di triage, default dei ticket nuovi (Todo, priorità media); in italiano. Il rimando sta in `CLAUDE.md`, sezione «Agent skills» |
| `docs/adr/` | **ADR**: `0001`-`0015` del primo rilascio (ICH-192, 2026-10-23), poi quelle delle spec e delle issue, fino a `0038` (2026-12-10); formato breve della skill `domain-modeling` (frontmatter `status` e `date`); 0014 (modelli) accettata dopo il benchmark di ICH-194 |
| `hindsight-mod/` | **codice della mod** (G2), dal 2026-11-17 (ICH-235, PR #15); struttura in `PLAYBOOK.md` §7, com'è fatta oggi in `project_architettura-mod.md` |
| `bench/` | **CLI dei benchmark della mod** (ICH-496 `gate`, ICH-497 `filtro`, `spec/benchmark/spec.md`): `bench/main.ts` costruisce porte e file su `node:fs` e chiama il core di `hindsight-mod/src/core/bench/`; fuori dalla mod e dal manifest, si lancia con `mise run bench` |
| `spike/` | mod usa-e-getta degli spike, caricate con `--plugin-dir` e mai installate in `~/.claude/mods`. `spike/ich-191/`: Gate B, risultati in `doc/spike-ich191.md`. `spike/ich-194/`: benchmark dei modelli (mod esecutrice, `core.ts`, `analisi.ts`, `bench.ts`, test) e testi esatti del legacy (`testi.ts`, `LEGACY.md`, generati da `estrai-legacy.py`). `spike/ich-598/esiti.ts`: lavori e analisi del benchmark degli esiti, eseguiti con la mod di `spike/ich-194/`. `spike/ich-654/`: operazioni condizionali di `$.store` (`isVersioned`, `ifVersion`) con prompt `SPIKE-…` e un test del kit, risultati in `doc/spike-ich654.md`. `spike/ich-677/`: le due prove dal vivo di ICH-677 (`ifVersion: 0` su chiavi scritte con una `set` normale, tempi di `raiseLost` vicino ai 4 MiB), risultati in `doc/spike-ich677.md` |
