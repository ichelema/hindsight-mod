# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-10 · Sessione: interattiva-20261210-ich-661 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17):
   l'utente lavora in modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di
   `CLAUDE.md`.
2. Issue libere, con le decisioni già prese (`memory/project_decisioni-prese.md`): **ICH-663** (ADR: la riga «memoria
   ritirata» suggerisce la PATCH REST; tocca la stessa riga di ICH-661, ADR 0037), **ICH-662** (indagine dal vivo su
   altezza e focus del pannello), **ICH-652** (solo test, bassa). Chiedi all'utente quale, poi proponi il comando e
   fermati:

   ```text
   /trinity:workflow:1_create-worktree master ICH-663
   ```
3. Prova dal vivo di ICH-661 sulla VPS, su un bank usa-e-getta come ICH-501: per prima l'uguaglianza del `text` fra GET,
   recall e `/memories/list` con la richiesta REST della mod. Riga in `memory/project_prove-dal-vivo.md`.
4. Prova dal vivo delle domande perse, in una volta sola (ICH-264, ICH-650, ICH-653, ICH-676, ICH-677), e le altre
   prove aperte: righe in `memory/project_prove-dal-vivo.md`, ricetta in `memory/reference_verifica-dal-vivo.md`. Una
   prova contro il server vero chiede ogni volta il consenso dell'utente.
5. Sulla VPS: **ICH-496** (blocca ICH-502), ICH-499, ICH-500, ICH-508. Altrove: ICH-572, ICH-265, ICH-266, ICH-504;
   bug ICH-545, ICH-546, ICH-547.
6. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s, ed è un limite inferiore. Accetti il caso com'è, oppure vuoi una issue per ridurre il rischio?
- Il login di Claude Code sulla VPS scade fra il 2026-12-10 e il 2026-12-13: `claude auth login`.
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
