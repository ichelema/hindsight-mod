# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-24 · Sessione: interattiva-20261224-ich-546 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17).
2. **ICH-505, PR #78 aperta: non unirla ancora.** Manca la review di Fable su `6e54351`. Il limite d'uso di Fable non è più
   attivo (due review fatte il 24 dicembre), quindi si può avviare subito:

   ```text
   /trinity:workflow:3_independent-review ICH-505 model=fable-high verify=deepseek
   ```

3. Dal 26 dicembre alle 00:24 chiudi l'osservazione (le 10 sessioni ci sono, mancano le 48 ore). Vuole `PASS` e, nella riga
   `AVVIO`, `"legacy":false`. Con `FAIL` guarda prima se l'anomalia è nel log: dalle 19:46 del 24 dicembre la mod installata ha
   il log nuovo di ICH-546. Se riguarda le pagine, segui il ritorno indietro di
   `doc/passaggio-knowledge-page-ich505.md` §5, nel worktree `improvments+ICH-505`:

   ```bash
   bun .claude/worktrees/improvments+ICH-505/spike/ich-505/pagine.mjs osserva 2026-12-23T23:24:53Z
   ```

4. Prima del merge della #78, nel suo branch: unisci `master` (conflitto in `memory/project_decisioni-prese.md`: tieni tutte e
   due le voci); scrivi nel rapporto §4 il cambio del log a metà osservazione e nel §6 il pull con sessioni aperte, che era
   UNVERIFIED (24 dicembre, 3 sessioni: `config` e `bank` riscritti da 25 s dopo, nessun `session_start` né
   `knowledge_page` nuovo; i transcript non sono stati controllati). Poi `mise run test-mod`, esito nella issue e merge dell'utente.
5. Fino al merge della #78: checkout principale su `master` senza altro codice nuovo della mod (la mod installata è un link a
   quella cartella e si ricarica con un pull), niente `git checkout` di commit vecchi in Trinity.
6. Dopo: ICH-500 (failcheck in shadow, VPS), poi ICH-506. Altre libere: ICH-502, ICH-504, ICH-265, ICH-266, ICH-572;
   bug ICH-545, ICH-547.
7. Prove dal vivo aperte in `memory/project_prove-dal-vivo.md`: ICH-661 con ICH-663 su un bank usa-e-getta, e le domande
   perse (ICH-264, ICH-650, ICH-653, ICH-676, ICH-677); ICH-546 con un log vicino a 3 MiB. Le corse vere vogliono il consenso dell'utente.
8. Quando l'utente finisce il lavoro interattivo: `loop-start`.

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
