# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-09 · Sessione: interattiva-20261209-ich-677 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17):
   l'utente lavora in modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di
   `CLAUDE.md`.
2. Issue libere, con le decisioni già prese dal 2026-12-05 (`memory/project_decisioni-prese.md`): **ICH-661** (ADR:
   rileggi la memoria prima del ritiro e salta quella cambiata), **ICH-663** (ADR: la riga di ripristino suggerisce la
   PATCH REST), **ICH-662** (indagine dal vivo su altezza e focus del pannello), **ICH-652** (solo test, bassa).
   Chiedi all'utente quale, poi proponi il comando e fermati:

   ```text
   /trinity:workflow:1_create-worktree master ICH-661
   ```
3. Prova dal vivo delle domande perse, in una volta sola, con la mod vera e lo store vero: ICH-264 (catena di
   `session.end` sotto 1,5 s), ICH-650 (una chiave per morte), ICH-653 punti (2)–(4), ICH-676 (consumo condizionale a
   cavallo di un reload) e ICH-677 (chiavi `ui:lost:` condizionali, tempi dall'inizio di `session.end`). Righe in
   `memory/project_prove-dal-vivo.md`; ricetta in `memory/reference_verifica-dal-vivo.md` (ultima voce); lo store
   vicino ai 4 MiB come per ICH-587; insidie delle mod di misura in `memory/feedback_insidie-ambiente.md`.
4. Altre prove dal vivo aperte: `memory/project_prove-dal-vivo.md` (ICH-257 … ICH-263, ICH-599, ICH-633; ICH-253 …
   ICH-256 restano sul PC). Una prova contro il server vero chiede ogni volta il consenso dell'utente.
5. Sulla VPS: **ICH-496** (benchmark del gate con Jev su `jev2`, blocca ICH-502), ICH-499 e ICH-500. ICH-508 (live sui
   bank di produzione) non è più bloccata da ICH-501.
6. Ticket liberi fuori dalla VPS: ICH-572, ICH-265, ICH-266, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso).
7. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s, ed è un limite inferiore. Accetti il caso com'è (le domande le conta la ricerca delle sessioni
  morte), oppure vuoi una issue per ridurre il rischio?
- Il login di Claude Code sulla VPS scade fra il 2026-12-10 e il 2026-12-13: `claude auth login`.
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
