# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-29 · Sessione: interattiva-20261229-ich-504 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17).
2. **ICH-500, PR #80 aperta: non unirla prima della fine dell'osservazione** (non prima del 2026-12-31 03:16 UTC e con
   almeno 10 sessioni nuove; confermato dall'utente). Fino ad allora non unire PR che cambiano `hindsight-mod/`. Dal
   worktree `improvments+ICH-500`:

   ```bash
   systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 nice -n 19 ionice -c3 \
     bun spike/ich-500/osserva.mjs 2026-12-29T03:16:11Z
   ```

   Alle 17:33 UTC del 2026-12-29: 7 sessioni nuove, nessuna differenza e nessuna anomalia vera, quindi exit 3 (UNVERIFIED,
   non vale come parità). Alla soglia: controlla che `failcheck_mode` sia ancora `shadow` in `~/.claude/settings.json`,
   completa §1 e §7 di `doc/verifica-failcheck-ich500.md`, aggiorna il corpo della PR, poi la review mirata, che copre
   anche gli ultimi fix:

   ```text
   /trinity:workflow:3_independent-review ICH-500 model=fable-high verify=opus-high since=405f1feff3d725094d6e10b618a97b8102695e57
   ```

   Nel prompt del reviewer copia le regole di risorse di `memory/feedback_insidie-ambiente.md` del branch («VPS bloccata da
   una scansione dei transcript»). Dopo il merge: transcript di prova (id che finisce con `5a5a05050505`, cartelle di
   `~/.claude/tmp/ich500/progetti`) da cancellare per id, con la conferma dell'utente.
3. **ICH-265, PR #81 pronta: review fatta, nessun finding aperto, l'utente non vuole altre review.** Il merge viene dopo quello
   della PR #80: unisci `master` nel branch, `mise run test-mod` verde dal worktree, poi il merge dell'utente e
   `/trinity:workflow:5_remove-worktree improvments+ICH-265`. In tutte e due le PR attendi un conflitto in fondo a
   `memory/project_decisioni-prese.md`: tieni tutte le voci.
4. **Durante l'attesa:** ICH-502 (retain e consenso; sblocca ICH-508). Scrive un rapporto in `doc/`, non cambia la mod. La
   corsa di `mise run bench -- gate` (circa 1000 chiamate) e le scritture sul bank usa-e-getta vogliono il consenso
   dell'utente; nel piano decidi con lui se le sessioni di prova aspettano la fine dell'osservazione di ICH-500.

   ```text
   /trinity:workflow:1_create-worktree master ICH-502
   ```

5. Dopo i due merge: ICH-506 (failcheck in `live`) e ICH-266 (pannello `/hindsight`, sullo stesso codice di ICH-265: gli
   errori dei suoi disegni vanno in `redrawsDebug`). Altre libere: ICH-572; bug ICH-545, ICH-547.
6. Prove dal vivo aperte in `memory/project_prove-dal-vivo.md`: ICH-661 con ICH-663, le domande perse (ICH-264, ICH-650,
   ICH-653, ICH-676, ICH-677), ICH-546 con un log vicino a 3 MiB. Le corse vere vogliono il consenso dell'utente.
7. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- `hindsight-check.sh` del legacy dopo lo spegnimento delle pagine (ICH-505): lo lancia l'utente. La suite Python è verde
  (308 test, corsa isolata di ICH-504 del 2026-12-29).
- Commit di Trinity in `hooks/hindsight/` non attesi per `loop/prompt.md` §4: `a05058d`, `744d8e7`, `e7d3a1a`, `4ddc216`,
  `7f9fdc8` e quelli della PR ichelema/Trinity#110 (merge `c1f9ef7`, solo un test). Li accetti? Serve prima di riavviare il
  loop. L'elenco non è stato ricontrollato dal 2026-12-19: può mancare `c6a1c4b` (shim MCP).
- M3 non ha issue aperte su Linear: la milestone corrente passa a M5, oppure resta M3?
- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s. Accetti il caso com'è, oppure vuoi una issue per ridurre il rischio?
- `session_start` manca nel log di 3 REPL su 4 appena aperte (`doc/verifica-knowledge-page-ich499.md` §8): vuoi una issue?
- Catalogo delle chiavi (ICH-631, M5): la valutazione si fa con la mod in uso.
- Pannelli alti 5 righe per `pluginPanes.inlineRows: 5` in `~/.claude.json` (ICH-662): per averli più alti togli la chiave
  a Claude Code chiuso (non provato).
