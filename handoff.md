# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-01 · Sessione: interattiva-20261201-ich256 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. **Prova dal vivo di ICH-256, consigliata prima di ICH-257:** da ICH-256 `retain_mode: live` fa POST vere. Solo su
   VPS o Linux locale e solo con un `retain_bank` di prova, mai il bank vero (`memory/reference_verifica-dal-vivo.md`;
   cosa osservare in `memory/project_prove-dal-vivo.md`, righe ICH-254, ICH-255 e ICH-256).
3. **ICH-257** (domande di salvataggio con il context proposto), libera dopo ICH-256: l'utente avvia
   `/trinity:workflow:1_create-worktree master ICH-257 opus`. Poi in fila ICH-258, ICH-259 e ICH-260.
4. Sulla VPS: **ICH-496** (benchmark del gate con Jev su `jev2`), ICH-499 e ICH-500 (knowledge page e failcheck
   in shadow).
5. Ticket liberi fuori dalla VPS: ICH-599 (seconda chiave S3 in chiaro, serve un'ADR), ICH-572, ICH-265,
   ICH-266, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso). Bloccata: ICH-262 da ICH-260.
6. Nei prompt di reviewer e implementer scrivi che il Python del legacy non si legge, e nemmeno
   `fixtures/retain/estrai-vettori.py` (`memory/feedback_insidie-ambiente.md`, «Clean room e subagenti»).
7. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **Retain `live`:** dove la mod è caricata (per esempio Desktop con `CLAUDE_CODE_PLUGIN_DIRS`), tenere
  `retain_mode` diverso da `live` finché la prova del punto 2 non è fatta.
- **Clean room:** decidere se rafforzare i deny su `Trinity/hooks/hindsight` perché valgano anche
  per i subagenti sulla macchina Linux locale (nella review di ICH-247 il reviewer ha letto il legacy).
- **PC Windows:** cancellare `~/.claude/settings.json.bak`; prima del prossimo `git pull` copiare
  `CLAUDE_FABLE.md` fuori dal repo e rimetterlo dopo (il pull lo cancella, `ca5ff15`).
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere
  (proposta nelle Note di `spec/ui/spec.md`).
- **Store della mod caricata con `--plugin-dir`:** due chiavi `fc:seen:` della prova di ICH-244 in
  `~/.claude/plugins/store/hindsight-mod_inline-7679f01ccbe2.json` (innocue). L'utente può riportare
  il file a `{}`.
