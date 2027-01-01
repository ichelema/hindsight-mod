# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2027-01-01 · Sessione: interattiva-20270101-ich-266 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. Esegui i passi 1–4 di «Riprendere il lavoro» in `CLAUDE.md`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17).
2. **ICH-502, PR #82: osservazione in corso dal `2026-12-31T21:03:13Z`** (`retain_mode: shadow`). Al 2027-01-01 20:45 UTC:
   **1 sessione nuova su 10** con una valutazione, 24 valutazioni su 30, nessun FAIL. Servono sessioni nuove (non riprese) con
   almeno 3 turni, nate dopo le 21:13:13 UTC del 2026-12-31. Finisce non prima del 2027-01-02 21:03 UTC.
   - Fino alla fine non unire la PR #82 né altre PR che cambiano `hindsight-mod/`, non cambiare le opzioni della mod
     (precondizione del §6 di `doc/verifica-retain-ich502.md`, nel branch), non lanciare `chezmoi apply`.
   - Dalle 20:50:59 UTC del 2027-01-01 la mod installata è a `f6c8da8` (ICH-266) invece di `2b57a2b`: stesso retain,
     osservazione non ripartita (decisione dell'utente, `memory/project_decisioni-prese.md`). Scrivilo nel §6 del rapporto.
   - Facoltativa, prima di `shadow.mjs`, la review mirata degli ultimi fix (la regola della sessione nuova è cambiata):

     ```text
     /trinity:workflow:3_independent-review ICH-502 model=gpt-sol-high verify=sonnet-high since=91b212c06b069d1232175fa4148f9eb14c9b823a
     ```

   - Alla soglia (48 ore, 10 sessioni nuove con una valutazione, 30 valutazioni), dal worktree `improvments+ICH-502`:
     `bun spike/ich-502/shadow.mjs 2026-12-31T21:03:13Z --n 3`; completa §1, §6 e §8 del rapporto, porta all'utente le
     decisioni qui sotto, unisci `master` (il check `trinity/review` va ripubblicato: `memory/feedback_insidie-ambiente.md`),
     `test-mod` verde, merge dell'utente. Poi, con la sua conferma, cancella `~/.claude/tmp/ich502/` e i transcript di prova
     (`~/.claude/projects/-mnt-data-home-offload-claude-tmp-ich502-*`).
3. Nel frattempo, senza merge: **ICH-267** (cambiare le chiavi dal pannello, sbloccata da ICH-266), ICH-572, ICH-545, ICH-547.
   In ICH-267 titolo e forse testo nominano ancora `/hindsight`: il comando è `/hindsight-impostazioni`. Dillo all'utente
   prima di lavorarla.
   Dopo l'osservazione: **ICH-506** (failcheck in `live`; il cambio in `/config` ricarica la mod in tutte le sessioni e
   renderebbe ignoto il contatore del retain; leggi prima il §7 di `doc/verifica-failcheck-ich500.md`), poi ICH-507 e ICH-508.
4. Prove dal vivo aperte: `memory/project_prove-dal-vivo.md`. Le corse vere vogliono il consenso dell'utente.
5. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **ICH-502, alla fine dell'osservazione:** la qualità basta per `live`? Soglia di Jev 0,49 (10 salvataggi sbagliati su 43) o
  0,48 (13 su 49)? Valore finale di `retain_mode`? Quali finding F1–F5 del §7 del rapporto diventano issue?
- L'accesso di Claude Code sulla VPS scade fra il 2027-01-05 e il 2027-01-08: `claude auth login`.
- `hindsight-check.sh` del legacy dopo lo spegnimento delle pagine (ICH-505): lo lancia l'utente.
- Commit di Trinity in `hooks/hindsight/` non attesi per `loop/prompt.md` §4: `a05058d`, `744d8e7`, `e7d3a1a`, `4ddc216`,
  `7f9fdc8`, `013a19e` e quelli della PR ichelema/Trinity#110. Li accetti? Serve prima di riavviare il loop. L'elenco non è
  completo: può mancare `c6a1c4b` (shim MCP).
- M3 non ha issue aperte su Linear (controllato il 2027-01-01): la milestone corrente passa a M5, oppure resta M3?
- Scadenza di `session.end` (ICH-677, `doc/spike-ich677.md`): vicino ai 4 MiB 2 catene del conteggio su 240 hanno
  superato 1 s. Accetti il caso com'è, oppure vuoi una issue per ridurre il rischio?
- `session_start` manca in 58 log della mod su 117 (`doc/verifica-knowledge-page-ich499.md` §8): vuoi una issue?
- Catalogo delle chiavi (ICH-631, M5): la valutazione si fa con la mod in uso.
- Pannelli alti 5 righe per `pluginPanes.inlineRows: 5` in `~/.claude.json` (ICH-662): per averli più alti togli la chiave
  a Claude Code chiuso (non provato).
