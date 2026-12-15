# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-15 · Sessione: interattiva-20261215-ich-498 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17):
   l'utente lavora in modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di
   `CLAUDE.md`. Per sapere su quale macchina sei usa `hostname` (`ov-beb073` = VPS), non il percorso.
2. Scegli con l'utente la prossima issue. ICH-503 (verifica del recall: prima corsa vera di `filtro` e `recall` sulla
   VPS) non ha più blocchi dopo ICH-498. Sulla VPS anche ICH-502 (prima corsa vera di `mise run bench -- gate`),
   ICH-499, ICH-500, ICH-508; altrove ICH-572, ICH-265, ICH-266, ICH-504; bug ICH-545, ICH-546, ICH-547. Poi proponi
   il comando e fermati:

   ```text
   /trinity:workflow:1_create-worktree master ICH-NNN
   ```
3. Per ICH-503 e ICH-502: le corse vere chiamano il server di produzione e i fornitori a pagamento, quindi chiedono il
   consenso dell'utente. Comandi e insidie in `memory/reference_comandi.md` («Benchmark della mod»); cosa osservare
   nelle righe ICH-496, ICH-497 e ICH-498 di `memory/project_prove-dal-vivo.md`.
4. Prova dal vivo di ICH-661 e ICH-663 sulla VPS, in una volta sola, su un bank usa-e-getta come ICH-501: per prima
   l'uguaglianza del `text` fra GET, recall e `/memories/list`, poi la riga «memoria ritirata» con l'URL di
   ripristino. Righe in `memory/project_prove-dal-vivo.md`.
5. Prova dal vivo delle domande perse, in una volta sola (ICH-264, ICH-650, ICH-653, ICH-676, ICH-677), e le altre
   prove aperte: ricetta in `memory/reference_verifica-dal-vivo.md`. Una prova contro il server vero chiede ogni volta
   il consenso dell'utente.
6. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s, ed è un limite inferiore. Accetti il caso com'è, oppure vuoi una issue per ridurre il rischio?
- Il login di Claude Code sulla VPS scadeva a breve (il 2026-12-12 diceva «expires in 2 days»): `claude auth login`.
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
- Pannelli sopra il prompt alti 5 righe per `pluginPanes.inlineRows: 5` in `~/.claude.json` (ICH-662): per averli più
  alti togli la chiave a Claude Code chiuso (non provato).
