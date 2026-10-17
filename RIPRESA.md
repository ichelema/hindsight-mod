# Ripresa del lavoro — Memory Mod `trinity-memory`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-17 · Sessione: loop-20261017-0700 · Milestone corrente: **M0 — Evidence**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`: decisioni §1, fasi §6, ciclo per issue §10, prompt del primo incarico in fondo.
- **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Fatto:**
  - struttura Linear M0–M6; ICH-187 (tipi API 1.0.0) e ICH-188 (base di conoscenza) Done; ICH-171 Canceled;
  - tag `legacy-baseline` su Trinity `2e58aaf`, pushato (solo il tag);
  - skill di Matt Pocock riportate in Trinity (`5fd4174`), non ancora provate;
  - repo, documenti sulle mod e dataset grezzi (con chiavi finte) sulla VPS.
- **ICH-184: inventario completo**, PR #3 (https://github.com/ichelema/hindsight-mod/pull/3) con `Fixes ICH-184`:
  - worktree `.claude/worktrees/improvments+ICH-184-opus`, branch `improvments/ICH-184-opus`, pushato;
  - file `doc/inventario-legacy.md`: parti 1-6 fatte; il rapporto con 13 punti da decidere sta in testa;
  - review con `trinity:reviewer` fatta (1 round, APPROVABILE CON RISERVE), i due finding LOW fixati; worktree di review rimosso.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/`. Il 2026-10-17 alle 07:00 era vuoto.
- **Legacy spento al tag:** `hindsight.config.json`:10-11 ha `recall_enabled` e `retain_enabled` a `false` (Trinity `76c064d`, 2026-10-16).
- **Loop autonomo:** implementato secondo `LOOP.md` (ogni ora dalle 07 alle 14, ora italiana). Avvisi sul telefono con ntfy.

## Prossimo passo

1. **ICH-184:** PR #3 aspetta il merge dell'utente; il loop non ci lavora. Dopo il merge: `git pull`, `git branch -d improvments/ICH-184-opus` e rimozione del worktree con il workflow di Trinity.
   - Strumenti sulla VPS: copia del tag in `~/.claude/tmp/ich184/tag`; suite e `coverage` con `~/.claude/tmp/ich184/5b/run.sh` (da lanciare con `unshare -rn`); risultati grezzi dei subagenti in `~/.claude/tmp/ich184/4b/` e `2b/`; registro `~/.claude/tmp/issue-cycle/20261017-0625-ICH-184.md`.
2. **ICH-189**, configurazione delle skill di Matt per Linear. In `docs/agents/issue-tracker.md` il CLI va scritto come `$TRINITY_PLUGIN_DIR/skills/linear/scripts/linear.py`, valido su tutte e due le macchine. Va fatta prima di ICH-193.
3. **Dopo, senza dipendenze tra loro:**
   - **ICH-185**, dataset etichettati in `fixtures/`. Sulla VPS i dataset grezzi hanno chiavi finte (`FAKE`) al posto di quelle vere (`LOOP.md` §7); restano da togliere i dati personali. Il repo `ichelema/hindsight-mod` è privato.
   - **ICH-191**, spike sulle sei incognite delle mod: le domande 2 e 3 richiedono un terminale vero e restano all'utente.

## In attesa dell'utente

- **ICH-186:** scegliere 1–2 progetti pilota per la baseline. Al tag recall e retain automatici sono spenti (vedi «Dove siamo»): la baseline deve dire con quali flag si misura.
- **ICH-184:** leggere il rapporto in testa a `doc/inventario-legacy.md` (13 punti: recorder, chiamate LLM con schema, outbox, benchmark, allegato A da correggere, percorso dell'inventario…), rispondere su Linear e fare il merge della PR #3.
- **Review nel loop:** il revisore di Trinity non può cancellare la sua cartella `.review-tmp/` (Blast Radius e divieti), quindi il worktree di review resta e la review successiva si ferma (`LOOP.md` §8). Scelta dell'utente tra R1 (il loop cancella solo quella cartella), R2 (workflow di Trinity con i file di prova fuori dal worktree) e R3 (nessun cambiamento). Fino alla scelta: se una review lascia il worktree `review+…`, il loop si ferma con «fermo». Nella sessione loop-20261017-0700 il revisore ha lavorato senza creare file e ha rimosso il suo worktree: per le review di soli documenti basta chiederglielo.
- **GitHub:**
  - cancellare i branch remoti delle PR #1 e #2, già mergiati;
  - attivare «Automatically delete head branches».
- **Chiavi:** cambiare la chiave TypeSafe (stampata per errore nella sessione trinity-92) e la chiave OpenRouter (era nei dataset grezzi).

## Attenzione

- **Ciclo di ogni issue:**
  - branch: a mano quello proposto da Linear (`miboscol/ich-NNN-…`), con i workflow di Trinity e con il loop `improvments/ICH-NNN-<modello>`; Linear aggancia la PR in tutti e due i casi;
  - PR con `Fixes ICH-NNN`; merge solo dell'utente; dopo il merge `git pull` e `git branch -d`.
- **Loop:** dalle 07 alle 15 anche il loop riscrive questo file. Dal PC prima `git pull`; per lavori lunghi su `master` in quelle ore, pausa con `loop/STOP` (`LOOP.md` §6). I commenti del loop su Linear e GitHub cominciano con `[loop …]`.
- **zsh:** una variabile con spazi (`L="python …linear.py"`) non si divide in parole: per il CLI Linear usa una funzione o il comando intero.
- **Prototipi e spike:** fuori da `~/.claude/mods`, perché lì tutto si carica in ogni sessione. Si caricano con `claude --plugin-dir <cartella>`.
- **Cancellazioni:** Blast Radius rifiuta `rm -r` e `rm -f` e li mette in coda per l'utente. Non aggirarlo.
- **Worktree:** mai `git worktree prune`. Sul PC `E:` è un subst di `D:`, quindi i worktree si creano con `git worktree add` e path assoluti.
- **File da non committare:** `*.bak`, i documenti sulle mod, `.claude/worktrees/` e `loop/STOP` sono in `.gitignore`; sul PC restano non tracciati `CLAUDE_OPUS.md` e `CLAUDE_SONNET.md`, che non sono nostri.
- **Hindsight** su `127.0.0.1:8888`: sul PC serve il tunnel attivo, sulla VPS è locale. Dal PC alla VPS: `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`.
- **Lingue:** commit e documenti in italiano; issue, spec Linear e prompt dei modelli in inglese.

## Ultima sessione (2026-10-17, loop-20261017-0700)

- Parti 4b, 2b, 3b, 5b e 6 dell'inventario: commit `b7d3bb6`, `4ae979f`, `dd8ba96`, `efa0c8b`, `3827c90` su `improvments/ICH-184-opus`; PR #3.
- Lettura divisa tra 10 subagenti Sonnet in sola lettura, con controlli a campione.
- Suite del tag in un namespace di rete isolato (`unshare -rn`, `HOME` temporanea): 271 test, 1 fallito perché la copia non è un clone git.
- Review: APPROVABILE CON RISERVE, 2 finding LOW fixati in `60806b3`; memoria sulla suite isolata in `6205dd3`. Commento su Linear e sulla PR.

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
