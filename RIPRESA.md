# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-11-14 · Sessione: vps-interattiva-20261114-spec-tool-mcp · Milestone corrente: **M2 — Foundation** pronta a partire (ticket ICH-235 … ICH-267 pubblicati); **M1** resta aperta con ICH-193 (due spec degli strumenti, ticket 34–45, PR finale)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-193** (spec per area, Gate C) in Todo. La PR parziale #12 ha portato su `master` le cinque spec, le ADR 0016–0020, `mise.toml` e la bozza dei ticket; il merge ha chiuso ICH-193 su Linear ed è stata riportata in Todo. Il branch `miboscol/ich-193-scrivere-le-spec-per-area` (worktree `.claude/worktrees/miboscol+ich-193-scrivere-le-spec-per-area`) continua per le spec degli strumenti; la PR finale avrà `Fixes ICH-193`.
- **Spec approvate** in `spec/<area>/spec.md`, tutte in Todo **senza** `ready-for-agent` (tolta il 2026-10-27: il lavoro sta nei ticket): fondamenta **ICH-195**, knowledge page e failcheck **ICH-196**, recall **ICH-197**, retain **ICH-213**, UI **ICH-233**, benchmark **ICH-466** (M5, sul branch, ADR 0021), tool MCP **ICH-467** (M6, sul branch, ADR 0022 e 0023).
- **Ticket pubblicati:** i ticket 1–33 di `spec/ticket-m2-m6.md` sono ICH-235 … ICH-267 (ticket `n` = ICH-`234+n`), in Todo con `ready-for-agent`, milestone M2–M4, 49 archi di blocco. Il pilota è **ICH-235**. I ticket 34–45 (verifica e passaggio a live) restano in bozza.
- **Strumenti (ADR 0004): quattro spec, una per sessione.** Fatte: benchmark (ICH-466; tre ticket che bloccano 36 e 38) e tool MCP (ICH-467; proxy verso `/mcp/<bank>/`, redazione di tre tool, permessi chiesti dalla mod; due ticket dopo il 43). Restano: comandi (`promote`, `reflect`, `dream` e mental model, mission), diagnostica con export e import. In `~/.claude/tmp/hindsight-mod-strumenti/` ci sono `benchmark.md`, `shim-mcp.md` e `tools-mcp.json`; ogni sessione rifà il suo estratto con un agente che legge solo `legacy-baseline`, fuori dal repo (clean room). Il ticket 45 toglie da Trinity solo il percorso hook.
- **`mise.toml`** sul branch: `bun` 1.4.3, `test-mod` e `install-memory-mod`, provati su una copia di `spike/ich-191` (`memory/reference_comandi.md`).
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic.
- **Chiave Anthropic:** `HINDSIGHT_ANTHROPIC_API_KEY` in `~/.config/zsh/api-keys.zsh`; mai `ANTHROPIC_API_KEY`. La mod non legge l'ambiente: andrà in `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Il lavoro per il loop c'è (ICH-235 … ICH-267); riparte quando l'utente lancia `loop-start`.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo 4 file: i due di `benchmark/` (Trinity `75c67ef`) e `hindsight-ensure-up.sh` con il suo test (Trinity `aaf567f`, tunnel via unit systemd: infrastruttura fuori dalla mod). Chi scrive le spec lo legge con `git -C "$TRINITY_PLUGIN_DIR" show legacy-baseline:<file>`.

## Prossimo passo

1. **Avvio:** `git pull` su `master` e nel worktree di ICH-193. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Lavora nel worktree.
2. **Sessione nuova:** la prossima parte dal punto 4, la spec dei comandi, in modo interattivo. Il loop resta in pausa.
3. **Loop:** quando l'utente si allontana lancia `loop-start`; il loop parte dal pilota **ICH-235**, che percorre tutto il ciclo del `PLAYBOOK.md` §10 fino al merge. Dopo il pilota, in parallelo solo ticket senza blocchi in comune.
4. **Spec dei comandi** (strumenti 3 di 4): prima un agente rifà l'estratto dal tag (`ops/`, `commands/promote.md`, `reflect.md`, `dream.md`) negli estratti `ops.md` e `cfg-tag.json` di `~/.claude/tmp/hindsight-mod-strumenti/`; poi l'utente lancia `/trinity:to-spec comandi della mod hindsight-mod: promote, reflect, dream, mental model e mission (ADR 0004, strumenti 3 di 4)`. Poi la diagnostica con export e import (`tools/hindsight-check.sh`, `tools/hindsight_export.py`, `tools/hindsight_import.py`).
5. **Secondo giro di ticket:** l'utente decide la label dei ticket 34–45, poi lancia `/trinity:to-tickets` con `spec/ticket-m2-m6.md` (ticket 34–45) e le quattro spec degli strumenti (i ticket proposti stanno nelle «Note» di ciascuna); gli archi verso i ticket già pubblicati usano ICH-`234+n`. I ticket degli strumenti vengono dopo il 43, salvo i benchmark che la loro spec mette prima di M5. Lo script di pubblicazione del primo giro (`pubblica.mjs`, `verifica.mjs`) è perso con `~/.claude/tmp`: va riscritto.
6. **Dopo i ticket:** unisci `master` nel branch; PR con `Fixes ICH-193`; il merge lo fa l'utente.
7. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma.

## In attesa dell'utente, fuori dalle PR

- **Label di M5 e M6:** `PLAYBOOK.md` §5 e §10 vogliono `ready-for-agent` su ogni issue di M2–M6, ma i ticket 34–45 chiedono sessioni interattive, scelte dell'utente e modifiche a Trinity (`spec/ticket-m2-m6.md`, «Decisioni aperte»).
- **ICH-233** non ha la milestone M4 su Linear.
- **PR #13 (ICH-468, server 1.2.1):** contratto e tipi in `doc/api/` allineati al server 1.2.1 (worktree `.claude/worktrees/miboscol+ich-468-allineare-contratto-e-tipi-hindsight-al`); blocca ICH-239. Il merge lo fa l'utente; dopo: `git pull`, `git worktree remove`, `git branch -d`. Quando poi `master` entra nel branch di ICH-193: conflitto atteso in `doc/api/endpoints.md` (righe dei tool MCP) e riferimenti a 1.0.0 da aggiornare nelle Note di `spec/tool-mcp/spec.md` e nelle fonti di `spec/benchmark/spec.md`.
- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **PC, `CLAUDE_FABLE.md`:** dal 2026-11-14 i file `CLAUDE_*.md` sono fuori da git (`ca5ff15`). Sul PC il prossimo `git pull` cancella `CLAUDE_FABLE.md`: copialo fuori dal repo prima del pull e rimettilo dopo.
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

## Ultima sessione (2026-11-14, vps-interattiva-20261114-spec-tool-mcp)

- Estratto del legacy rifatto in clean room (`shim-mcp.md`, `tools-mcp.json`); schemi dei 16 tool in `doc/api/hindsight-mcp-tools-1.2.1.json`.
- `/trinity:to-spec` dei tool MCP: tre decisioni dell'utente (punti di test, redazione di tre tool con ADR 0022, permessi chiesti dalla mod con ADR 0023). Spec `397ae2e`; review di `gpt-bridge:reviewer` (4 rilievi, 2 alti, tutti veri: permessi saltati, header mancanti in `HttpPort`, passaggio con due serie di tool, attesa di `ensure-up`) → `fa83ae2`; controllo delle correzioni (1 rilievo medio vero, forma di `$.tool.check`) → pubblicata come **ICH-467** (`64ff664`); memorie `6e4eb51`. Poi ICH-468: contratto e tipi 1.2.1, PR #13 (`ff8cf13`).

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
