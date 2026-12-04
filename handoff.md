# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-04 · Sessione: interattiva-20261204-ich-262 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. ICH-262 è unita: sono libere **ICH-263** (riga di stato e primo `/exit`, blocca ICH-264) e ICH-501 (salvataggi e
   ritiri su un bank usa-e-getta). La prima in ordine: l'utente avvia `/trinity:workflow:1_create-worktree master
   ICH-263`. Prima del codice leggi in `memory/project_architettura-mod.md` la sezione UI (fascia, `placed`, code).
3. **ICH-633** (ADR: il context del gate o della proposta va alla POST senza `redact`), libera: porta le tre
   opzioni all'utente con `AskUserQuestion`; leggi anche il commento sul campo che diventa `explicit`.
4. Prove dal vivo aperte: `memory/project_prove-dal-vivo.md`. ICH-262 (apertura chiesta da «Apri il pannello»,
   chiusura a mano, passaggio fascia → pannello) e ICH-261 sono unite senza le loro: falle con la ricetta di
   `.claude/skills/verify/` e scrivi l'esito in `memory/reference_api-mod-verificate.md`. Si possono fare anche quelle
   di ICH-257 … ICH-260; ICH-253 … ICH-256 restano sul PC.
5. Una prova dal vivo contro il server vero chiede ogni volta il consenso dell'utente; la ricetta del proxy sta in
   `memory/reference_verifica-dal-vivo.md`.
6. Sulla VPS: **ICH-496** (benchmark del gate con Jev su `jev2`, blocca ICH-502), ICH-499 e ICH-500 (knowledge page
   e failcheck in shadow).
7. Ticket liberi fuori dalla VPS: ICH-599 (seconda chiave S3 in chiaro, serve un'ADR), ICH-572, ICH-265,
   ICH-266, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso).
8. Review: leggi `memory/feedback_insidie-ambiente.md` («Clean room e subagenti», «`litellm-bridge:reviewer` non crea
   il worktree di review», «Blast Radius») prima di lanciare reviewer o implementer. Sul PC Windows l'hook della clean
   room non è ancora provato: al primo uso lancia `bash .claude/hooks/clean-room.test.sh` dalla radice del repo.
9. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- `litellm-bridge:reviewer` ora c'è, ma rifiuta `git worktree add` per le sue istruzioni di ruolo: vuoi sistemare
  Trinity (agente o `3_independent-review`)? Senza, `3_independent-review` ripiega sempre su Opus.
- Va bene l'eccezione scritta nella spec della UI §15 con i fix di ICH-260? La prima pressione dopo un reload, se
  l'apertura della sessione rifiuta, non lascia `ui_error` (la terza review la giudica giusta).
- Vuoi usare la cancellazione condizionale di `$.store` (`delete` con `ifVersion`, tipi 2.1.335) per togliere il
  limite della decisione A1 tra due caricamenti del modulo? Chiede di rivedere l'ADR 0011 e una prova dal vivo.
- Vuoi una issue per il limite lasciato aperto da ICH-259 (ordine «prima lo slug, poi `redact`» nel `context` di
  `retain_consent`), o entra in ICH-633?
- Vuoi il test che la terza review di ICH-259 suggerisce, `jev_rejected` con una contraddizione? Non era un finding.
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
