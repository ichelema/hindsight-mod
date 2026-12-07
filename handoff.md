# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-07 · Sessione: interattiva-20261207-ich-654 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. ADR 0036 (operazioni condizionali di `$.store`, accettata): le due issue di implementazione, una per finestra, non
   esistono ancora (vedi «In attesa dell'utente»). Quella di `raiseLost` porta anche le due prove della riga ICH-654
   di `memory/project_prove-dal-vivo.md` e rifà il commento vecchio in `hindsight-mod/hooks/register.ts` (~r.857).
3. Issue libere, con le decisioni già prese dal 2026-12-05 (`memory/project_decisioni-prese.md`): **ICH-652** (solo
   test, bassa); dai finding di ICH-501: **ICH-661** (ADR: rileggi la memoria prima del ritiro e salta quella
   cambiata), **ICH-662** (indagine dal vivo su altezza e focus del pannello), **ICH-663** (ADR: la riga di ripristino
   suggerisce la PATCH REST). L'utente avvia `/trinity:workflow:1_create-worktree master ICH-NNN`.
4. Prova dal vivo delle domande perse, in una volta sola: ICH-264 (catena di `session.end` sotto 1,5 s), ICH-650
   (una chiave per morte) e ICH-653, punti (2)–(4). Righe in `memory/project_prove-dal-vivo.md`; ricetta con le
   domande e il proxy in `memory/reference_verifica-dal-vivo.md` (ultima voce); lo store vicino ai 4 MiB come per
   ICH-587.
5. Altre prove dal vivo aperte: `memory/project_prove-dal-vivo.md` (ICH-257 … ICH-263, ICH-599, ICH-633; ICH-253 …
   ICH-256 restano sul PC). Una prova contro il server vero chiede ogni volta il consenso dell'utente.
6. Sulla VPS: **ICH-496** (benchmark del gate con Jev su `jev2`, blocca ICH-502), ICH-499 e ICH-500. ICH-508 (live sui
   bank di produzione) non è più bloccata da ICH-501.
7. Ticket liberi fuori dalla VPS: ICH-572, ICH-265, ICH-266, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso).
8. Review: leggi `memory/feedback_insidie-ambiente.md` («Clean room e subagenti», `litellm-bridge:reviewer`,
   «Blast Radius») prima di lanciare reviewer o implementer; nel prompt scrivi che il Python del legacy non si legge.
9. Un cambio a `redact` va riprovato con il doppio confronto differenziale: leggi prima le insidie del confronto in
   `memory/project_architettura-mod.md`, sezione «Redazione».
10. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- Aprire le due issue dell'ADR 0036 con `/trinity:to-tickets` (la avvia solo l'utente): il consumo delle domande
  (`take`, decisione A1 di ICH-260) e la raccolta delle domande perse con `raiseLost` e `collectLost`.
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
