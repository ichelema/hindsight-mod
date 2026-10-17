# Ripresa del lavoro — Memory Mod `trinity-memory`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-17 · Sessione: loop-20261017-0624 · Milestone corrente: **M0 — Evidence**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`: decisioni §1, fasi §6, ciclo per issue §10, prompt del primo incarico in fondo.
- **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Fatto:**
  - struttura Linear M0–M6; ICH-187 (tipi API 1.0.0) e ICH-188 (base di conoscenza) Done; ICH-171 Canceled;
  - tag `legacy-baseline` su Trinity `2e58aaf`, pushato (solo il tag);
  - skill di Matt Pocock riportate in Trinity (`5fd4174`), non ancora provate;
  - repo, documenti sulle mod e dataset grezzi (con chiavi finte) sulla VPS.
- **ICH-184 in corso** (In Progress), nessuna PR:
  - worktree `.claude/worktrees/improvments+ICH-184-opus`, branch `improvments/ICH-184-opus`, pushato;
  - file `doc/inventario-legacy.md`: la tabella «Stato del lavoro» in testa dice cosa è fatto e cosa manca;
  - fatte le parti 1, 2a, 3a, 4a, 5a e quasi tutta A.6 della 4b.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/`. Il 2026-10-17 alle 06:24 era vuoto.
- **Loop autonomo:** implementato secondo `LOOP.md` (ogni ora dalle 07 alle 14, ora italiana). Avvisi sul telefono con ntfy.

## Prossimo passo

1. **ICH-184: riprendi nel worktree esistente**, senza crearne un altro, in quest'ordine:
   - 4b: resto di A.6 (classificatore F:25-75 e 189-239, rerank del server MISE:165-186, trailer dell'iniezione); poi A.1–A.5, A.7–A.9, A.11, A.12 e i comportamenti elencati nella issue;
   - 2b e 3b: chiamanti veri, destino e proposta per funzioni e chiavi;
   - 5b: copertura con `coverage` sulla copia del tag, con `HOME` e `XDG_CACHE_HOME` temporanei: i test non devono scrivere nella cache di Trinity usata dalle sessioni vive;
   - 6: rapporto con le decisioni per l'utente; poi PR con `Fixes ICH-184` e review con `trinity:reviewer`.
   - Strumenti sulla VPS: copia del tag in `~/.claude/tmp/ich184/tag`; `~/.claude/tmp/ich184/bin/funzioni.py` e `config.py` rigenerano le parti 2a e 3a; registro `~/.claude/tmp/issue-cycle/20261017-0625-ICH-184.md`.
2. **ICH-189**, configurazione delle skill di Matt per Linear. In `docs/agents/issue-tracker.md` il CLI va scritto come `$TRINITY_PLUGIN_DIR/skills/linear/scripts/linear.py`, valido su tutte e due le macchine. Va fatta prima di ICH-193.
3. **Dopo, senza dipendenze tra loro:**
   - **ICH-185**, dataset etichettati in `fixtures/`. Sulla VPS i dataset grezzi hanno chiavi finte (`FAKE`) al posto di quelle vere (`LOOP.md` §7); restano da togliere i dati personali. Il repo `ichelema/hindsight-mod` è privato.
   - **ICH-191**, spike sulle sei incognite delle mod: le domande 2 e 3 richiedono un terminale vero e restano all'utente.

## In attesa dell'utente

- **ICH-186:** scegliere 1–2 progetti pilota per la baseline.
- **ICH-184:** il loop ha scelto `doc/inventario-legacy.md` come percorso dell'inventario; se non va bene, dillo in un commento su Linear.
- **Review nel loop:** il revisore di Trinity non può cancellare la sua cartella `.review-tmp/` (Blast Radius e divieti), quindi il worktree di review resta e la review successiva si ferma (`LOOP.md` §8). Scelta dell'utente tra R1 (il loop cancella solo quella cartella), R2 (workflow di Trinity con i file di prova fuori dal worktree) e R3 (nessun cambiamento). Fino alla scelta: se una review lascia il worktree `review+…`, il loop si ferma con «fermo».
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

## Ultima sessione (2026-10-17, loop-20261017-0624)

- Tag `legacy-baseline` (oggetto `26a9965`, commit `2e58aaf`) creato e pushato su Trinity; ICH-184 portata a In Progress.
- 8 commit su `improvments/ICH-184-opus` (`880f845` … `6bef82f`): parti 1, 2a, 3a, 4a, 5a e A.6 dell'inventario.
- Correzione all'allegato A: REC carica W come modulo con `importlib` (REC:124-131), non come subprocess.
- Commento su ICH-184 con decisioni prese in autonomia e questioni aperte (recorder, parser dei flag, benchmark).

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
