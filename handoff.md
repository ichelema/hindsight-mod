# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-11-28 · Sessione: interattiva-20261128-ich249 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. **ICH-250** (recall sulle 96 registrazioni golden): libera. L'utente avvia
   `/trinity:workflow:1_create-worktree master ICH-250 opus`. Prima leggi `spec/recall/spec.md`
   («Decisioni sui test», vettori di contratto) e la sezione «Recall» di `memory/project_architettura-mod.md`.
3. **Prove dal vivo del recall `live`** (ICH-249, unita senza prova dal vivo): pannello, Esc, reload
   durante l'attesa, 60 s, reranker degradato; elenco in `memory/project_prove-dal-vivo.md`, ricetta in
   `memory/reference_verifica-dal-vivo.md`. Solo VPS o Linux locale; `sleep` sul PC solo con l'utente.
4. Nei prompt di reviewer e implementer scrivi che il Python del legacy non si legge
   (`memory/feedback_insidie-ambiente.md`, «Clean room e subagenti»).
5. **Sulla VPS** (`PLAYBOOK.md` §1): **ICH-598** (benchmark del gate con e senza gli esiti dei comandi,
   poi decisione dell'utente sull'ADR 0031; blocca ICH-251) e **ICH-500** (failcheck in shadow, con le
   prove dal vivo aperte: `memory/project_prove-dal-vivo.md`).
6. Altri ticket liberi: ICH-599 (seconda chiave S3 in chiaro, serve un'ADR), ICH-572, ICH-265, ICH-266,
   ICH-499, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso). Bloccati: ICH-503 da ICH-250, ICH-497 e
   ICH-498; ICH-251 da ICH-598, poi in catena ICH-252 … ICH-256; ICH-262 da ICH-260. Il ticket per il
   costo quadratico di `hasOutcomeSecret` aspetta la decisione di ICH-598.
7. Quando l'utente finisce il lavoro interattivo: `loop-start`.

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
