# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-11-24 · Sessione: interattiva-20261124-ich526 · Milestone corrente: **M2 — Foundation**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo.
2. **ICH-246** (recall in shadow su un bank, filtro spento): libera dopo ICH-526, sblocca ICH-247 e
   ICH-248. L'utente avvia `/trinity:workflow:1_create-worktree master ICH-246 opus`. Prima leggi
   `spec/recall/spec.md` e, in `memory/project_architettura-mod.md`, le sezioni «Redazione» e
   «Failcheck».
3. **ICH-500** (failcheck in shadow sulla VPS): libera; si fa sulla VPS (`PLAYBOOK.md` §1). Conviene
   farci anche le prove dal vivo aperte di ICH-244: `memory/project_prove-dal-vivo.md`.
4. Altri ticket liberi: ICH-572 (reload senza superfici), ICH-265, ICH-266, ICH-499 («Interattivo»),
   ICH-504; bug ICH-545, ICH-546, ICH-547 (basso). Bloccati: ICH-247 e ICH-248 da ICH-246, ICH-256
   da ICH-255, ICH-255 da ICH-254, ICH-262 da ICH-260, ICH-252 da ICH-251, ICH-253 da ICH-252.
5. Per ICH-248: l'evento del reranker che il recall scrive durante il controllo resta nello store
   (ICH-597) ma ricade nella pausa di `fc:rr-notified`; il `sessionId` del recall deve essere `cur.id`.
6. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **`hasOutcomeSecret` quadratico:** con `'eyJ-'.repeat(50000)` impiega circa 1,5 s (S5, review di
  ICH-526). La userà il retain (`spec/retain/spec.md` §5). Aprire un ticket prima di ICH-256?
- **Limite noto di S3:** `pwd:abcdefgh-pwd: 12345678` → `[REDACTED] 12345678`, il secondo valore resta
  in chiaro (`memory/project_architettura-mod.md`, «Redazione»). Aprire un ticket con un'ADR?
- **PC Windows:** cancellare `~/.claude/settings.json.bak`; prima del prossimo `git pull` copiare
  `CLAUDE_FABLE.md` fuori dal repo e rimetterlo dopo (il pull lo cancella, `ca5ff15`).
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere
  (proposta nelle Note di `spec/ui/spec.md`).
- **Store della mod caricata con `--plugin-dir`:** due chiavi `fc:seen:` della prova di ICH-244 in
  `~/.claude/plugins/store/hindsight-mod_inline-7679f01ccbe2.json` (innocue). L'utente può riportare
  il file a `{}`.
