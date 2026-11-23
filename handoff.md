# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-11-23 · Sessione: interattiva-20261123-ich244 · Milestone corrente: **M2 — Foundation**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo.
2. **ICH-245** (retain non arrivati, reranker degradato e passi 3 e 4 del failcheck): sbloccata da
   ICH-244. L'utente avvia `/trinity:workflow:1_create-worktree master ICH-245 opus`. Prima leggi
   «Failcheck» in `memory/project_architettura-mod.md` (passi, `clean`, `openBand`, fascia).
3. **ICH-555** (bug basso): decisa il 2026-11-23, controllo unico in `callHindsight` prima di
   `fetch` con esito «nome non valido»; estende l'ADR 0029 (commento sulla issue). Va fatta prima
   delle issue con nomi da comandi, modello o `GET /banks`.
4. Altri ticket liberi: ICH-572 (reload senza superfici, stessa area di ICH-587), ICH-265, ICH-266,
   ICH-499 («Interattivo»), ICH-504, ICH-526; bug ICH-545, ICH-546, ICH-547 (basso). Bloccati:
   ICH-262 da ICH-260, ICH-246 da ICH-526, ICH-252 da ICH-251, ICH-253 da ICH-252.
5. Prove dal vivo aperte di ICH-244 (riga in fondo alla fascia, tetto, `/clear`):
   `memory/project_prove-dal-vivo.md`. Conviene farle insieme alla prova di ICH-245.
6. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **PC Windows:** cancellare `~/.claude/settings.json.bak`; prima del prossimo `git pull` copiare
  `CLAUDE_FABLE.md` fuori dal repo e rimetterlo dopo (il pull lo cancella, `ca5ff15`).
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere
  (proposta nelle Note di `spec/ui/spec.md`).
- **Store della mod caricata con `--plugin-dir`:** due chiavi `fc:seen:` della prova di ICH-244 in
  `~/.claude/plugins/store/hindsight-mod_inline-7679f01ccbe2.json` (innocue; il classificatore ha
  rifiutato il ripristino). L'utente può riportare il file a `{}`.
