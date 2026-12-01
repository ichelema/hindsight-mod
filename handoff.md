# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-01 · Sessione: interattiva-20261201-punti-aperti · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. **ICH-258** (rispondere alle domande di salvataggio una volta sola), libera: l'utente avvia
   `/trinity:workflow:1_create-worktree master ICH-258 fable`. Poi in fila ICH-259 e ICH-260, ognuna
   bloccata dalla precedente. Prima del codice leggi «Domande di salvataggio» in
   `memory/project_architettura-mod.md` («Retain»): ogni testo con lo slug che finisce nel log passa da `bankEvent`.
3. Prove dal vivo aperte: `memory/project_prove-dal-vivo.md` (ICH-253, ICH-254, ICH-255, ICH-256 sul PC;
   ICH-257 solo dopo ICH-260).
4. Una prova dal vivo contro il server vero chiede ogni volta il consenso dell'utente; la ricetta del proxy sta in
   `memory/reference_verifica-dal-vivo.md`.
5. Sulla VPS: **ICH-496** (benchmark del gate con Jev su `jev2`), ICH-499 e ICH-500 (knowledge page e failcheck
   in shadow).
6. Ticket liberi fuori dalla VPS: ICH-599 (seconda chiave S3 in chiaro, serve un'ADR), ICH-572, ICH-265,
   ICH-266, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso). Bloccate da ICH-260: ICH-261, ICH-262, ICH-263, ICH-501.
7. Clean room: l'hook `.claude/hooks/clean-room.sh` ferma le chiamate che nominano la cartella del legacy, anche dai
   subagenti (`memory/feedback_insidie-ambiente.md`, «Clean room e subagenti»). Nei prompt di reviewer e implementer
   scrivi lo stesso che il Python del legacy non si legge, e nemmeno `fixtures/retain/estrai-vettori.py`.
8. Sul PC Windows e sulla macchina Linux locale l'hook non è ancora provato: al primo uso lancia
   `bash .claude/hooks/clean-room.test.sh` dalla radice del repo.
9. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- Nessuna domanda aperta. Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
