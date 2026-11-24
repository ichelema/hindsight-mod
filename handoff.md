# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-11-24 · Sessione: interattiva-20261124-ich246 · Milestone corrente: **M2 — Foundation**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo.
2. **ICH-247** (filtro Haiku via API, bypass e fail-open) o **ICH-248** (più bank con il rerank di
   Voyage, reranker degradato): tutte e due libere dopo ICH-246, insieme sbloccano ICH-249. L'utente
   avvia `/trinity:workflow:1_create-worktree master ICH-247 opus` (o `ICH-248`). Prima leggi
   `spec/recall/spec.md` (§7–§10) e la sezione «Recall» di `memory/project_architettura-mod.md`.
3. Per ICH-248: le soglie `recall_max_results_multibank` e `recall_min_rerank_score` vanno nel
   manifest come testo, con `floor` in `config.ts` (decisione del 2026-11-24 in
   `memory/project_decisioni-prese.md`); il `sessionId` di `recordRerankDegraded` è `cur.id`.
4. **Sulla VPS** (`PLAYBOOK.md` §1): **ICH-598** (benchmark del gate con e senza gli esiti dei
   comandi, poi decisione dell'utente sull'ADR 0031; blocca ICH-251) e **ICH-500** (failcheck in
   shadow, con le prove dal vivo aperte di ICH-244: `memory/project_prove-dal-vivo.md`).
5. Altri ticket liberi: ICH-599 (seconda chiave S3 in chiaro, serve un'ADR), ICH-572, ICH-265,
   ICH-266, ICH-499, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso). Bloccati: ICH-249 da ICH-247
   e ICH-248, ICH-251 da ICH-598, ICH-252 da ICH-251, ICH-253 da ICH-252, ICH-256 da ICH-255,
   ICH-255 da ICH-254, ICH-262 da ICH-260. Il ticket per il costo quadratico di
   `hasOutcomeSecret` aspetta la decisione di ICH-598.
6. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **PC Windows:** cancellare `~/.claude/settings.json.bak`; prima del prossimo `git pull` copiare
  `CLAUDE_FABLE.md` fuori dal repo e rimetterlo dopo (il pull lo cancella, `ca5ff15`).
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere
  (proposta nelle Note di `spec/ui/spec.md`).
- **Store della mod caricata con `--plugin-dir`:** due chiavi `fc:seen:` della prova di ICH-244 in
  `~/.claude/plugins/store/hindsight-mod_inline-7679f01ccbe2.json` (innocue). L'utente può riportare
  il file a `{}`.
