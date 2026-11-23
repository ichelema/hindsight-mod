# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-11-24 · Sessione: interattiva-20261123-ich597 · Milestone corrente: **M2 — Foundation**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo.
2. **ICH-526** (redazione dei segreti in tempo lineare su una catena di chiavi S3): libera, e sblocca
   ICH-246, da cui dipende ICH-248 (recall con il reranker). L'utente avvia
   `/trinity:workflow:1_create-worktree master ICH-526 opus`. Prima leggi `src/core/redact.ts`.
3. **ICH-500** (failcheck in shadow sulla VPS): libera; si fa sulla VPS (`PLAYBOOK.md` §1). Conviene
   farci anche le prove dal vivo aperte di ICH-244 (riga in fondo alla fascia, tetto, `/clear`):
   `memory/project_prove-dal-vivo.md`.
4. Altri ticket liberi: ICH-572 (reload senza superfici), ICH-265, ICH-266, ICH-499 («Interattivo»),
   ICH-504; bug ICH-545, ICH-546, ICH-547 (basso). Bloccati: ICH-248 da ICH-246, ICH-246 da ICH-526,
   ICH-256 da ICH-255, ICH-255 da ICH-254, ICH-262 da ICH-260, ICH-252 da ICH-251, ICH-253 da ICH-252.
5. Per ICH-248: l'evento del reranker che il recall scrive durante il controllo resta nello store
   (ICH-597) ma ricade nella pausa di `fc:rr-notified`; il `sessionId` del recall deve essere `cur.id`.
6. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **PC Windows:** cancellare `~/.claude/settings.json.bak`; prima del prossimo `git pull` copiare
  `CLAUDE_FABLE.md` fuori dal repo e rimetterlo dopo (il pull lo cancella, `ca5ff15`).
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere
  (proposta nelle Note di `spec/ui/spec.md`).
- **Store della mod caricata con `--plugin-dir`:** due chiavi `fc:seen:` della prova di ICH-244 in
  `~/.claude/plugins/store/hindsight-mod_inline-7679f01ccbe2.json` (innocue; il classificatore ha
  rifiutato il ripristino). L'utente può riportare il file a `{}`.
