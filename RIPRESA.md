# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-22 · Sessione: vps-interattiva-20261021-baseline · Milestone corrente: **M0 — Evidence** (ICH-186 in PR #8: al merge M0 è chiusa); M1 avviata (ICH-190 Done, ICH-191 In Progress)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-186 fatta, PR #8 aperta** (https://github.com/ichelema/hindsight-mod/pull/8): report `doc/baseline-legacy.md`, script in `doc/baseline-legacy/`, tutte le 96 registrazioni redatte in `fixtures/hs-golden/` (le 60 dei prompt reali per scelta dell'utente del 2026-10-22), gli originali in `~/.cache/trinity/hs-golden/`. Gate luna + Jev su `jev2`: precisione 76,7%, copertura 49,3%; hook del recall sulla VPS p50 2820 ms, p95 4218 ms. Numeri e insidie: `memory/reference_baseline-legacy.md`.
- **Decisioni del 2026-10-21** (`PLAYBOOK.md` §1, us-01 D4): consenso sempre con i bottoni Sì / No nel pannello laterale (fascia sotto le 144 colonne) e casi in un config; domanda aperta senza TTL, scartata a fine sessione (INTENTIONAL CHANGE per l'ADR); la mod non legge il `hindsight.config.json` di Trinity (`/config` più un override per progetto, niente `HS_CFG_*`); strumenti e shim MCP nella mod dopo il retain, fuori solo server, backup, restore e tunnel.
- **Solo VPS** (2026-10-21): l'utente lavora solo sulla VPS e usa il PC solo in emergenza. Spike e misure si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Git:** `master` più il branch `miboscol/ich-186-registra-la-baseline-del-legacy-dai-dati-esistenti-sulla-vps` con il worktree `.claude/worktrees/miboscol+ich-186-registra-la-baseline-del-legacy-dai-dati-esistenti-sulla-vps`. Dopo il merge GitHub cancella da solo il branch remoto; branch locale e worktree vanno tolti a mano.
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Non ha lavoro: ICH-191 aspetta l'utente al terminale, ICH-192 aspetta ICH-191.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo i due file di `benchmark/` cambiati da Trinity `75c67ef` (che cambia anche due descrizioni di `mise.toml`, `E:` → `D:`). Al tag recall e retain automatici sono spenti (`hindsight.config.json`:10-11).

## Prossimo passo: sessione interattiva con l'utente

1. **Avvio:** `git pull`. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Non toglierlo finché l'utente lavora.
2. **PR #8 (ICH-186):** pronta per il merge, che fa l'utente; `master` ha in più solo `RIPRESA.md`, senza conflitti (`git merge-tree`, 2026-10-22). Dopo: `git pull`, `git worktree remove` del worktree di ICH-186, `git branch -d` del branch.
3. **ICH-191 (resta aperta):** domanda 3 (fascia `AbovePrompt` con blast-radius e replay: serve codice che la disegni nello spike, poi la prova in un terminale vero) e domanda 4 (recall in `prompt.submit` sulla VPS, con il server locale): il riferimento del legacy sta in `doc/baseline-legacy.md` §3. Proponi all'utente le prove nate dal Gate A («Incertezze rimaste» nell'inventario): fermare `/exit`, attesa del clic in `prompt.submit`, pannello su richiesta sotto le 144 colonne, prefisso dei comandi della mod, `cwd` di `session.start`, permessi del file di `$.store`.
4. **Poi ICH-192 (ADR), dopo ICH-191:** consenso (domanda aperta, niente TTL, config dei casi), modello del gate e di Jev (input: luna da solo circa 44%, Jev toglie 23–24 finestre da salvare, controprova di Haiku su `jev2`), outbox, lock e stato in `$.store`, redazione dei segreti, precedenza tra `/config` e il file di progetto. Dopo le ADR, ICH-193 (spec per area).
5. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma; riferisci i suoi avvisi e scrivi qui che il loop è attivo.

## In attesa dell'utente, fuori dalle PR

- **LiteLLM spento:** il servizio utente `litellm` è fermo dal 2026-10-21 alle 19:47 UTC (arresto regolare, unit `disabled`). Senza, `gpt-bridge:reviewer` non lavora: la review di ICH-186 l'ha fatta `trinity:reviewer`. Riaccenderlo è una scelta dell'utente.
- **Chiavi:** le chiavi vecchie di TypeSafe e OpenRouter sono revocate e i backup sulla VPS non ci sono più. Resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS (anche nel worktree di ICH-186), fuori da git: copialo sul PC se serve rigenerare i fixtures. I vecchi commit della #5 (`72270ea`, `79b0cea`, `8408747`) restano raggiungibili per SHA su GitHub (repo privato).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Ciclo di ogni issue:** branch a mano `miboscol/ich-NNN-…` (il `branchName` di Linear), con il loop `improvments/ICH-NNN-<modello>`; worktree in `.claude/worktrees/<prefisso>+<nome>`; PR con `Fixes ICH-NNN` (con `Part of` se la issue resta aperta); merge solo dell'utente; dopo il merge `git pull`, `git worktree remove`, `git branch -d` (`5_remove-worktree.md`). Le PR toccano gli stessi file di memoria: prima del merge unisci `master` nel branch.
- **Subagenti `gpt-bridge:*`:** servono LiteLLM attivo e `CLAUDE_CODE_AUTO_MODE_SERVER=0` (dotfiles `c9a486f`, attiva dal riavvio di Claude Code); senza la variabile, salva gli input in file e falli lavorare con Read, Grep e Glob (`memory/feedback_insidie-ambiente.md`).
- **Istruzioni `mcp__hindsight__*` in Trinity** (`core-behavior.md`, `skills/hindsight/SKILL.md`, `README.md`, `commands/promote.md`): non cambiarle prima del passaggio dei tool, perché `mcp__hindsight-mod__*` non esiste ancora.
- **Loop:** dalle 07 alle 14 (ora italiana) anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. I commenti del loop su Linear e GitHub cominciano con `[loop …]`. Log: `~/.local/state/hindsight-mod-loop/esiti.log` e `journalctl --user -u hindsight-mod-loop`.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID; le operazioni irreversibili chiedono `--force`. Vale `docs/agents/issue-tracker.md`: italiano, stato Todo, priorità media, label `ready-for-agent`.
- **zsh:** una variabile con spazi (`F="a b"`) non si divide in parole: con più file o per il CLI Linear scrivi il comando intero.
- **Prototipi e spike:** `spike/ich-191/` si carica da `~/.claude/tmp/ich191-run` con `claude --plugin-dir /Dati/AI/Claude/hindsight-mod/spike/ich-191`. Store: `~/.claude/plugins/store/ich191-spike_inline-661f397b99e8.json` (il nome non dipende dal percorso; gate spento). Con `editorMode: vim` si interrompe con Esc due volte.
- **Cancellazioni e push forzati:** Blast Radius mette in coda l'intero comando se contiene `rm -r`, `rm -f` o `--force` (anche composto): l'utente risponde a mano. Non aggirarlo e non metterli in un comando con altre azioni. Divide il comando su `|` anche dentro le virgolette.
- **Worktree:** mai `git worktree prune`. Sul PC `E:` non esiste più (solo `D:`): worktree con `git worktree add` e path assoluti.
- **File da non committare:** `*.bak`, `fixtures/redact.local.json`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`; sul PC `CLAUDE_OPUS.md` e `CLAUDE_SONNET.md`, che non sono nostri.
- **Dal PC alla VPS:** `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`; se l'agente non risponde va riavviato (procedura in Hindsight).
- **Lingue:** commit, documenti, issue e spec Linear in italiano (la lingua la decide il progetto Linear: senza `lang:en` vale l'italiano); prompt dei modelli in inglese.

## Ultima sessione (2026-10-21 e 22, vps-interattiva-20261021-baseline)

- ICH-186 sulla VPS: log di debug (righe del PC fino al 2026-09-28, 813 eventi di test e sonde esclusi), gate su `jev2` in tre giri da una copia del tag, rilancio dell'hook del recall con `HINDSIGHT_RECORD=1` (114 esecuzioni, nessuna scrittura sui bank). Commit `6a9ee0e`, PR #8.
- Review avversaria con `trinity:reviewer` perché LiteLLM era spento: 7 rilievi minori corretti in `d22c213`. Il principale: i record gold con due bank contenevano i pending dei prompt reali e sono stati rilanciati in una cache propria.
- 2026-10-22: l'utente ha voluto in git anche le 60 registrazioni dei prompt reali, redatte (`e0a0b48`, body della PR #8 rifatto con il template di `trinity:pr`, commento su ICH-186). La decisione sta in `PLAYBOOK.md` §1, riga «Baseline».
- Hindsight: retain delle insidie del legacy (log della VPS, test nel log vero, `--evaluate` che ignora `--artifacts`, recorder).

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
