# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-11-23 · Sessione: interattiva-20261123-prova-desktop · Milestone corrente: **M2 — Foundation**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo.
2. **ICH-244** (avviso del failcheck nella fascia): la prova su Desktop è fatta, l'origine è
   `composer` (`memory/reference_api-mod-verificate.md`, riga «Claude Code Desktop»). L'utente avvia
   `/trinity:workflow:1_create-worktree master ICH-244 opus`. Prima leggi «Failcheck» in
   `memory/project_architettura-mod.md`: il testo della fascia va costruito a parte.
3. Altri ticket liberi: ICH-572 (un reload senza superfici non legge la scheda e scrive un secondo
   `session_start`, stessa area di ICH-587), ICH-265, ICH-266, ICH-499 («Interattivo»), ICH-504,
   ICH-526; bug ICH-545, ICH-546, ICH-547 (basso). Bloccati: ICH-245 da ICH-244, ICH-246 da
   ICH-526, ICH-252 da ICH-251, ICH-253 da ICH-252.
4. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **ICH-555** (bug basso): serve una decisione dell'utente (ADR 0001).
- **PC Windows:** cancellare `~/.claude/settings.json.bak`; prima del prossimo `git pull` copiare
  `CLAUDE_FABLE.md` fuori dal repo e rimetterlo dopo (il pull lo cancella, `ca5ff15`).
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere
  (proposta nelle Note di `spec/ui/spec.md`).
