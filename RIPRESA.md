# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-11-15 · Sessione: vps-interattiva-20261115-spec-comandi · Milestone corrente: **M2 — Foundation** pronta a partire (ticket ICH-235 … ICH-267 pubblicati); **M1** resta aperta con ICH-193 (una spec degli strumenti, ticket 34–45, PR finale)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-193** (spec per area, Gate C) in Todo. La PR parziale #12 ha portato su `master` le cinque spec, le ADR 0016–0020, `mise.toml` e la bozza dei ticket; il merge ha chiuso ICH-193 su Linear ed è stata riportata in Todo. Il branch `miboscol/ich-193-scrivere-le-spec-per-area` (worktree `.claude/worktrees/miboscol+ich-193-scrivere-le-spec-per-area`) continua per le spec degli strumenti; la PR finale avrà `Fixes ICH-193`. Il branch non ha ancora `edb00a4` di `master`.
- **Spec approvate** in `spec/<area>/spec.md`, tutte in Todo **senza** `ready-for-agent`: fondamenta **ICH-195**, knowledge page e failcheck **ICH-196**, recall **ICH-197**, retain **ICH-213**, UI **ICH-233**; sul branch benchmark **ICH-466** (M5, ADR 0021), tool MCP **ICH-467** (M6, ADR 0022 e 0023), comandi **ICH-480** (M6, ADR 0024, 0025 e 0026).
- **Ticket pubblicati:** i ticket 1–33 di `spec/ticket-m2-m6.md` sono ICH-235 … ICH-267 (ticket `n` = ICH-`234+n`), in Todo con `ready-for-agent`, milestone M2–M4, 49 archi di blocco. Il pilota è **ICH-235**. I ticket 34–45 restano in bozza.
- **Strumenti (ADR 0004): quattro spec, una per sessione.** Fatte: benchmark (ICH-466), tool MCP (ICH-467), comandi (ICH-480: cinque comandi `/hindsight-*`, sei tool, reflect e retain sincrono con `curl` via `$.process.run`; quattro ticket dopo il 43). Resta la diagnostica con export e import. In `~/.claude/tmp/hindsight-mod-strumenti/` ci sono `benchmark.md`, `shim-mcp.md`, `tools-mcp.json`, `ops.md` e `cfg-tag.json`; ogni sessione rifà il suo estratto con un agente che legge solo `legacy-baseline` (clean room).
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic.
- **Chiave Anthropic:** `HINDSIGHT_ANTHROPIC_API_KEY` in `~/.config/zsh/api-keys.zsh`; mai `ANTHROPIC_API_KEY`. La mod non legge l'ambiente: andrà in `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Il lavoro per il loop c'è (ICH-235 … ICH-267); riparte quando l'utente lancia `loop-start`.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo 4 file: i due di `benchmark/` (Trinity `75c67ef`) e `hindsight-ensure-up.sh` con il suo test (Trinity `aaf567f`). Chi scrive le spec lo legge con `git -C "$TRINITY_PLUGIN_DIR" show legacy-baseline:<file>`.

## Prossimo passo

1. **Avvio:** `git pull` su `master` e nel worktree di ICH-193. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Lavora nel worktree.
2. **Spec della diagnostica** (strumenti 4 di 4), in modo interattivo: prima un agente rifà l'estratto dal tag (`tools/hindsight-check.sh`, `tools/hindsight_export.py`, `tools/hindsight_import.py`) in `check-export-import.md` di `~/.claude/tmp/hindsight-mod-strumenti/`; poi l'utente lancia `/trinity:to-spec diagnostica, export e import della mod hindsight-mod (ADR 0004, strumenti 4 di 4)`. `hindsight-check.sh` usa `hindsight-mental-models.sh`: la spec dei comandi (§14) rimanda lì la sua rimozione.
3. **Secondo giro di ticket:** l'utente decide la label dei ticket 34–45, poi lancia `/trinity:to-tickets` con `spec/ticket-m2-m6.md` (ticket 34–45) e le quattro spec degli strumenti (i ticket proposti stanno nelle «Note» di ciascuna); gli archi verso i ticket già pubblicati usano ICH-`234+n`. Lo script di pubblicazione del primo giro è perso: va riscritto.
4. **Dopo i ticket:** unisci `master` nel branch; PR con `Fixes ICH-193`; il merge lo fa l'utente.
5. **Loop:** quando l'utente si allontana lancia `loop-start`; il loop parte dal pilota **ICH-235** (`PLAYBOOK.md` §10). Dopo il pilota, in parallelo solo ticket senza blocchi in comune.
6. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma.

## In attesa dell'utente, fuori dalle PR

- **Reflect del tool MCP (ICH-467):** il 2026-11-15 il reflect con `budget: high` è durato 31–39 s, oltre i 30 s di `$.http.fetch`; il tool `reflect` della spec dei tool MCP andrebbe sempre in timeout. La spec dei comandi usa `curl` via `$.process.run`; la correzione di ICH-467 la decide l'utente (`memory/reference_server-hindsight.md`, sul branch di ICH-193).
- **Label di M5 e M6:** `PLAYBOOK.md` §5 e §10 vogliono `ready-for-agent` su ogni issue di M2–M6, ma i ticket 34–45 e i passaggi degli strumenti chiedono sessioni interattive e modifiche a Trinity (`spec/ticket-m2-m6.md`, «Decisioni aperte»).
- **ICH-233** non ha la milestone M4 su Linear.
- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **PC, `CLAUDE_FABLE.md`:** dal 2026-11-14 i file `CLAUDE_*.md` sono fuori da git (`ca5ff15`). Sul PC il prossimo `git pull` cancella `CLAUDE_FABLE.md`: copialo fuori dal repo prima del pull e rimettilo dopo.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures.
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere (proposta nelle Note di `spec/ui/spec.md`).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. Prima di pubblicare, review con `gpt-bridge:reviewer`, poi un controllo delle correzioni con lo stesso reviewer (`SendMessage`); ogni finding va controllato sulle fonti prima di correggere.
- **ADR 0001:** un difetto del legacy si corregge solo con un'ADR approvata dall'utente, anche se sembra un bug evidente.
- **Issue delle spec senza `ready-for-agent`:** ICH-195, ICH-196, ICH-197, ICH-213, ICH-233, ICH-466, ICH-467 e ICH-480 sono parent dei ticket, non lavoro per il loop.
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

## Ultima sessione (2026-11-15, vps-interattiva-20261115-spec-comandi)

- Estratto del legacy rifatto in clean room (`ops.md`, `cfg-tag.json`); misure sul server: reflect 31–39 s, mission e mental model già per bank (`memory/reference_server-hindsight.md`).
- `/trinity:to-spec` dei comandi: quattro decisioni dell'utente (punti di test; bank del progetto per mission e mental model, ADR 0024; `dream_daily_dir`, ADR 0025; cinque difetti del legacy corretti, ADR 0026). Spec `6be66cd`; review di `gpt-bridge:reviewer` (6 rilievi, 1 alto, tutti veri) → `4a0db4c`; controllo delle correzioni (3 rilievi veri) → `22778a1`; pubblicata come **ICH-480** (`f0c2a5f`); memorie `32ab1fe`.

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
