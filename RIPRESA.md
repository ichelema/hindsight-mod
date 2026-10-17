# Ripresa del lavoro — Memory Mod `trinity-memory`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-17 · Sessione: trinity-92 · Milestone corrente: **M0 — Evidence**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`: decisioni §1, fasi §6, ciclo per issue §10, prompt del primo incarico in fondo.
- **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Fatto:**
  - struttura Linear M0–M6; ICH-187 (tipi API 1.0.0) e ICH-188 (base di conoscenza) Done; ICH-171 Canceled;
  - skill di Matt Pocock riportate in Trinity (`5fd4174`), non ancora provate;
  - repo, documenti sulle mod e dataset grezzi (con chiavi finte) sulla VPS.
- **Loop autonomo:** implementato secondo `LOOP.md` (ogni ora dalle 07 alle 14, ora italiana). Avvisi sul telefono con ntfy.
- **Legacy:** `hooks/hindsight/` di Trinity è cambiato dopo `df0b7f6` con 3 commit di velocità (`4e2b067`, `8fbd96f`, `90e8d84`). Il tag `legacy-baseline` va sull'ultimo commit di `master` di Trinity all'avvio di ICH-184; dopo il tag il codice Python non cambia, salvo bug che bloccano la baseline.

## Prossimo passo

1. **ICH-184 — inventario.**
   - Per prima cosa crea il tag `legacy-baseline` sul `master` attuale di Trinity e fai push del solo tag.
   - Poi usa come prompt il «Primo incarico» in fondo a `PLAYBOOK.md`.
2. **ICH-189**, configurazione delle skill di Matt per Linear. In `docs/agents/issue-tracker.md` il CLI va scritto come `$TRINITY_PLUGIN_DIR/skills/linear/scripts/linear.py`, valido su tutte e due le macchine. Va fatta prima di ICH-193.
3. **Dopo, senza dipendenze tra loro:**
   - **ICH-185**, dataset etichettati in `fixtures/`. Sulla VPS i dataset grezzi hanno chiavi finte (`FAKE`) al posto di quelle vere (`LOOP.md` §7); restano da togliere i dati personali. Il repo `ichelema/hindsight-mod` è privato.
   - **ICH-191**, spike sulle sei incognite delle mod: le domande 2 e 3 richiedono un terminale vero e restano all'utente.

## In attesa dell'utente

- **ICH-186:** scegliere 1–2 progetti pilota per la baseline.
- **GitHub:**
  - cancellare i branch remoti delle PR #1 e #2, già mergiati;
  - attivare «Automatically delete head branches».
- **Chiavi:** cambiare la chiave TypeSafe (stampata per errore nella sessione trinity-92) e la chiave OpenRouter (era nei dataset grezzi).

## Attenzione

- **Ciclo di ogni issue:**
  - branch: a mano quello proposto da Linear (`miboscol/ich-NNN-…`), con i workflow di Trinity e con il loop `improvments/ICH-NNN-<modello>`; Linear aggancia la PR in tutti e due i casi;
  - PR con `Fixes ICH-NNN`;
  - merge solo dell'utente;
  - dopo il merge `git pull` e `git branch -d`.
- **Loop:** dalle 07 alle 15 anche il loop riscrive questo file. Dal PC prima `git pull`; per lavori lunghi su `master` in quelle ore, pausa con `loop/STOP` (`LOOP.md` §6). I commenti del loop su Linear e GitHub cominciano con `[loop …]`.
- **Prototipi e spike:** fuori da `~/.claude/mods`, perché lì tutto si carica in ogni sessione. Si caricano con `claude --plugin-dir <cartella>`.
- **Cancellazioni:** Blast Radius rifiuta `rm -r` e `rm -f` e li mette in coda per l'utente. Non aggirarlo.
- **Worktree:** mai `git worktree prune`. Sul PC `E:` è un subst di `D:`, quindi i worktree si creano con `git worktree add` e path assoluti.
- **File da non committare:** `*.bak`, i documenti sulle mod, `.claude/worktrees/` e `loop/STOP` sono in `.gitignore`; sul PC restano non tracciati `CLAUDE_OPUS.md` e `CLAUDE_SONNET.md`, che non sono nostri.
- **Hindsight** su `127.0.0.1:8888`: sul PC serve il tunnel attivo, sulla VPS è locale. Dal PC alla VPS: `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`.
- **Lingue:** commit e documenti in italiano; issue, spec Linear e prompt dei modelli in inglese.

## Ultima sessione (2026-10-17, trinity-92)

- Playbook v2 (`710a462`); PR #1 (ICH-188) e #2 (ICH-187) mergiate; istruzioni valide sul PC e sulla VPS (`be734dd`).
- Decisioni del loop prese con l'utente e scritte in `LOOP.md` §1; loop implementato in `loop/`.
- Dataset grezzi copiati sulla VPS con le chiavi sostituite; script `~/.local/bin/avviso` (ntfy) sulla VPS.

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
