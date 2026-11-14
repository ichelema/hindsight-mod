# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-27 · Sessione: vps-interattiva-20261027-ich193-ticket · Milestone corrente: **M2 — Foundation** pronta a partire (ticket ICH-235 … ICH-267 pubblicati); **M1** resta aperta con ICH-193 (quattro spec degli strumenti, ticket 34–45, PR finale)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-193** (spec per area, Gate C) in Todo. La PR parziale #12 ha portato su `master` le cinque spec, le ADR 0016–0020, `mise.toml` e la bozza dei ticket; il merge ha chiuso ICH-193 su Linear ed è stata riportata in Todo. Il branch `miboscol/ich-193-scrivere-le-spec-per-area` (worktree `.claude/worktrees/miboscol+ich-193-scrivere-le-spec-per-area`) continua per le spec degli strumenti; la PR finale avrà `Fixes ICH-193`.
- **Spec approvate** in `spec/<area>/spec.md`, tutte in Todo **senza** `ready-for-agent` (tolta il 2026-10-27: il lavoro sta nei ticket): fondamenta **ICH-195**, knowledge page e failcheck **ICH-196**, recall **ICH-197**, retain **ICH-213**, UI **ICH-233**.
- **Ticket pubblicati:** i ticket 1–33 di `spec/ticket-m2-m6.md` sono ICH-235 … ICH-267 (ticket `n` = ICH-`234+n`), in Todo con `ready-for-agent`, milestone M2–M4, 49 archi di blocco. Il pilota è **ICH-235**. I ticket 34–45 (verifica e passaggio a live) restano in bozza.
- **Strumenti (ADR 0004): quattro spec, una per sessione** (decisione del 2026-10-27): benchmark per primi, poi tool MCP, comandi (`promote`, `reflect`, `dream` e mental model, mission), diagnostica con export e import. Gli estratti del legacy, con i testi esatti, stanno in `~/.claude/tmp/hindsight-mod-strumenti/`, fuori dal repo (clean room). Il ticket 45 toglie da Trinity solo il percorso hook.
- **`mise.toml`** sul branch: `bun` 1.4.3, `test-mod` e `install-memory-mod`, provati su una copia di `spike/ich-191` (`memory/reference_comandi.md`).
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic.
- **Chiave Anthropic:** `HINDSIGHT_ANTHROPIC_API_KEY` in `~/.config/zsh/api-keys.zsh`; mai `ANTHROPIC_API_KEY`. La mod non legge l'ambiente: andrà in `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Il lavoro per il loop c'è (ICH-235 … ICH-267); riparte quando l'utente lancia `loop-start`.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo i due file di `benchmark/` cambiati da Trinity `75c67ef`. Chi scrive le spec lo legge con `git -C "$TRINITY_PLUGIN_DIR" show legacy-baseline:<file>`.

## Prossimo passo

1. **Avvio:** `git pull` su `master` e nel worktree di ICH-193. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Lavora nel worktree.
2. **Loop:** l'utente lancia `loop-start`; il loop parte dal pilota **ICH-235**, che percorre tutto il ciclo del `PLAYBOOK.md` §10 fino al merge. Dopo il pilota, in parallelo solo ticket senza blocchi in comune.
3. **Spec dei benchmark:** in una sessione nuova l'utente lancia `/trinity:to-spec benchmark della mod hindsight-mod (ADR 0004, strumenti 1 di 4): gate e Jev su jev2, filtro del recall sulle domande gold, embedding e qualità del recall; estratto del legacy in ~/.claude/tmp/hindsight-mod-strumenti/benchmark.md`. Fonti: l'estratto, `spike/ich-194/`, `doc/benchmark-modelli.md`, ADR 0004, 0014 e 0015, `spec/ticket-m2-m6.md` (ticket 36 e 38). Poi, una sessione ciascuna: tool MCP (`shim-mcp.md`, `tools-mcp.json`), comandi (`ops.md`, `cfg-tag.json`), diagnostica con export e import (`check-export-import.md`).
4. **Secondo giro di ticket:** l'utente decide la label dei ticket 34–45, poi lancia `/trinity:to-tickets` con `spec/ticket-m2-m6.md` (ticket 34–45) e le quattro spec degli strumenti; gli archi verso i ticket già pubblicati usano ICH-`234+n`. I ticket degli strumenti vengono dopo il 43, salvo i benchmark che la loro spec mette prima di M5. Lo script di pubblicazione del primo giro sta in `/home/ichelema/.claude/tmp/claude-1001/-mnt-data-AI-Claude-hindsight-mod/666cdf62-0b68-4479-8f8d-553056b4030c/scratchpad/ticket/` (`pubblica.mjs`, `verifica.mjs`, `MODELLO.md`).
5. **Dopo i ticket:** unisci `master` nel branch; PR con `Fixes ICH-193`; il merge lo fa l'utente.
6. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma.

## In attesa dell'utente, fuori dalle PR

- **Label di M5 e M6:** `PLAYBOOK.md` §5 e §10 vogliono `ready-for-agent` su ogni issue di M2–M6, ma i ticket 34–45 chiedono sessioni interattive, scelte dell'utente e modifiche a Trinity (`spec/ticket-m2-m6.md`, «Decisioni aperte»).
- **ICH-233** non ha la milestone M4 su Linear.
- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures.
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere (proposta nelle Note di `spec/ui/spec.md`).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. Prima di pubblicare, review con `gpt-bridge:reviewer`; ogni finding va controllato sulle fonti prima di correggere. Il reviewer può chiudere senza report: chiediglielo con `SendMessage`.
- **Issue delle spec senza `ready-for-agent`:** ICH-195, ICH-196, ICH-197, ICH-213 e ICH-233 sono parent dei ticket, non lavoro per il loop. Le spec degli strumenti, quando arrivano su Linear, vanno pubblicate senza la label.
- **Ciclo di ogni issue:** branch `miboscol/ich-NNN-…` (il `branchName` di Linear), con il loop `improvments/ICH-NNN-<modello>`; worktree in `.claude/worktrees/<prefisso>+<nome>`; PR con `Fixes ICH-NNN`; merge solo dell'utente; dopo il merge `git pull`, `git worktree remove`, `git branch -d`. Prima del merge unisci `master` nel branch.
- **Subagenti `gpt-bridge:*`:** servono LiteLLM attivo e `CLAUDE_CODE_AUTO_MODE_SERVER=0`. La unit `litellm` è `disabled`: dopo un riavvio della VPS va riaccesa con `systemctl --user start litellm`.
- **Istruzioni `mcp__hindsight__*` in Trinity:** non cambiarle prima del passaggio dei tool (ADR 0004).
- **`PLAYBOOK.md` è CRLF** in ogni riga; ADR, spec e memorie sono LF.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID; il CLI scrive una riga `[linear]` su stderr: per `JSON.parse` usa `2>/dev/null`. Vale `docs/agents/issue-tracker.md`.
- **Sostituzioni in JavaScript:** in `String.replace` con una stringa, `` $` `` e `$'` sono segnaposti: usa una funzione come secondo argomento.
- **zsh:** una variabile con spazi non si divide in parole; `====` all'inizio di una parola è un'espansione (usa `'----'`).
- **Loop:** dalle 07 alle 14 (ora italiana) anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. Log: `~/.local/state/hindsight-mod-loop/esiti.log`.
- **Cancellazioni e push forzati:** Blast Radius mette in coda l'intero comando se contiene `rm -r`, `rm -f` o `--force`. Non aggirarlo, e non mettere `rm` nei comandi composti.
- **Worktree:** mai `git worktree prune`. `git worktree remove` cancella anche i file ignorati del worktree: guardali prima.
- **File da non committare:** `*.bak`, `fixtures/redact.local.json`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`.
- **Lingue:** commit, documenti, issue e spec Linear in italiano; prompt dei modelli in inglese.

## Ultima sessione (2026-10-27, vps-interattiva-20261027-ich193-ticket)

- `/trinity:to-tickets` sulle cinque spec: bozza di 45 ticket dopo due review; i ticket 1–33 pubblicati come ICH-235 … ICH-267, con i corpi scritti da cinque agenti e corretti dopo la review di `gpt-bridge:reviewer` (7 rilievi: 1 vero, 3 veri in parte, 2 falsi, 1 di giudizio sul ticket 3, tenuto intero).
- PR #12 (parte 1 di ICH-193) unita; ICH-193 riportata in Todo. Commit sul branch: `b178703` (`mise.toml`), `c8ce32a` e `67206fb` (bozza e strumenti), `dcddd95` (insidia della PR parziale), `0ae9c0b` (ticket pubblicati).
- `/trinity:to-spec` degli strumenti: quattro agenti hanno estratto il legacy (circa 70 domande aperte); l'utente ha scelto quattro spec, benchmark per primi.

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
