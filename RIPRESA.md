# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-22 · Sessione: vps-interattiva-20261022-ich191 · Milestone corrente: **M1 — Design & Feasibility** (M0 chiusa; ICH-190 Done, ICH-191 in PR #9, ICH-192 e ICH-193 in Backlog)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-191 fatta, PR #9 aperta** (https://github.com/ichelema/hindsight-mod/pull/9): le sei domande dello spike e le sei prove del Gate A hanno risposta in `doc/spike-ich191.md`, con le note per l'ADR in fondo. Fatti sulle API: `memory/reference_api-mod-verificate.md`. Cambiano il design: nella fascia la mod chiama sempre `next(e)` e la domanda non usa i tasti `1` e `2`, che usa anche blast-radius; il pannello aperto da solo compare da 144 colonne, da 110 dopo una richiesta della persona; il recall in `prompt.submit` sulla VPS dura p50 775 ms, p95 1462 ms.
- **Decisioni del 2026-10-21** (`PLAYBOOK.md` §1, us-01 D4): consenso sempre con i bottoni Sì / No nel pannello laterale (fascia sotto le 144 colonne) e casi in un config; domanda aperta senza TTL, scartata a fine sessione (INTENTIONAL CHANGE per l'ADR); la mod non legge il `hindsight.config.json` di Trinity (`/config` più un override per progetto, niente `HS_CFG_*`); strumenti e shim MCP nella mod dopo il retain, fuori solo server, backup, restore e tunnel.
- **Solo VPS** (2026-10-21): l'utente lavora solo sulla VPS e usa il PC solo in emergenza. Spike e misure si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Git:** `master` più il branch `miboscol/ich-191-spike-the-six-mod-unknowns` con il worktree `.claude/worktrees/miboscol+ich-191-spike-the-six-mod-unknowns`. Dopo il merge GitHub cancella da solo il branch remoto; branch locale e worktree vanno tolti a mano.
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Non ha lavoro: ICH-192 chiede le scelte dell'utente.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo i due file di `benchmark/` cambiati da Trinity `75c67ef` (che cambia anche due descrizioni di `mise.toml`, `E:` → `D:`). Al tag recall e retain automatici sono spenti (`hindsight.config.json`:10-11).

## Prossimo passo: sessione interattiva con l'utente

1. **Avvio:** `git pull`. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Non toglierlo finché l'utente lavora.
2. **PR #9 (ICH-191):** il merge lo fa l'utente. Prima, se la vuole, l'utente lancia `/trinity:workflow:3_independent-review`: il modello non può avviarla. Dopo il merge: `git pull`; `git -C <worktree> status --porcelain --ignored` (ci sono i tipi copiati in `spike/ich-191/.claude-plugin/types/` e la copia di `fixtures/redact.local.json`); poi `git worktree remove` e `git branch -d`.
3. **ICH-192 (ADR):** consenso (domanda aperta, niente TTL, config dei casi; fascia, tasti e soglie del pannello da `doc/spike-ich191.md` §3 e «Per l'ADR»), modello del gate e di Jev (input: luna da solo circa 44%, Jev toglie 23–24 finestre da salvare, controprova di Haiku su `jev2`), outbox, lock e stato in `$.store`, redazione dei segreti, precedenza tra `/config` e il file di progetto (cartella di avvio o radice git). Dopo le ADR, ICH-193 (spec per area).
4. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma; riferisci i suoi avvisi e scrivi qui che il loop è attivo.

## In attesa dell'utente, fuori dalle PR

- **Chiavi:** le chiavi vecchie di TypeSafe e OpenRouter sono revocate e i backup sulla VPS non ci sono più. Resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS (anche nel worktree di ICH-191), fuori da git: copialo sul PC se serve rigenerare i fixtures. I vecchi commit della #5 (`72270ea`, `79b0cea`, `8408747`) restano raggiungibili per SHA su GitHub (repo privato).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Ciclo di ogni issue:** branch a mano `miboscol/ich-NNN-…` (il `branchName` di Linear), con il loop `improvments/ICH-NNN-<modello>`; worktree in `.claude/worktrees/<prefisso>+<nome>`; PR con `Fixes ICH-NNN` (con `Part of` se la issue resta aperta); merge solo dell'utente; dopo il merge `git pull`, `git worktree remove`, `git branch -d` (`5_remove-worktree.md`). Le PR toccano gli stessi file di memoria: prima del merge unisci `master` nel branch.
- **Review:** `gpt-bridge:reviewer` la lancia il modello; `/trinity:workflow:3_independent-review` solo l'utente (la skill rifiuta l'avvio dal modello).
- **Subagenti `gpt-bridge:*`:** servono LiteLLM attivo e `CLAUDE_CODE_AUTO_MODE_SERVER=0` (dotfiles `c9a486f`, attiva dal riavvio di Claude Code). La unit `litellm` è `disabled`: dopo un riavvio della VPS va riaccesa con `systemctl --user start litellm` (`memory/feedback_insidie-ambiente.md`).
- **Istruzioni `mcp__hindsight__*` in Trinity** (`core-behavior.md`, `skills/hindsight/SKILL.md`, `README.md`, `commands/promote.md`): non cambiarle prima del passaggio dei tool, perché `mcp__hindsight-mod__*` non esiste ancora.
- **Loop:** dalle 07 alle 14 (ora italiana) anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. I commenti del loop su Linear e GitHub cominciano con `[loop …]`. Log: `~/.local/state/hindsight-mod-loop/esiti.log` e `journalctl --user -u hindsight-mod-loop`.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID; le operazioni irreversibili chiedono `--force`. Vale `docs/agents/issue-tracker.md`: italiano, stato Todo, priorità media, label `ready-for-agent`.
- **zsh:** una variabile con spazi (`F="a b"`) non si divide in parole: con più file o per il CLI Linear scrivi il comando intero.
- **Prototipi e spike:** `spike/ich-191/` si carica da `~/.claude/tmp/ich191-run` con `claude --plugin-dir <repo>/spike/ich-191` (fino al merge il codice nuovo sta nel worktree di ICH-191). Comandi `SPIKE-*` e `/spike-panel`: `doc/spike-ich191.md`. Store: `~/.claude/plugins/store/ich191-spike_inline-661f397b99e8.json` (il nome non dipende dal percorso; gate e blocco di `/exit` spenti). Per `tsc` servono i tipi copiati in `spike/ich-191/.claude-plugin/types/`. Con `editorMode: vim` si interrompe con Esc due volte.
- **Cancellazioni e push forzati:** Blast Radius mette in coda l'intero comando se contiene `rm -r`, `rm -f` o `--force` (anche composto): l'utente risponde a mano. Non aggirarlo e non metterli in un comando con altre azioni. Divide il comando su `|` anche dentro le virgolette.
- **Worktree:** mai `git worktree prune`. `git worktree remove` cancella anche i file ignorati del worktree (`*.bak`, copie di `redact.local.json`): guardali prima. Sul PC `E:` non esiste più (solo `D:`): worktree con `git worktree add` e path assoluti.
- **File da non committare:** `*.bak`, `fixtures/redact.local.json`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`; sul PC `CLAUDE_OPUS.md` e `CLAUDE_SONNET.md`, che non sono nostri.
- **Dal PC alla VPS:** `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`; se l'agente non risponde va riavviato (procedura in Hindsight).
- **Lingue:** commit, documenti, issue e spec Linear in italiano (la lingua la decide il progetto Linear: senza `lang:en` vale l'italiano); prompt dei modelli in inglese.

## Ultima sessione (2026-10-22, vps-interattiva-20261022-ich191)

- ICH-191 sulla VPS con l'utente: fascia e pannello con blast-radius nella REPL (9 sessioni), recall vero con le 57 query della baseline, chiusure della domanda 5 e sei prove del Gate A. Commit `e23f5cc` (spike), `a7fd918` (documento e script), `9d28413` (memorie).
- Review di `gpt-bridge:reviewer` in due giri: 1 rilievo major e 2 minor (prova delle scritture, fine di `debba5f9`, cache del recall), corretti in `e8b0a4a`. PR #9 e commento su ICH-191.
- Prima, nella stessa sessione: PR #8 unita (`3070027`), M0 chiusa; LiteLLM riacceso dall'utente.
- Hindsight: retain dei fatti sulle API delle mod (fascia, tasti, pannelli, budget, chiusure, comandi).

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
