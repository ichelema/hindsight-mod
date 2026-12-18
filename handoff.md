# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-18 · Sessione: interattiva-20261218-ich-774 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17):
   l'utente lavora in modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di
   `CLAUDE.md`. Per sapere su quale macchina sei usa `hostname` (`ov-beb073` = VPS), non il percorso.
2. Scegli con l'utente la prossima issue. ICH-507 (recall in `live`) resta bloccata da ICH-504 e ICH-506. ICH-504
   (regole di `inject-core-behavior.sh` in Trinity) è libera; ICH-506 (failcheck in `live`) aspetta ICH-500 e ICH-505.
   Sulla VPS anche ICH-502 (prima corsa vera di `mise run bench -- gate`), ICH-499, ICH-500, ICH-508; altrove ICH-572,
   ICH-265, ICH-266; bug ICH-545, ICH-546, ICH-547. Poi proponi il comando e fermati:

   ```text
   /trinity:workflow:1_create-worktree master ICH-NNN
   ```
3. Ogni corsa vera chiama il server di produzione e i fornitori a pagamento: chiede il consenso dell'utente
   (`memory/reference_comandi.md`, «Benchmark della mod» e «Misure del recall dal vivo»).
4. Test un file alla volta e a bassa priorità, `test-mod` in background (`memory/feedback_insidie-ambiente.md`, «Test a
   bassa priorità»).
5. Prova dal vivo di ICH-661 e ICH-663 sulla VPS, in una volta sola, su un bank usa-e-getta come ICH-501, e prova delle
   domande perse (ICH-264, ICH-650, ICH-653, ICH-676, ICH-677); il filtro con le etichette `0..n-1` di ICH-774 si
   prova con ICH-507. Righe in `memory/project_prove-dal-vivo.md`, ricetta in `memory/reference_verifica-dal-vivo.md`.
6. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s, ed è un limite inferiore. Accetti il caso com'è, oppure vuoi una issue per ridurre il rischio?
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
- Pannelli sopra il prompt alti 5 righe per `pluginPanes.inlineRows: 5` in `~/.claude.json` (ICH-662): per averli più
  alti togli la chiave a Claude Code chiuso (non provato).
- Le cartelle private delle prove di ICH-503 (`~/.claude/tmp/ich503/`, con i testi delle memorie) sono ancora sulla VPS:
  `doc/verifica-recall-ich503.md` dice di cancellarle a fine prova. Le cancello, o servono a ICH-507?
