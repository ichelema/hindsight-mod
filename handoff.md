# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-22 · Sessione: interattiva-20261222-ich-798 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17):
   l'utente lavora in modo interattivo. Per sapere su quale macchina sei usa `hostname` (`ov-beb073` = VPS).
2. Issue consigliata: ICH-505 (knowledge page a `live`, spenta nel legacy), ora senza blocchi. Sblocca ICH-506 insieme a
   ICH-500. Vuole l'utente presente, il PC e un `pg_dump` fresco. Prima leggi i prerequisiti nel commento del 2026-12-22
   su ICH-505: `hindsight-mod.json` in ogni progetto con pagine sue (sulla VPS ne mancano 7 su 8: ADR 0040), remote di
   Trinity sul PC, nessun `auto,core` esplicito in `/config`. Poi proponi il comando e fermati:

   ```text
   /trinity:workflow:1_create-worktree master ICH-505
   ```
3. Altre issue libere: sulla VPS ICH-500 (failcheck in shadow, serve a ICH-506) e ICH-502 (prima corsa vera di
   `mise run bench -- gate`); ICH-504 (regole di `inject-core-behavior.sh` in Trinity, serve a ICH-507); ICH-265, ICH-266;
   ICH-572; bug ICH-545, ICH-546, ICH-547.
4. Per le prove dal vivo riusa `spike/ich-499/` e `memory/reference_verifica-dal-vivo.md`: riavvii e stop di
   `hindsight.service` li lancia l'utente.
5. Ogni corsa vera chiama il server di produzione e i fornitori a pagamento: chiede il consenso dell'utente
   (`memory/reference_comandi.md`). Test un file alla volta e a bassa priorità, `test-mod` in background.
6. Prova dal vivo di ICH-661 e ICH-663 sulla VPS, in una volta sola, su un bank usa-e-getta come ICH-501, e prova delle
   domande perse (ICH-264, ICH-650, ICH-653, ICH-676, ICH-677). Righe in `memory/project_prove-dal-vivo.md`.
7. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- Transcript delle prove di ICH-798: 49 file, elencati per percorso in `~/.claude/tmp/ich499/transcript-ich798.txt` sulla
  VPS. Li cancello?
- Cinque commit di Trinity in `hooks/hindsight/` non sono tra quelli attesi di `loop/prompt.md` §4: `a05058d`,
  `744d8e7`, `e7d3a1a`, `4ddc216`, `7f9fdc8`. Li accetti? Serve prima di riavviare il loop.
- M3 non ha issue aperte su Linear: la milestone corrente passa a M5, oppure resta M3?
- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s, ed è un limite inferiore. Accetti il caso com'è, oppure vuoi una issue per ridurre il rischio?
- `session_start` manca nel log di 3 REPL su 4 appena aperte (`doc/verifica-knowledge-page-ich499.md` §8): vuoi una issue?
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
- Pannelli sopra il prompt alti 5 righe per `pluginPanes.inlineRows: 5` in `~/.claude.json` (ICH-662): per averli più
  alti togli la chiave a Claude Code chiuso (non provato).
