# Ripresa del lavoro — Memory Mod `trinity-memory`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-21 · Sessione: vps-interattiva-20261021 · Milestone corrente: **M0 — Evidence** (resta ICH-186); M1 già avviata (ICH-190, ICH-191)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Fatto:** PR #3–#6 unite il 2026-10-21. ICH-184, ICH-185, ICH-189, ICH-174, ICH-187 e ICH-188 Done; ICH-171 Canceled; ICH-191 In Progress (`Part of`). Tag `legacy-baseline` su Trinity `2e58aaf`. Nessun worktree aperto, solo il branch `master`.
- **Inventario del legacy:** `doc/inventario-legacy.md`, con i 13 punti del rapporto già decisi (sezione «Decisioni dell'utente»). Il modello del gate (Haiku via `$.model.complete` o `fetch` su Luna) e l'outbox restano alle ADR.
- **Loop autonomo IN PAUSA:** sulla VPS c'è `loop/STOP` (fuori da git): il timer resta acceso, ma ogni iterazione esce senza avviare Claude. Interruttore: `loop-pausa` / `loop-start` (`LOOP.md` §6). Oggi non avrebbe lavoro: ICH-186 e ICH-190 aspettano l'utente, ICH-192 è bloccata da ICH-190 e ICH-191.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo i due file di `benchmark/` cambiati da Trinity `75c67ef` (percorso `E:` → `D:`, una riga per file, nessun cambio di logica). Al tag recall e retain automatici sono spenti (`hindsight.config.json`:10-11).

## Prossimo passo: sessione interattiva sulla VPS, con l'utente

Si lavora in `/Dati/AI/Claude/hindsight-mod`, sulla VPS: Hindsight è locale, le chiavi stanno nella shell di login, niente SSH.

1. **Avvio:** `git pull`. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Non toglierlo finché l'utente lavora.
2. **ICH-190 (Gate A):** l'utente approva la matrice PRESERVE/REDESIGN/REPLACE/REMOVE/EVOLVE di `doc/inventario-legacy.md`: 158 funzioni (72 PRESERVE, 77 REDESIGN, 8 REPLACE, 1 REMOVE), 60 chiavi, 19 variabili. Proponi di approvare per gruppi e di elencare le incertezze (`PRESERVE (?)`, «da decidere»).
3. **ICH-186:** l'utente sceglie 1–2 progetti pilota e i flag (`recall_enabled` e `retain_enabled` solo lì, `HINDSIGHT_RECORD=1`). La raccolta dura circa una settimana, dal PC via tunnel; alla fine si ripristinano le config.
4. **ICH-191 (resta aperta):** domanda 3 (fascia `AbovePrompt`: serve codice che la disegni nello spike, poi prova in terminale vero con blast-radius e replay) e domanda 4 (latenza del recall via tunnel, misurata dal PC).
5. **Poi:** ICH-192 (ADR) dopo ICH-190 e ICH-191; ICH-193 (spec per area) dopo ICH-192.
6. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma; riferisci i suoi avvisi e scrivi qui che il loop è attivo.

## In attesa dell'utente, fuori dalle PR

- **Chiavi:** TypeSafe e OpenRouter ruotate il 2026-10-17 e provate. Restano da fare:
  - revocare le chiavi vecchie sui siti dei fornitori;
  - poi cancellare i backup: sulla VPS `~/.claude/settings.json.bak`, `~/.config/zsh/api-keys.zsh.bak` (ha anche le altre chiavi, ancora valide) e `~/.config/litellm/providers.env.bak`; sul PC `~/.claude/settings.json.bak`.
- **GitHub:** cancellare i branch remoti delle PR #1–#6; attivare «Automatically delete head branches».
- **Trinity:** correggere `commands/dream.md`:181 (`voyage/rerank-2.5` → `voyage/rerank-3`).
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures. I vecchi commit della #5 (`72270ea`, `79b0cea`, `8408747`) restano raggiungibili per SHA su GitHub (repo privato).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Ciclo di ogni issue:** branch a mano `miboscol/ich-NNN-…`, con il loop `improvments/ICH-NNN-<modello>`; PR con `Fixes ICH-NNN` (con `Part of` se la issue resta aperta); merge solo dell'utente; dopo il merge `git pull`, `git branch -d` e rimozione del worktree (`5_remove-worktree.md`). Le PR toccano gli stessi file di memoria: prima del merge unisci `master` nel branch e risolvi i conflitti.
- **Loop:** dalle 07 alle 14 (ora italiana) anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. I commenti del loop su Linear e GitHub cominciano con `[loop …]`. Log: `~/.local/state/hindsight-mod-loop/esiti.log` e `journalctl --user -u hindsight-mod-loop`.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID; le operazioni irreversibili chiedono `--force`. Vale `docs/agents/issue-tracker.md`: italiano, stato Todo, priorità media, label `ready-for-agent`.
- **zsh:** una variabile con spazi (`L="python …linear.py"`) non si divide in parole: per il CLI Linear usa una funzione o il comando intero.
- **Prototipi e spike:** `spike/ich-191/` si carica da `~/.claude/tmp/ich191-run` con `claude --plugin-dir /Dati/AI/Claude/hindsight-mod/spike/ich-191`. Store: `~/.claude/plugins/store/ich191-spike_inline-661f397b99e8.json` (il nome non dipende dal percorso; gate spento). Con `editorMode: vim` si interrompe con Esc due volte.
- **Cancellazioni e push forzati:** Blast Radius mette in coda l'intero comando se contiene `rm -r`, `rm -f` o `--force` (anche composto): l'utente risponde a mano. Non aggirarlo e non metterli in un comando con altre azioni. Divide il comando su `|` anche dentro le virgolette.
- **Worktree:** mai `git worktree prune`. Sul PC `E:` non esiste più (solo `D:`): worktree con `git worktree add` e path assoluti.
- **File da non committare:** `*.bak`, `fixtures/redact.local.json`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`; sul PC `CLAUDE_OPUS.md` e `CLAUDE_SONNET.md`, che non sono nostri.
- **Dal PC alla VPS:** `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`; se l'agente non risponde va riavviato (procedura in Hindsight).
- **Lingue:** commit, documenti, issue e spec Linear in italiano (la lingua la decide il progetto Linear: senza `lang:en` vale l'italiano); prompt dei modelli in inglese.

## Ultima sessione (2026-10-21, vps-interattiva-20261021)

- PR #3–#6 unite (`a3cc5a2`, `c9ec790`, `b2004c8`, `cec722b`); decisioni dell'utente sui 13 punti dell'inventario; ICH-174 chiusa.
- Trinity `75c67ef` ammesso nel congelamento (`0e21df4`); Linear in italiano e `E:` → `D:` nei documenti (`cf5207b`).
- #5 senza valori aziendali in chiaro: `redact.py` legge `redact.local.json`, branch riscritto con force push. #6: prove nella REPL su gate, Esc e `/exit` (`6868e46`).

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
