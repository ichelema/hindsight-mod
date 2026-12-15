# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-15 · Sessione: interattiva-20261215-ich-497 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17):
   l'utente lavora in modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di
   `CLAUDE.md`.
2. Scegli con l'utente la prossima issue. ICH-498 (benchmark `recall`) è l'ultima che blocca ICH-503 (verifica del
   recall) insieme a ICH-497, ora unita. Sulla VPS: ICH-502 (prima corsa vera di `mise run bench -- gate`), ICH-499,
   ICH-500, ICH-508; altrove ICH-572, ICH-265, ICH-266, ICH-504; bug ICH-545, ICH-546, ICH-547. Poi proponi il
   comando e fermati:

   ```text
   /trinity:workflow:1_create-worktree master ICH-NNN
   ```
3. ICH-498 aggiunge il sottocomando `recall` sulla base comune di ICH-496 e ICH-497 (`run.ts`: `apri`, `ripresa`,
   `inizia`, `esecuzione`, `scrivi`, `chiudi`; `rapporto` sceglie dal `sottocomando` di `corsa.json`): leggi la
   sezione «Benchmark» di `memory/project_architettura-mod.md` e le decisioni del 2026-12-15 (A1–A9 e ICH-497) in
   `memory/project_decisioni-prese.md`.
4. Prova dal vivo di ICH-661 e ICH-663 sulla VPS, in una volta sola, su un bank usa-e-getta come ICH-501: per prima
   l'uguaglianza del `text` fra GET, recall e `/memories/list`, poi la riga «memoria ritirata» con l'URL di
   ripristino. Righe in `memory/project_prove-dal-vivo.md`.
5. Prova dal vivo delle domande perse, in una volta sola (ICH-264, ICH-650, ICH-653, ICH-676, ICH-677), e le altre
   prove aperte: righe in `memory/project_prove-dal-vivo.md`, ricetta in `memory/reference_verifica-dal-vivo.md`. Una
   prova contro il server vero chiede ogni volta il consenso dell'utente.
6. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s, ed è un limite inferiore. Accetti il caso com'è, oppure vuoi una issue per ridurre il rischio?
- Il login di Claude Code sulla VPS scadeva a breve (il 2026-12-12 diceva «expires in 2 days»): `claude auth login`.
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
- Pannelli sopra il prompt alti 5 righe per `pluginPanes.inlineRows: 5` in `~/.claude.json` (ICH-662): per averli più
  alti togli la chiave a Claude Code chiuso (non provato).
