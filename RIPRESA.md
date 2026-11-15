# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-11-15 · Sessione: vps-interattiva-20261115-ticket-strumenti · Milestone corrente: **M2 — Foundation** pronta a partire; **M1** si chiude con il merge della PR #14 (ICH-193)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-193** (spec per area, Gate C): **PR #14** aperta, con `Fixes ICH-193`, in attesa del merge dell'utente. Porta le quattro spec degli strumenti, le ADR 0021–0028, lo script `spec/pubblica-ticket.mjs`, la regola «Interattivo» del loop e la tabella delle schede della UI. Branch `miboscol/ich-193-scrivere-le-spec-per-area`, worktree `.claude/worktrees/miboscol+ich-193-scrivere-le-spec-per-area`.
- **Spec approvate**, parent dei ticket, in Todo **senza** `ready-for-agent`: fondamenta **ICH-195**, knowledge page e failcheck **ICH-196**, recall **ICH-197**, retain **ICH-213**, UI **ICH-233** (milestone M4), benchmark **ICH-466**, tool MCP **ICH-467**, comandi **ICH-480**, diagnostica con export e import **ICH-492**.
- **Ticket pubblicati, tutti in Todo con `ready-for-agent`:** primo giro ICH-235 … ICH-267 (ticket `n` = ICH-`234+n`, M2–M4); secondo giro ICH-496 … ICH-520 (M5–M6, 47 archi), con la mappa in `spec/ticket-m2-m6.md`. Il pilota è **ICH-235**.
- **Lavoro per il loop nel secondo giro:** benchmark ICH-496, ICH-497, ICH-498; tool MCP ICH-511; comandi ICH-513, ICH-514, ICH-515; export e import ICH-517; diagnostica ICH-518. Gli altri 16 hanno la riga `Interattivo: richiede l'utente, il loop non lo prende.`.
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic.
- **Chiave Anthropic:** `HINDSIGHT_ANTHROPIC_API_KEY` in `~/.config/zsh/api-keys.zsh`; mai `ANTHROPIC_API_KEY`. La mod non legge l'ambiente: andrà in `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Riparte quando l'utente lancia `loop-start`.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo 4 file: i due di `benchmark/` (Trinity `75c67ef`) e `hindsight-ensure-up.sh` con il suo test (Trinity `aaf567f`). Da M2 vale la clean room: chi sviluppa non legge `hooks/hindsight/`.

## Prossimo passo

1. **Avvio:** `git pull` su `master`. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`.
2. **Merge della PR #14 (utente), con un merge commit e non con squash:** i corpi dei ticket citano hash del branch.
3. **Dopo il merge:** `git pull`; guarda i file ignorati del worktree, poi `git worktree remove .claude/worktrees/miboscol+ich-193-scrivere-le-spec-per-area` e `git branch -d miboscol/ich-193-scrivere-le-spec-per-area`; se il merge non ha chiuso ICH-193, controllala su Linear.
4. **Pilota ICH-235:** sviluppo dopo il merge di ICH-193 (scelta dell'utente del 2026-11-15), in una sessione interattiva o con il loop (`loop-start`, `PLAYBOOK.md` §10). Dopo il pilota, in parallelo solo ticket senza blocchi in comune.
5. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma.

## In attesa dell'utente, fuori dalle PR

- **ICH-233:** la descrizione su Linear ha ancora la tabella delle schede di prima della decisione del 2026-11-15; vale `spec/ui/spec.md` §13. Dire se aggiornarla.
- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **PC, `CLAUDE_FABLE.md`:** dal 2026-11-14 i file `CLAUDE_*.md` sono fuori da git (`ca5ff15`). Sul PC il prossimo `git pull` cancella `CLAUDE_FABLE.md`: copialo fuori dal repo prima del pull e rimettilo dopo.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures.
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere (proposta nelle Note di `spec/ui/spec.md`).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. Prima di pubblicare, review con `gpt-bridge:reviewer`, poi un controllo delle correzioni con lo stesso reviewer (`SendMessage`); ogni finding va controllato sulle fonti prima di correggere.
- **ADR 0001:** un difetto del legacy si corregge solo con un'ADR approvata dall'utente, anche se sembra un bug evidente.
- **Riga «Interattivo»:** il loop la rispetta solo dopo il merge della PR #14, che porta la regola in `LOOP.md` §4 e `loop/prompt.md` §3: non lanciare `loop-start` prima.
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

## Ultima sessione (2026-11-15, vps-interattiva-20261115-ticket-strumenti)

- `/trinity:to-tickets` del secondo giro: 25 ticket (34–45, 12 degli strumenti, 58 aggiunto dall'utente) pubblicati come ICH-496 … ICH-520 con lo script nuovo (`dee49ea`); mappa in `spec/ticket-m2-m6.md` (`d958042`).
- Review di `gpt-bridge:reviewer` (6 rilievi veri) e di `trinity:reviewer` su Fable, chiesta dall'utente (20 rilievi più 7 residui, tutti corretti); decisione dell'utente sulle schede delle chiavi degli strumenti (`36d4d00`); regola «Interattivo» nel loop (`6b26b00`); memorie `3d7cb35`.
- Milestone M4 su ICH-233; `master` unito nel branch; **PR #14**. Fuori dal repo: `typescript-language-server` 6.1.0 installato con mise per il plugin `typescript-lsp`.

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
