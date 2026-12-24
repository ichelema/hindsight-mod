# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-24 · Sessione: interattiva-20261224-ich-505 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17).
2. **ICH-505 è in corso, PR #78 aperta: non unirla ancora.** La knowledge page è a `live` sulla VPS dal 2026-12-24 alle
   00:24 e il legacy è spento (Trinity #109 unita). Rapporto nel worktree `improvments+ICH-505`:
   `doc/passaggio-knowledge-page-ich505.md`. Dal 25 dicembre alle 14:00, quando si azzera il limite d'uso di Fable, manca la
   sua review sull'ultimo commit (`6e54351`):

   ```text
   /trinity:workflow:3_independent-review ICH-505 model=fable-high verify=deepseek
   ```

3. Dal 26 dicembre alle 00:24 chiudi l'osservazione (48 ore e 10 sessioni interattive nuove). Vuole `PASS` e, nella riga
   `AVVIO`, `"legacy":false`. Scrivi l'esito nella issue; con la review a posto l'utente unisce la PR #78:

   ```bash
   bun .claude/worktrees/improvments+ICH-505/spike/ich-505/pagine.mjs osserva 2026-12-23T23:24:53Z
   ```

4. Fino al merge della #78: checkout principale su `master` (la mod installata è un link a quella cartella), niente
   `git checkout` di commit vecchi in Trinity. Con `FAIL` segui il ritorno indietro del rapporto §5.
5. Dopo ICH-505: ICH-500 (failcheck in shadow, VPS), poi ICH-506. Altre libere: ICH-502, ICH-504, ICH-265, ICH-266, ICH-572;
   bug ICH-545, ICH-546, ICH-547.
6. Prove dal vivo aperte in `memory/project_prove-dal-vivo.md`: ICH-661 con ICH-663 su un bank usa-e-getta, e le domande
   perse (ICH-264, ICH-650, ICH-653, ICH-676, ICH-677). Le corse vere vogliono il consenso dell'utente.
7. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- Test e `hindsight-check.sh` del legacy dopo lo spegnimento delle pagine (ICH-505): li lancia l'utente.
- Cinque commit di Trinity in `hooks/hindsight/` non sono tra quelli attesi di `loop/prompt.md` §4: `a05058d`,
  `744d8e7`, `e7d3a1a`, `4ddc216`, `7f9fdc8`. Li accetti? Serve prima di riavviare il loop.
- M3 non ha issue aperte su Linear: la milestone corrente passa a M5, oppure resta M3?
- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s. Accetti il caso com'è, oppure vuoi una issue per ridurre il rischio?
- `session_start` manca nel log di 3 REPL su 4 appena aperte (`doc/verifica-knowledge-page-ich499.md` §8): vuoi una issue?
- Catalogo delle chiavi (ICH-631, M5): la valutazione si fa con la mod in uso.
- Pannelli alti 5 righe per `pluginPanes.inlineRows: 5` in `~/.claude.json` (ICH-662): per averli più alti togli la chiave
  a Claude Code chiuso (non provato).
