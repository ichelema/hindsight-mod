# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-03 · Sessione: interattiva-20261203-ich-260-fix-review · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. **ICH-260** (pannello `hindsight-domande`): PR #54 aperta, worktree `.claude/worktrees/improvments+ICH-260-fable`,
   i 13 finding della prima review e i 6 della review mirata sono corretti e pushati. L'utente avvia un'altra review
   mirata: `/trinity:workflow:3_independent-review ICH-260 fable soft`. **La PR #54 non va unita prima del verdetto.**
   Poi, senza finding BLOCKER o HIGH: `gh pr merge improvments/ICH-260-fable --merge` (lo fa l'utente) e
   `/trinity:workflow:5_remove-worktree improvments+ICH-260-fable`.
3. **ICH-633** (ADR: il context del gate o della proposta va alla POST senza `redact`), libera: porta le tre
   opzioni all'utente con `AskUserQuestion`; leggi anche il commento sul campo che diventa `explicit`.
4. Prove dal vivo aperte: `memory/project_prove-dal-vivo.md` (ICH-253, ICH-254, ICH-255, ICH-256 sul PC;
   ICH-257, ICH-258 e ICH-259 solo dopo ICH-260; ICH-260 anche prima del merge, con `2_work-verify`).
5. Una prova dal vivo contro il server vero chiede ogni volta il consenso dell'utente; la ricetta del proxy sta in
   `memory/reference_verifica-dal-vivo.md`.
6. Sulla VPS: **ICH-496** (benchmark del gate con Jev su `jev2`), ICH-499 e ICH-500 (knowledge page e failcheck
   in shadow).
7. Ticket liberi fuori dalla VPS: ICH-599 (seconda chiave S3 in chiaro, serve un'ADR), ICH-572, ICH-265,
   ICH-266, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso). Bloccate da ICH-260: ICH-261, ICH-262, ICH-263, ICH-501.
8. Clean room e review: leggi `memory/feedback_insidie-ambiente.md` («Clean room e subagenti», «PR unita per
   errore», «Fix della review interrotti a metà») prima di lanciare reviewer o implementer.
9. Sul PC Windows e sulla macchina Linux locale l'hook non è ancora provato: al primo uso lancia
   `bash .claude/hooks/clean-room.test.sh` dalla radice del repo.
10. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- Vanno bene due scelte fatte nei fix della review mirata di ICH-260? La prima pressione dopo un reload, se l'apertura
  della sessione rifiuta, non lascia `ui_error` (eccezione nella spec della UI §15); `/hindsight-domande` con una
  lettura dello store rifiutata scrive `ui_error` e non risponde con un testo suo (`memory/project_decisioni-prese.md`).
- Il testo della PR #54 è ancora quello di prima delle due review (conta 194 test della mod): lo aggiorno?
- Vuoi usare la cancellazione condizionale di `$.store` (`delete` con `ifVersion`, tipi 2.1.335) per togliere il
  limite della decisione A1 tra due caricamenti del modulo? Chiede di rivedere l'ADR 0011 e una prova dal vivo
  (`memory/project_decisioni-prese.md`, ICH-260).
- Vuoi una issue per il limite lasciato aperto da ICH-259? Nel `context` di `retain_consent` (`answerQuestion`,
  codice di ICH-258) resta l'ordine fisso «prima lo slug, poi `redact`», che può lasciare nel log il valore di un
  segreto. In alternativa entra in ICH-633.
- Vuoi il test che la terza review di ICH-259 suggerisce, `jev_rejected` con una contraddizione? Non era un finding.
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
