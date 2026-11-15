# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-11-15 · Sessione: vps-interattiva-20261115-spec-diagnostica · Milestone corrente: **M2 — Foundation** pronta a partire (ticket ICH-235 … ICH-267 pubblicati); **M1** resta aperta con ICH-193 (secondo giro di ticket, PR finale)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-193** (spec per area, Gate C) in Todo. La PR parziale #12 ha portato su `master` le cinque spec, le ADR 0016–0020, `mise.toml` e la bozza dei ticket; il merge ha chiuso ICH-193 su Linear ed è stata riportata in Todo. Il branch `miboscol/ich-193-scrivere-le-spec-per-area` (worktree `.claude/worktrees/miboscol+ich-193-scrivere-le-spec-per-area`) ha le quattro spec degli strumenti e `master` fino a `7c33d11` (merge `676ddb6`); la PR finale avrà `Fixes ICH-193`.
- **Spec approvate** in `spec/<area>/spec.md`, tutte in Todo **senza** `ready-for-agent`: fondamenta **ICH-195**, knowledge page e failcheck **ICH-196**, recall **ICH-197**, retain **ICH-213**, UI **ICH-233**; sul branch benchmark **ICH-466** (M5, ADR 0021), tool MCP **ICH-467** (M6, ADR 0022 e 0023), comandi **ICH-480** (M6, ADR 0024, 0025 e 0026), diagnostica con export e import **ICH-492** (M6, ADR 0027 e 0028).
- **Ticket pubblicati:** i ticket 1–33 di `spec/ticket-m2-m6.md` sono ICH-235 … ICH-267 (ticket `n` = ICH-`234+n`), in Todo con `ready-for-agent`, milestone M2–M4, 49 archi di blocco. Il pilota è **ICH-235**. I ticket 34–45 restano in bozza.
- **Strumenti (ADR 0004): quattro spec fatte**, ognuna con i suoi ticket proposti nelle «Note»: benchmark (ICH-466, 3), tool MCP (ICH-467, 2; la durata di `reflect` e `sync_retain` oltre i 30 s la decide il suo ticket), comandi (ICH-480, 4), diagnostica (ICH-492, 3: diagnostica in sola lettura con le chiavi provate; export e import con il transfer nativo del server; passaggio). Gli estratti del legacy stanno in `~/.claude/tmp/hindsight-mod-strumenti/` (fuori da git, `check-export-import.md` compreso).
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic.
- **Chiave Anthropic:** `HINDSIGHT_ANTHROPIC_API_KEY` in `~/.config/zsh/api-keys.zsh`; mai `ANTHROPIC_API_KEY`. La mod non legge l'ambiente: andrà in `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Il lavoro per il loop c'è (ICH-235 … ICH-267); riparte quando l'utente lancia `loop-start`.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo 4 file: i due di `benchmark/` (Trinity `75c67ef`) e `hindsight-ensure-up.sh` con il suo test (Trinity `aaf567f`). Chi scrive le spec lo legge con `git -C "$TRINITY_PLUGIN_DIR" show legacy-baseline:<file>`.

## Prossimo passo

1. **Avvio:** `git pull` su `master` e nel worktree di ICH-193. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Lavora nel worktree.
2. **Secondo giro di ticket:** l'utente lancia `/trinity:to-tickets` con `spec/ticket-m2-m6.md` (ticket 34–45) e le quattro spec degli strumenti (12 ticket proposti nelle «Note»); gli archi verso i ticket già pubblicati usano ICH-`234+n`. Label `ready-for-agent` su tutti (decisione del 2026-11-15); i ticket interattivi, quelli con una scelta dell'utente o con modifiche a Trinity portano nel corpo `Interattivo: richiede l'utente, il loop non lo prende.` (`spec/ticket-m2-m6.md`, «Decisioni aperte»). Lo script di pubblicazione del primo giro è perso: va riscritto. Nella stessa sessione: milestone M4 su ICH-233. Lo sviluppo di ICH-235 parte dopo il merge di ICH-193 (scelta dell'utente del 2026-11-15).
3. **Dopo i ticket:** unisci di nuovo `master` nel branch; PR con `Fixes ICH-193`; il merge lo fa l'utente.
4. **Loop:** quando l'utente si allontana lancia `loop-start`; il loop parte dal pilota **ICH-235** (`PLAYBOOK.md` §10). Dopo il pilota, in parallelo solo ticket senza blocchi in comune.
5. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma.

## In attesa dell'utente, fuori dalle PR

- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **PC, `CLAUDE_FABLE.md`:** dal 2026-11-14 i file `CLAUDE_*.md` sono fuori da git (`ca5ff15`). Sul PC il prossimo `git pull` cancella `CLAUDE_FABLE.md`: copialo fuori dal repo prima del pull e rimettilo dopo.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures.
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere (proposta nelle Note di `spec/ui/spec.md`).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. Prima di pubblicare, review con `gpt-bridge:reviewer`, poi un controllo delle correzioni con lo stesso reviewer (`SendMessage`); ogni finding va controllato sulle fonti prima di correggere.
- **ADR 0001:** un difetto del legacy si corregge solo con un'ADR approvata dall'utente, anche se sembra un bug evidente.
- **Issue delle spec senza `ready-for-agent`:** ICH-195, ICH-196, ICH-197, ICH-213, ICH-233, ICH-466, ICH-467, ICH-480 e ICH-492 sono parent dei ticket, non lavoro per il loop.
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

## Ultima sessione (2026-11-15, vps-interattiva-20261115-spec-diagnostica)

- Estratto del legacy in clean room (`check-export-import.md`); `master` unito nel branch (`676ddb6`).
- Prove sul server: transfer nativo (export del core 6 s e 29,4 MB; ripristino senza LLM; 400 su bank esistente; unione con `skip`); bank di prova `hsmod-prova-import` creato e cancellato con il consenso dell'utente.
- `/trinity:to-spec` della diagnostica: cinque decisioni dell'utente (punti di test; sola lettura; chiavi provate; sei controlli corretti, ADR 0027; export nativo e scelta del bank, ADR 0028). Spec `4d5189a`; review di `gpt-bridge:reviewer` (6 rilievi, 1 alto, tutti veri) → `0791f1a`; controllo delle correzioni (1 rilievo vero) → `f0624f4`; pubblicata come **ICH-492** (`830f857`); memorie `2a40099`.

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
