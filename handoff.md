# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-11-28 · Sessione: interattiva-20261128-ich598 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. **ICH-252, consigliata come prossima issue** (finestra del retain a fine turno e contatore, in shadow):
   libera dopo l'ADR 0031, che toglie gli esiti dei comandi (ICH-251 annullata). Leggi il commento del
   2026-11-28 su ICH-252 e `spec/retain/spec.md` §4–§5 e «Decisioni sui test» (regola per gli 8 casi del
   vettore `finestra` con `outcomes`). Apre la catena ICH-253 … ICH-256, da cui dipende la verifica del
   recall (ICH-255 → ICH-496 → ICH-497 e ICH-498 → ICH-503). L'utente avvia
   `/trinity:workflow:1_create-worktree master ICH-252 opus`.
3. **Prove dal vivo del recall `live`** (ICH-249, unita senza prova dal vivo): pannello, Esc, reload
   durante l'attesa, 60 s, reranker degradato; elenco in `memory/project_prove-dal-vivo.md`, ricetta in
   `memory/reference_verifica-dal-vivo.md`. Solo VPS o Linux locale; `sleep` sul PC solo con l'utente.
   **ICH-500** (failcheck in shadow sulla VPS) non sblocca altre issue: può girare in `shadow` mentre
   l'utente lavora ad altro.
4. Ticket liberi fuori dalla VPS: ICH-599 (seconda chiave S3 in chiaro, serve un'ADR), ICH-572,
   ICH-265, ICH-266, ICH-499, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso). Per una issue l'utente
   avvia `/trinity:workflow:1_create-worktree master ICH-NNN opus`. Bloccata: ICH-262 da ICH-260.
5. Nei prompt di reviewer e implementer scrivi che il Python del legacy non si legge
   (`memory/feedback_insidie-ambiente.md`, «Clean room e subagenti»).
6. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **Clean room:** decidere se rafforzare i deny su `Trinity/hooks/hindsight` perché valgano anche
  per i subagenti sulla macchina Linux locale (nella review di ICH-247 il reviewer ha letto il legacy).
- **PC Windows:** cancellare `~/.claude/settings.json.bak`; prima del prossimo `git pull` copiare
  `CLAUDE_FABLE.md` fuori dal repo e rimetterlo dopo (il pull lo cancella, `ca5ff15`).
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere
  (proposta nelle Note di `spec/ui/spec.md`).
- **Store della mod caricata con `--plugin-dir`:** due chiavi `fc:seen:` della prova di ICH-244 in
  `~/.claude/plugins/store/hindsight-mod_inline-7679f01ccbe2.json` (innocue). L'utente può riportare
  il file a `{}`.
