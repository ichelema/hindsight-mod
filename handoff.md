# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-30 · Sessione: interattiva-20261230-ich-502 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17).
2. **ICH-500, PR #80: dal 2026-12-31 03:16 UTC finisce l'osservazione.** Prima non unire PR che cambiano `hindsight-mod/`.
   Le sessioni nuove bastano (29 su 10 alle 20:25 UTC del 2026-12-30, nessuna differenza). Dal worktree
   `improvments+ICH-500`:

   ```bash
   systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 nice -n 19 ionice -c3 \
     bun spike/ich-500/osserva.mjs 2026-12-29T03:16:11Z
   ```

   Senza un'anomalia vera l'esito resta UNVERIFIED (exit 3) e non vale come parità. Controlla che `failcheck_mode` sia
   ancora `shadow` in `~/.claude/settings.json`, completa §1 e §7 di `doc/verifica-failcheck-ich500.md`, unisci `master` nel
   branch (la PR è in conflitto), aggiorna il corpo della PR, poi la review mirata, che copre anche gli ultimi fix:

   ```text
   /trinity:workflow:3_independent-review ICH-500 model=fable-high verify=opus-high since=405f1feff3d725094d6e10b618a97b8102695e57
   ```

   Nel prompt del reviewer copia le regole di risorse di `memory/feedback_insidie-ambiente.md` del branch («VPS bloccata da
   una scansione dei transcript»). Dopo il merge: transcript di prova (id che finisce con `5a5a05050505`, cartelle di
   `~/.claude/tmp/ich500/progetti`) da cancellare per id, con la conferma dell'utente.
3. **ICH-265, PR #81: review fatta, nessun finding aperto, l'utente non vuole altre review.** Dopo il merge della PR #80:
   unisci `master` nel branch (in conflitto), `mise run test-mod` verde dal worktree, merge dell'utente,
   `/trinity:workflow:5_remove-worktree improvments+ICH-265`. In fondo a `memory/project_decisioni-prese.md` tieni tutte
   le voci.
4. **ICH-502, PR #82: non unirla prima della fine della sua osservazione.** Laboratorio, benchmark e due review con i fix
   sono fatti (`b46e715`). Restano, in ordine:
   - facoltativa, prima dell'osservazione, la review mirata degli ultimi fix:

     ```text
     /trinity:workflow:3_independent-review ICH-502 model=gpt-sol-high verify=sonnet-high since=a13d8ba5fa3c68476eb3e0b744b9ec46ba64a41a
     ```

   - dopo i due merge l'utente mette in `/config` della mod `retain_mode: shadow` e le chiavi OpenAI e TypeSafe: annota
     l'ora ISO. Le altre chiavi restano ferme come dice la precondizione del §6 di `doc/verifica-retain-ich502.md` (nel
     branch). Fino alla fine non unire altre PR che cambiano `hindsight-mod/` e non lanciare `chezmoi apply`, che toglie
     le opzioni di `/config`;
   - alla soglia (48 ore, 10 sessioni nuove con una valutazione, 30 valutazioni), dal worktree `improvments+ICH-502`:
     `bun spike/ich-502/shadow.mjs <ISO di inizio> --n 3`;
   - completa §1, §6 e §8 del rapporto, porta all'utente le decisioni qui sotto, unisci `master`, `test-mod` verde, merge
     dell'utente. Poi, con la sua conferma, cancella `~/.claude/tmp/ich502/` e i transcript di prova
     (`~/.claude/projects/-mnt-data-home-offload-claude-tmp-ich502-*`).
5. Durante l'osservazione di ICH-502 si può lavorare senza merge a ICH-506 (failcheck in `live`), ICH-266 (pannello
   `/hindsight`: gli errori dei suoi disegni vanno in `redrawsDebug`), ICH-572, ICH-545, ICH-547. Dopo: ICH-508.
6. Prove dal vivo aperte: `memory/project_prove-dal-vivo.md` del branch di ICH-502, più aggiornato di `master`. Le corse
   vere vogliono il consenso dell'utente.
7. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **ICH-502, alla fine dell'osservazione:** la qualità basta per `live`? Soglia di Jev 0,49 (10 salvataggi sbagliati su 43) o
  0,48 (13 su 49)? Valore finale di `retain_mode`? Quali finding F1–F5 del §7 del rapporto diventano issue?
- L'accesso di Claude Code sulla VPS scade fra il 2027-01-05 e il 2027-01-08: `claude auth login`.
- `hindsight-check.sh` del legacy dopo lo spegnimento delle pagine (ICH-505): lo lancia l'utente.
- Commit di Trinity in `hooks/hindsight/` non attesi per `loop/prompt.md` §4: `a05058d`, `744d8e7`, `e7d3a1a`, `4ddc216`,
  `7f9fdc8` e quelli della PR ichelema/Trinity#110 (merge `c1f9ef7`, solo un test). Li accetti? Serve prima di riavviare il
  loop. L'elenco non è stato ricontrollato dal 2026-12-19: può mancare `c6a1c4b` (shim MCP).
- M3 non ha issue aperte su Linear: la milestone corrente passa a M5, oppure resta M3?
- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s. Accetti il caso com'è, oppure vuoi una issue per ridurre il rischio?
- `session_start` manca in 58 log della mod su 117 (`doc/verifica-knowledge-page-ich499.md` §8): vuoi una issue?
- Catalogo delle chiavi (ICH-631, M5): la valutazione si fa con la mod in uso.
- Pannelli alti 5 righe per `pluginPanes.inlineRows: 5` in `~/.claude.json` (ICH-662): per averli più alti togli la chiave
  a Claude Code chiuso (non provato).
