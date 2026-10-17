# Ripresa del lavoro — Memory Mod `trinity-memory`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-17 · Sessione: loop-20261017-0800 · Milestone corrente: **M0 — Evidence**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`: decisioni §1, fasi §6, ciclo per issue §10, prompt del primo incarico in fondo.
- **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Fatto:** struttura Linear M0–M6; ICH-187 e ICH-188 Done; ICH-171 Canceled; tag `legacy-baseline` su Trinity `2e58aaf`, pushato (solo il tag).
- **ICH-184, inventario completo:** PR #3 (https://github.com/ichelema/hindsight-mod/pull/3), worktree `.claude/worktrees/improvments+ICH-184-opus`. File `doc/inventario-legacy.md`, rapporto con 13 punti in testa. Review fatta, 2 finding LOW fixati.
- **ICH-189, skill di Matt per Linear:** PR #4 (https://github.com/ichelema/hindsight-mod/pull/4), worktree `.claude/worktrees/improvments+ICH-189-opus`.
  - `docs/agents/issue-tracker.md` (in inglese) più il blocco «Agent skills» in `CLAUDE.md`;
  - dry run di `/trinity:to-tickets` senza mutation: tutti i controlli PASS;
  - review: 1 MEDIUM e 2 LOW, tutti fixati in `4441775`. Le mutation ricevono l'`id` UUID della issue.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/`. Questa sessione non ha letto il legacy.
- **Legacy spento al tag:** `hindsight.config.json`:10-11 ha `recall_enabled` e `retain_enabled` a `false` (Trinity `76c064d`).
- **Loop autonomo:** attivo secondo `LOOP.md` (ogni ora dalle 07 alle 14, ora italiana), avvisi con ntfy.

## Prossimo passo

1. **ICH-184 e ICH-189:** le PR #3 e #4 aspettano il merge dell'utente; il loop non ci lavora. Dopo ogni merge: `git pull`, `git branch -d <branch>` e rimozione del worktree con il workflow di Trinity.
2. **Senza dipendenze tra loro, nell'ordine:**
   - **ICH-185**, dataset etichettati in `fixtures/`. Sulla VPS i dataset grezzi hanno chiavi finte (`FAKE`) al posto di quelle vere (`LOOP.md` §7); restano da togliere i dati personali. Il repo `ichelema/hindsight-mod` è privato.
   - **ICH-191**, spike sulle sei incognite delle mod: le domande 2 e 3 richiedono un terminale vero e restano all'utente.
3. **ICH-193** è bloccata da ICH-189: parte solo dopo il merge della PR #4.

## In attesa dell'utente

- **ICH-186:** scegliere 1–2 progetti pilota per la baseline e con quali flag si misura (al tag recall e retain automatici sono spenti).
- **ICH-184:** leggere il rapporto in testa a `doc/inventario-legacy.md` (13 punti), rispondere su Linear e fare il merge della PR #3.
- **ICH-189:** merge della PR #4. Da confermare: `docs/agents/issue-tracker.md` è in inglese perché lo leggono skill inglesi; stato e priorità dei ticket nuovi restano ai default del team. Nessuna pubblicazione reale è stata provata.
- **Review nel loop:** scelta tra R1, R2 e R3 (`LOOP.md` §8). Per le review di soli documenti basta chiedere al revisore di non creare file: nelle sessioni 0700 e 0800 ha rimosso da sé il suo worktree.
- **GitHub:** cancellare i branch remoti delle PR #1 e #2, già mergiati; attivare «Automatically delete head branches».
- **Chiavi:** cambiare la chiave TypeSafe (stampata per errore nella sessione trinity-92) e la chiave OpenRouter (era nei dataset grezzi).

## Attenzione

- **Ciclo di ogni issue:**
  - branch: a mano quello proposto da Linear (`miboscol/ich-NNN-…`), con i workflow di Trinity e con il loop `improvments/ICH-NNN-<modello>`; Linear aggancia la PR in tutti e due i casi;
  - PR con `Fixes ICH-NNN`; merge solo dell'utente; dopo il merge `git pull` e `git branch -d`.
- **Linear:** le skill di Matt seguono `docs/agents/issue-tracker.md` (dopo il merge della PR #4). Body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID.
- **Loop:** dalle 07 alle 15 anche il loop riscrive questo file. Dal PC prima `git pull`; per lavori lunghi su `master` in quelle ore, pausa con `loop/STOP` (`LOOP.md` §6). I commenti del loop su Linear e GitHub cominciano con `[loop …]`.
- **zsh:** una variabile con spazi (`L="python …linear.py"`) non si divide in parole: per il CLI Linear usa una funzione o il comando intero.
- **Prototipi e spike:** fuori da `~/.claude/mods`, perché lì tutto si carica in ogni sessione. Si caricano con `claude --plugin-dir <cartella>`.
- **Cancellazioni:** Blast Radius rifiuta `rm -r` e `rm -f` e li mette in coda per l'utente. Non aggirarlo.
- **Worktree:** mai `git worktree prune`. Sul PC `E:` è un subst di `D:`, quindi i worktree si creano con `git worktree add` e path assoluti.
- **File da non committare:** `*.bak`, i documenti sulle mod, `.claude/worktrees/` e `loop/STOP` sono in `.gitignore`; sul PC restano non tracciati `CLAUDE_OPUS.md` e `CLAUDE_SONNET.md`, che non sono nostri.
- **Hindsight** su `127.0.0.1:8888`: sul PC serve il tunnel attivo, sulla VPS è locale. Dal PC alla VPS: `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`.
- **Lingue:** commit e documenti in italiano; issue, spec Linear e prompt dei modelli in inglese.

## Ultima sessione (2026-10-17, loop-20261017-0800)

- ICH-189: commit `531b6ac`, `04ee364`, `4441775` su `improvments/ICH-189-opus`; PR #4 con `Fixes ICH-189`; issue in In Progress.
- Dry run di `/trinity:to-tickets` con un subagente Sonnet in sola lettura: ID, campi e verso di `blocks` controllati con `query` e `introspect`.
- Review `trinity:reviewer`, 1 round: APPROVABILE CON RISERVE; 3 finding fixati; worktree di review rimosso dal revisore.
- Commento su Linear (con `id` UUID e `@file.json`) e sulla PR #4. Registro `~/.claude/tmp/issue-cycle/20261017-0801-ICH-189.md`.

---

## Come riscrivere questo file a fine sessione

1. Aggiorna data, nome della sessione e milestone corrente.
2. «Dove siamo» e «Prossimo passo»: solo lo stato attuale e la prossima azione concreta (issue, comando o prompt). Niente storia.
3. «In attesa dell'utente»: togli ciò che è risolto e aggiungi le domande nuove.
4. «Attenzione»: solo le insidie ancora valide.
   - I fatti durevoli vanno in `memory/`, con la riga in `MEMORY.md`.
   - Le decisioni vanno in `PLAYBOOK.md` o in un'ADR.
5. «Ultima sessione»: 3–5 righe con gli hash dei commit e le PR. Sostituisce quella vecchia.
6. Al massimo circa 60 righe.
7. Commit diretto su `master` (`docs: ripresa dopo la sessione <nome>`) e push: questo file non passa da PR.
