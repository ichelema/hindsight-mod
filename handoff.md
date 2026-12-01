# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-01 · Sessione: interattiva-20261201-ich255 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. **ICH-256, consigliata** (salvare le memorie sicure senza domande), libera dopo ICH-255: toglie lo `shadow`
   forzato di `retainOn`, quindi rende vivi l'avviso del gate e la sua guardia. Allinea `spec/retain/spec.md` §6 e
   §16 alle decisioni 4 e 5 di ICH-255 (`memory/project_decisioni-prese.md`); la review di ICH-255 propone i test del
   `catch` di `retainGateOn` e dei gate sovrapposti. L'utente avvia `/trinity:workflow:1_create-worktree master ICH-256 opus`.
3. **Prove dal vivo** solo su VPS o Linux locale (`memory/reference_verifica-dal-vivo.md`, elenco in
   `memory/project_prove-dal-vivo.md`). Le più utili, prima di ICH-256: ICH-254 e ICH-255 in `shadow` con chiavi
   OpenAI e TypeSafe vere (schema strict, risposta di TypeSafe, `$.http.fetch`, `$.store`, `$.ui.log` dal lavoro staccato).
4. Sulla VPS: **ICH-496** (benchmark del gate con Jev su `jev2`, libera dopo ICH-255), ICH-499 e ICH-500
   (knowledge page e failcheck in shadow).
5. Ticket liberi fuori dalla VPS: ICH-599 (seconda chiave S3 in chiaro, serve un'ADR), ICH-572, ICH-265,
   ICH-266, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso). Bloccate: ICH-262 da ICH-260, ICH-257 da ICH-256.
6. Nei prompt di reviewer e implementer scrivi che il Python del legacy non si legge, e nemmeno
   `fixtures/retain/estrai-vettori.py` (`memory/feedback_insidie-ambiente.md`, «Clean room e subagenti»).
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
