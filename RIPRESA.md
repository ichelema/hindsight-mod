# Ripresa del lavoro — Memory Mod `trinity-memory`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-17 · Sessione: loop-20261017-1400 · Milestone corrente: **M0 — Evidence** (ICH-191 è di M1)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`: decisioni §1, fasi §6, ciclo per issue §10, prompt del primo incarico in fondo.
- **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Fatto:** struttura Linear M0–M6; ICH-187 e ICH-188 Done; ICH-171 Canceled; tag `legacy-baseline` su Trinity `2e58aaf`, pushato (solo il tag).
- **PR in attesa del merge dell'utente**, ognuna con review fatta e finding fixati:
  - ICH-184, inventario: PR #3, worktree `.claude/worktrees/improvments+ICH-184-opus`;
  - ICH-189, skill di Matt per Linear: PR #4, worktree `improvments+ICH-189-opus`;
  - ICH-185, dataset redatti in `fixtures/`: PR #5, worktree `improvments+ICH-185-opus`;
  - ICH-191, spike del Gate B: PR #6 (https://github.com/ichelema/hindsight-mod/pull/6), worktree `improvments+ICH-191-opus`, con `Part of ICH-191`: il merge non chiude la issue.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/`. Il 2026-10-17 alle 09:01 l'output era vuoto (questa sessione non ha letto il legacy).
- **Legacy spento al tag:** `hindsight.config.json`:10-11 ha `recall_enabled` e `retain_enabled` a `false` (Trinity `76c064d`).
- **Loop autonomo:** attivo secondo `LOOP.md` (ogni ora dalle 07 alle 14, ora italiana), avvisi con ntfy.

## Prossimo passo

1. **PR #3, #4, #5 e #6:** aspettano il merge dell'utente; il loop non ci lavora. Dopo ogni merge: `git pull`, `git branch -d <branch>` e rimozione del worktree con il workflow di Trinity.
2. **ICH-191:** la parte headless è nella PR #6; restano all'utente le domande 2 (Esc, procedura in `doc/spike-ich191.md` §2), 3 e la latenza reale del recall via tunnel (domanda 4, dal PC).
3. **ICH-193** è bloccata da ICH-189: parte solo dopo il merge della PR #4. **ICH-192** (ADR) è bloccata da ICH-191.
4. Senza merge né risposte, il loop non ha altri passi: le issue di M0 rimaste aspettano l'utente. Le sessioni loop-20261017-1100, 1200, 1300 e 1400 si sono fermate per questo motivo. La prossima sessione del loop parte domani alle 07:00.

## In attesa dell'utente

- **ICH-186:** scegliere 1–2 progetti pilota per la baseline e con quali flag si misura (al tag recall e retain automatici sono spenti).
- **ICH-184:** leggere il rapporto in testa a `doc/inventario-legacy.md` (13 punti), rispondere su Linear e fare il merge della PR #3.
- **ICH-189:** merge della PR #4. Da confermare: `docs/agents/issue-tracker.md` è in inglese; stato e priorità dei ticket nuovi restano ai default del team. Nessuna pubblicazione reale è stata provata.
- **ICH-185**, prima del merge della PR #5 (domande anche nel commento su Linear):
  - leggere le finestre: i dati personali nel testo libero non hanno una regola automatica;
  - decidere se redigere anche il nome del datore di lavoro, la sua CA, il proxy e gli IP privati di lavoro;
  - confermare `fixtures/` nella radice e non in `trinity-memory/fixtures/` (`PLAYBOOK.md` §7).
- **ICH-191**, PR #6:
  - domanda 2 in un terminale vero, con la procedura di `doc/spike-ich191.md` §2;
  - domanda 3: lo spike non disegna ancora una fascia `AbovePrompt`;
  - domanda 4: latenza reale del recall via tunnel dal PC. Dal 2026-10-17 il loop può leggere l'API di Hindsight con `curl`: il divieto vale solo per le scritture (`LOOP.md` §5);
  - confermare la cartella `spike/` nella radice del repo.
- **ICH-174** (Backlog, nota senza spec su `inject-core-behavior.sh`): non è in «Prossimo passo», quindi il loop non la prende. L'inventario della PR #3 cita `inject-core-behavior` in 18 righe: dire se basta e la issue si può chiudere.
- **GitHub:** cancellare i branch remoti delle PR #1 e #2, già mergiati; attivare «Automatically delete head branches».
- **Chiavi:** TypeSafe e OpenRouter sono ruotate il 2026-10-17 sul PC e sulla VPS e funzionano; resta da revocare le chiavi vecchie sui siti dei due fornitori e poi cancellare i backup `.bak` che le contengono.

## Attenzione

- **Ciclo di ogni issue:** branch a mano `miboscol/ich-NNN-…` (proposto da Linear), con il loop `improvments/ICH-NNN-<modello>`; PR con `Fixes ICH-NNN` (con `Part of` se la issue resta aperta); merge solo dell'utente; dopo il merge `git pull` e `git branch -d`.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID. Dopo il merge della PR #4 vale `docs/agents/issue-tracker.md`.
- **Loop:** dalle 07 alle 15 anche il loop riscrive questo file. Dal PC prima `git pull`; per lavori lunghi su `master` in quelle ore, pausa con `loop/STOP` (`LOOP.md` §6). I commenti del loop su Linear e GitHub cominciano con `[loop …]`.
- **zsh:** una variabile con spazi (`L="python …linear.py"`) non si divide in parole: per il CLI Linear usa una funzione o il comando intero.
- **Prototipi e spike:** fuori da `~/.claude/mods`, perché lì tutto si carica in ogni sessione. Si caricano con `claude --plugin-dir <cartella>`. Lo store dello spike è `~/.claude/plugins/store/ich191-spike_inline-661f397b99e8.json` (circa 0,7 MB, gate spento: `gate-armed` a `false`).
- **Cancellazioni:** Blast Radius rifiuta `rm -r` e `rm -f` e li mette in coda per l'utente; lascia passare solo `~/.claude/tmp/…` e, dal 2026-10-17, `.review-tmp/` dentro `.claude/worktrees/review+…/` con il percorso assoluto. Non aggirarlo.
- **Worktree:** mai `git worktree prune`. Sul PC `E:` è un subst di `D:`, quindi i worktree si creano con `git worktree add` e path assoluti.
- **File da non committare:** `*.bak`, i documenti sulle mod, `.claude/worktrees/` e `loop/STOP` sono in `.gitignore`; sul PC restano non tracciati `CLAUDE_OPUS.md` e `CLAUDE_SONNET.md`, che non sono nostri.
- **Hindsight** su `127.0.0.1:8888`: sul PC serve il tunnel attivo, sulla VPS è locale. Dal PC alla VPS: `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`.
- **Lingue:** commit e documenti in italiano; issue, spec Linear e prompt dei modelli in inglese.

## Ultima sessione (2026-10-17, loop-20261017-1400)

- Esito `fermo`, come alle 11:00, alle 12:00 e alle 13:00: nessun passo senza l'utente. Nessun commit oltre a questo file, nessuna PR nuova.
- PR #3–#6 ancora aperte e non mergiate; l'ultimo aggiornamento sulle PR è delle 10:19 (PR #6).
- Linear: dopo le 10:00 l'unica issue aggiornata è ICH-191, con il commento del loop delle 10:19; nessun commento dell'utente.
- Il legacy non è stato letto. Il registro più recente resta `~/.claude/tmp/issue-cycle/20261017-1003-ICH-191.md`.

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
