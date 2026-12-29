# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-29 · Sessione: interattiva-20261229-ich-265 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17).
2. **ICH-500, PR #80 aperta: non unirla prima della fine dell'osservazione** (non prima del 2026-12-31 03:16 UTC e con
   almeno 10 sessioni nuove; confermato dall'utente). Fino ad allora non unire PR che cambiano `hindsight-mod/`. Dal
   worktree `improvments+ICH-500`:

   ```bash
   systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 nice -n 19 ionice -c3 \
     bun spike/ich-500/osserva.mjs 2026-12-29T03:16:11Z
   ```

   Alla soglia: controlla che `failcheck_mode` sia ancora `shadow` in `~/.claude/settings.json`, completa §1 e §7 di
   `doc/verifica-failcheck-ich500.md` (exit 3 = UNVERIFIED, non vale come parità), aggiorna il corpo della PR, poi la review
   mirata, che copre anche gli ultimi fix:

   ```text
   /trinity:workflow:3_independent-review ICH-500 model=fable-high verify=opus-high since=405f1feff3d725094d6e10b618a97b8102695e57
   ```

   Nel prompt del reviewer copia le regole di risorse di `memory/feedback_insidie-ambiente.md` del branch («VPS bloccata da
   una scansione dei transcript»). Dopo il merge: transcript di prova (id che finisce con `5a5a05050505`, cartelle di
   `~/.claude/tmp/ich500/progetti`) da cancellare per id, con la conferma dell'utente.
3. **ICH-265, PR #81 pronta: review fatta, nessun finding aperto, l'utente non vuole altre review.** Il merge viene dopo quello
   della PR #80: unisci `master` nel branch (tutte e due toccano `memory/`), `mise run test-mod` verde dal worktree, poi il
   merge dell'utente e `/trinity:workflow:5_remove-worktree improvments+ICH-265`.
4. **Durante l'attesa:** ICH-504, in una sessione aperta nel repo di Trinity. Cambia solo Trinity, quindi il merge non aspetta
   ICH-500; prima l'utente sceglie come lo script legge lo stato della mod.
5. Dopo i due merge: ICH-506 (failcheck in `live`) e ICH-266 (pannello `/hindsight`, sullo stesso codice di ICH-265: gli
   errori dei suoi disegni vanno in `redrawsDebug`). Altre libere: ICH-502, ICH-572; bug ICH-545, ICH-547.
6. Prove dal vivo aperte in `memory/project_prove-dal-vivo.md`: ICH-661 con ICH-663, le domande perse (ICH-264, ICH-650,
   ICH-653, ICH-676, ICH-677), ICH-546 con un log vicino a 3 MiB. Le corse vere vogliono il consenso dell'utente.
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
