# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-11-30 · Sessione: interattiva-20261130-ich254 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. **ICH-255, consigliata come prossima issue** (confermare i `retain` con Jev e gestire gli errori del gate): libera
   dopo il merge di ICH-254. Leggi `spec/retain/spec.md` §6, §9, §14, §16 e la sezione Retain di
   `memory/project_architettura-mod.md`: `retainGate` (`src/core/retain.ts`) scrive già `retain_gate` senza Jev,
   `jev_*` e `decision`, e cattura in silenzio gli errori del lavoro staccato (decisione A5). L'utente avvia
   `/trinity:workflow:1_create-worktree master ICH-255 opus`.
3. **Prove dal vivo** solo su VPS o Linux locale (ricetta in `memory/reference_verifica-dal-vivo.md`, elenco in
   `memory/project_prove-dal-vivo.md`). La più utile ora è il gate di ICH-254 in `shadow` con `openai_api_key` vera:
   `maxItems` con `strict` accettato da OpenAI e `$.http.fetch` dopo il ritorno del gestore di `turn.complete`; insieme
   i candidati di ICH-253 contro il server 1.2.1. Restano quelle di ICH-252 e il recall `live` di ICH-249.
   **ICH-500** (failcheck in shadow sulla VPS) non sblocca altre issue.
4. Ticket liberi fuori dalla VPS: ICH-599 (seconda chiave S3 in chiaro, serve un'ADR), ICH-572, ICH-265,
   ICH-266, ICH-499, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso). Bloccata: ICH-262 da ICH-260.
5. Nei prompt di reviewer e implementer scrivi che il Python del legacy non si legge, e nemmeno
   `fixtures/retain/estrai-vettori.py` (`memory/feedback_insidie-ambiente.md`, «Clean room e subagenti»).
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
