# Ripresa del lavoro — Memory Mod `trinity-memory`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-16 · Sessione: trinity-92 · Milestone corrente: **M0 — Evidence**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`: decisioni §1, fasi §6, ciclo per issue §10, prompt del primo incarico in fondo.
- **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Fatto:**
  - struttura Linear M0–M6; ICH-187 (tipi API 1.0.0) e ICH-188 (base di conoscenza) Done; ICH-171 Canceled;
  - skill di Matt Pocock riportate in Trinity (`5fd4174`), non ancora provate;
  - repo clonato sulla VPS (`/Dati/AI/Claude/hindsight-mod`), con i documenti sulle mod copiati a mano;
  - istruzioni valide sul PC e sulla VPS (tabella in `CLAUDE.md`).
- **Loop autonomo:** piano in `LOOP.md`, **non ancora implementato**.
- **Legacy congelato:** `hooks/hindsight/` di Trinity non si tocca, salvo bug che bloccano la baseline. È invariato dal commit `df0b7f6`.

## Prossimo passo

1. **Implementare il loop** seguendo `LOOP.md` §9. Lo fa una sessione interattiva, non il loop.
2. **ICH-184 — inventario**, primo lavoro del loop; si può fare anche a mano, in una sessione nuova aperta in questa cartella.
   - Per prima cosa crea il tag `legacy-baseline` sul `master` di Trinity (oggi `5fd4174`), dopo aver controllato che `hooks/hindsight/` sia ancora invariato dal commit `df0b7f6`.
   - Poi usa come prompt il «Primo incarico» in fondo a `PLAYBOOK.md`.
3. **ICH-189**, configurazione delle skill di Matt per Linear. In `docs/agents/issue-tracker.md` il CLI va scritto come `$TRINITY_PLUGIN_DIR/skills/linear/scripts/linear.py`, valido su tutte e due le macchine. Va fatta prima di ICH-193; le skill compaiono solo in una sessione nuova.
4. **Dopo, senza dipendenze tra loro:**
   - **ICH-185**, dataset etichettati. Il repo `ichelema/hindsight-mod` è **privato** (verificato il 2026-10-16); i dataset grezzi stanno solo sul PC (`LOOP.md` §7).
   - **ICH-191**, spike sulle sei incognite delle mod: le domande 2 e 3 richiedono un terminale vero.

## In attesa dell'utente

- **Loop:** ok all'implementazione; la fascia 08–22 e il modello `opus` sono proposte (`LOOP.md` §1).
- **ICH-185:** copiare sulla VPS i dataset grezzi `jev`, `jev2` e `ich149`, così ICH-185 la può fare il loop?
- **ICH-186:** scegliere 1–2 progetti pilota per la baseline.
- **GitHub:**
  - cancellare i branch remoti delle PR #1 e #2, già mergiati;
  - attivare «Automatically delete head branches».
- **Chiave TypeSafe:** ruotarla, perché è stata stampata per errore nella sessione trinity-92.

## Attenzione

- **Ciclo di ogni issue:**
  - branch: a mano quello proposto da Linear (`miboscol/ich-NNN-…`), con i workflow di Trinity e con il loop `improvments/ICH-NNN-<modello>`; Linear aggancia la PR in tutti e due i casi;
  - PR con `Fixes ICH-NNN`;
  - merge solo dell'utente;
  - dopo il merge `git pull` e `git branch -d`.
- **Prototipi e spike:** fuori da `~/.claude/mods`, perché lì tutto si carica in ogni sessione. Si caricano con `claude --plugin-dir <cartella>`.
- **Cancellazioni:** Blast Radius trattiene `rm` e i permessi possono negarlo. Non aggirarlo: chiedi all'utente.
- **Worktree:** mai `git worktree prune`. Sul PC `E:` è un subst di `D:`, quindi i worktree si creano con `git worktree add` e path assoluti.
- **File da non committare:** `*.bak`, i documenti sulle mod, `.claude/worktrees/` e `loop/STOP` sono in `.gitignore`; sul PC restano non tracciati `CLAUDE_OPUS.md` e `CLAUDE_SONNET.md`, che non sono nostri.
- **Hindsight** su `127.0.0.1:8888`: sul PC serve il tunnel attivo, sulla VPS è locale. Dal PC alla VPS: `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`.
- **Lingue:** commit e documenti in italiano; issue, spec Linear e prompt dei modelli in inglese.

## Ultima sessione (2026-10-16, trinity-92)

- Playbook v2 (`710a462`); PR #1 (ICH-188) e #2 (ICH-187) mergiate; contratto di Hindsight 1.0.0 identico allo 0.10.3.
- Repo clonato sulla VPS; `doc/claude-mod/` e `doc/claude-code-mods-documentazione/` copiati e verificati file per file.
- Istruzioni valide sul PC e sulla VPS (`be734dd`); piano del loop in `LOOP.md` (`212c047`).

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
