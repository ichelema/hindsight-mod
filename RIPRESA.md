# Ripresa del lavoro — Memory Mod `trinity-memory`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-17 · Sessione: trinity-92 · Milestone corrente: **M0 — Evidence** (ICH-191 è di M1)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Fatto:** ICH-187 e ICH-188 Done; ICH-171 Canceled; tag `legacy-baseline` su Trinity `2e58aaf` (codice Python identico a `90e8d84`).
- **Loop autonomo IN PAUSA:** l'utente lavora al progetto in prima persona, e il 2026-10-17 alle 18:43 ha chiesto di fermare il loop. Sulla VPS c'è `loop/STOP` (fuori da git): il timer resta acceso, ma ogni iterazione esce subito senza avviare Claude. Interruttore: `loop-pausa` quando l'utente lavora, `loop-start` quando il loop deve lavorare da solo (`LOOP.md` §6). Il loop (`LOOP.md`) gira ogni ora dalle 07 alle 14, ora italiana, con avvisi ntfy. Il primo giorno ha aperto 4 PR e dalle 11 era fermo in attesa dei merge.
- **PR aperte**, ognuna con review di Fable e finding corretti. Il merge lo fa solo l'utente:
  - **#3** ICH-184, inventario del legacy (`doc/inventario-legacy.md`): è la base di tutto il resto;
  - **#4** ICH-189, skill di Matt per Linear: sblocca ICH-193;
  - **#5** ICH-185, dataset redatti in `fixtures/`;
  - **#6** ICH-191, spike headless del Gate B, con `Part of ICH-191`: il merge non chiude la issue; sblocca ICH-192.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo i due file di `benchmark/` cambiati da Trinity `75c67ef` (percorso `E:` → `D:`, una riga per file, nessun cambio di logica). Al tag recall e retain automatici sono spenti (`hindsight.config.json`:10-11).

## Prossimo passo: sessione interattiva sulla VPS, con l'utente

Si lavora in `/Dati/AI/Claude/hindsight-mod`, sulla VPS: Hindsight è locale, le chiavi stanno nella shell di login, niente SSH.

1. **Avvio:** `git pull`. Il loop è già in pausa: controlla che `/Dati/AI/Claude/hindsight-mod/loop/STOP` esista, e se manca lancia `loop-pausa`. Non toglierlo finché l'utente lavora.
2. **PR una alla volta, nell'ordine #3, #4, #5, #6.** Per ciascuna: mostra all'utente il riassunto e le domande aperte (sotto), raccogli le risposte e applica le correzioni sul branch della PR. Il merge lo fa l'utente. Dopo il merge: `git pull`, `git branch -d <branch>` e rimozione del worktree con `$TRINITY_PLUGIN_DIR/commands/workflow/5_remove-worktree.md`.
   - **#3 ICH-184:** il rapporto in testa a `doc/inventario-legacy.md` ha 13 punti da leggere. ICH-174: dire se le 18 righe su `inject-core-behavior` bastano e la issue si chiude.
   - **#4 ICH-189:** confermare `docs/agents/issue-tracker.md` in inglese e stato e priorità di default per i ticket nuovi. Nessuna pubblicazione reale è stata provata. Dopo il suo merge: il PC non ha più il subst `E:` (Trinity `75c67ef`), quindi correggi i riferimenti a `E:` in `CLAUDE.md`:16, `memory/feedback_insidie-ambiente.md`:44, `PLAYBOOK.md`:105 e 555 e nella riga «Worktree» di «Attenzione».
   - **#5 ICH-185:** leggere le finestre per i dati personali, che nel testo libero non hanno una regola automatica. Decidere se redigere anche datore di lavoro, CA aziendale, proxy e IP privati. Confermare `fixtures/` nella radice e non in `trinity-memory/fixtures/` (`PLAYBOOK.md` §7).
   - **#6 ICH-191:** confermare la cartella `spike/` nella radice. La domanda 2 (Esc, `doc/spike-ich191.md` §2) e la 3 (fascia `AbovePrompt`) richiedono un terminale vero: si possono fare in questa sessione. La domanda 4, la latenza del recall via tunnel, va misurata dal PC.
3. **ICH-186:** l'utente sceglie 1–2 progetti pilota per la baseline e i flag con cui misurare.
4. **Fine della sessione:** aggiorna «Prossimo passo» per il loop: ICH-193 dopo la #4, ICH-192 (ADR) dopo la #6, ICH-186 se i pilota sono scelti. Riscrivi questo file, fai commit e push. Solo dopo, e solo se l'utente lo conferma, togli la pausa con `loop-start`, riferisci all'utente i suoi avvisi, e scrivi qui che il loop è di nuovo attivo.

## In attesa dell'utente, fuori dalle PR

- **Chiavi:** TypeSafe e OpenRouter ruotate il 2026-10-17 e provate. Restano da fare:
  - revocare le chiavi vecchie sui siti dei fornitori;
  - poi cancellare i backup: sulla VPS `~/.claude/settings.json.bak`, `~/.config/zsh/api-keys.zsh.bak` (ha anche le altre chiavi, ancora valide) e `~/.config/litellm/providers.env.bak`; sul PC `~/.claude/settings.json.bak`.
- **GitHub:** cancellare i branch remoti delle PR #1 e #2; attivare «Automatically delete head branches».
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Ciclo di ogni issue:** branch a mano `miboscol/ich-NNN-…`, con il loop `improvments/ICH-NNN-<modello>`; PR con `Fixes ICH-NNN` (con `Part of` se la issue resta aperta); merge solo dell'utente; dopo il merge `git pull` e `git branch -d`.
- **Loop:** dalle 07 alle 15 anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. I commenti del loop su Linear e GitHub cominciano con `[loop …]`. Log: `~/.local/state/hindsight-mod-loop/esiti.log` e `journalctl --user -u hindsight-mod-loop`.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID; le operazioni irreversibili chiedono `--force`. Dopo il merge della PR #4 vale `docs/agents/issue-tracker.md`.
- **zsh:** una variabile con spazi (`L="python …linear.py"`) non si divide in parole: per il CLI Linear usa una funzione o il comando intero.
- **Prototipi e spike:** fuori da `~/.claude/mods`; si caricano con `claude --plugin-dir <cartella>`. Store dello spike: `~/.claude/plugins/store/ich191-spike_inline-661f397b99e8.json` (gate spento).
- **Cancellazioni:** Blast Radius rifiuta `rm -r` e `rm -f`, salvo `~/.claude/tmp/…` e `.review-tmp/` dentro `.claude/worktrees/review+…/`. Divide il comando su `|` anche dentro le virgolette: per cercare testo usa il tool Grep. Non aggirarlo.
- **Worktree:** mai `git worktree prune`. Sul PC `E:` è un subst di `D:`: worktree con `git worktree add` e path assoluti.
- **File da non committare:** `*.bak`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`; sul PC `CLAUDE_OPUS.md` e `CLAUDE_SONNET.md`, che non sono nostri.
- **Dal PC alla VPS:** `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`; se l'agente non risponde va riavviato (procedura in Hindsight).
- **Lingue:** commit e documenti in italiano; issue, spec Linear e prompt dei modelli in inglese.

## Ultima sessione (2026-10-17, trinity-92)

- Decisioni del loop prese con l'utente (`LOOP.md` §1); loop implementato e provato (`14b1ff3`, `7b6e43d`, `3673503`, `8f922a2`), acceso alle 06:43; 9 iterazioni, PR #3–#6.
- Dataset grezzi sulla VPS con chiavi finte; script `~/.local/bin/avviso` (ntfy) e interruttore `loop-pausa`/`loop-start` solo sulla VPS, fuori da git.
- Dotfiles: eccezione `.review-tmp/` in Blast Radius (`e25c82c`), chiavi ruotate in `api-keys.zsh` cifrato (`d35d99e`). Documenti allineati in `24eb212`.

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
