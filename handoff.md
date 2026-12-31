# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-31 · Sessione: interattiva-20261231-ich-500 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17).
2. **ICH-265, PR #81: review fatta, nessun finding aperto, l'utente non vuole altre review.** Dal worktree
   `improvments+ICH-265`: unisci `master` nel branch (in conflitto; in fondo a `memory/project_decisioni-prese.md` tieni
   tutte le voci), `mise run test-mod` verde, push. Il commit nuovo nasce senza il check `trinity/review`, che il merge
   richiede: vedi «In attesa dell'utente». Dopo il merge dell'utente: `/trinity:workflow:5_remove-worktree improvments+ICH-265`.
   La PR cambia la mod: vale il controllo con `pagine.mjs` del passo 1 di «Chiusura dopo il merge».
3. **ICH-502, PR #82: non unirla prima della fine della sua osservazione** (decisione confermata il 2026-12-31). Restano:
   - facoltativa, prima dell'osservazione, la review mirata degli ultimi fix (la regola della sessione nuova è cambiata):

     ```text
     /trinity:workflow:3_independent-review ICH-502 model=gpt-sol-high verify=sonnet-high since=91b212c06b069d1232175fa4148f9eb14c9b823a
     ```

   - dopo il merge della PR #81 l'utente mette in `/config` della mod `retain_mode: shadow` e le chiavi OpenAI e TypeSafe:
     annota l'ora ISO. Le sessioni aperte nei primi 10 minuti non contano per la soglia. Le altre chiavi restano ferme
     (precondizione del §6 di `doc/verifica-retain-ich502.md`, nel branch); fino alla fine non unire PR che cambiano
     `hindsight-mod/` e non lanciare `chezmoi apply`;
   - alla soglia (48 ore, 10 sessioni nuove con una valutazione, 30 valutazioni), dal worktree `improvments+ICH-502`:
     `bun spike/ich-502/shadow.mjs <ISO di inizio> --n 3`; completa §1, §6 e §8 del rapporto, porta all'utente le decisioni
     qui sotto, unisci `master`, `test-mod` verde, merge dell'utente. Poi, con la sua conferma, cancella
     `~/.claude/tmp/ich502/` e i transcript di prova (`~/.claude/projects/-mnt-data-home-offload-claude-tmp-ich502-*`).
4. Durante l'osservazione di ICH-502 si può lavorare senza merge a **ICH-506** (failcheck in `live`, senza più blocchi: leggi
   prima il §7 di `doc/verifica-failcheck-ich500.md`), ICH-266, ICH-572, ICH-545, ICH-547. Dopo: ICH-508.
5. Prove dal vivo aperte: `memory/project_prove-dal-vivo.md`. Le corse vere vogliono il consenso dell'utente.
6. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **PR #81, check `trinity/review`:** dopo l'unione di `master` lo ripubblichiamo con `review-gate.mjs` senza una nuova review?
- **Transcript di prova di ICH-500:** confermi la cancellazione? Id che finisce con `5a5a05050505`, più `~/.claude/tmp/ich500/`.
- **ICH-502, alla fine dell'osservazione:** la qualità basta per `live`? Soglia di Jev 0,49 (10 salvataggi sbagliati su 43) o
  0,48 (13 su 49)? Valore finale di `retain_mode`? Quali finding F1–F5 del §7 del rapporto diventano issue?
- L'accesso di Claude Code sulla VPS scade fra il 2027-01-05 e il 2027-01-08: `claude auth login`.
- `hindsight-check.sh` del legacy dopo lo spegnimento delle pagine (ICH-505): lo lancia l'utente.
- Commit di Trinity in `hooks/hindsight/` non attesi per `loop/prompt.md` §4: `a05058d`, `744d8e7`, `e7d3a1a`, `4ddc216`,
  `7f9fdc8`, `013a19e` e quelli della PR ichelema/Trinity#110. Li accetti? Serve prima di riavviare il loop. L'elenco non è
  completo: può mancare `c6a1c4b` (shim MCP).
- M3 non ha issue aperte su Linear (controllato il 2026-12-31): la milestone corrente passa a M5, oppure resta M3?
- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s. Accetti il caso com'è, oppure vuoi una issue per ridurre il rischio?
- `session_start` manca in 58 log della mod su 117 (`doc/verifica-knowledge-page-ich499.md` §8): vuoi una issue?
- Catalogo delle chiavi (ICH-631, M5): la valutazione si fa con la mod in uso.
- Pannelli alti 5 righe per `pluginPanes.inlineRows: 5` in `~/.claude.json` (ICH-662): per averli più alti togli la chiave
  a Claude Code chiuso (non provato).
