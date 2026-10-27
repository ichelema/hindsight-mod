# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-27 · Sessione: vps-interattiva-20261027-ich193-ui · Milestone corrente: **M1 — Design & Feasibility** (ICH-193: le cinque spec sono approvate; restano i ticket e la PR)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-193** (spec per area, Gate C) in Todo, in italiano. Branch `miboscol/ich-193-scrivere-le-spec-per-area`, worktree `.claude/worktrees/miboscol+ich-193-scrivere-le-spec-per-area`, pushato, **nessuna PR**: una sola PR a fine ICH-193 con `Fixes ICH-193`; una PR parziale non deve avere `Fixes`. Spec, ADR 0016–0020, le aggiunte alle ADR 0013 e 0018 e le memorie nuove stanno solo sul branch, non ancora su `master`.
- **Spec approvate**, tutte in Todo con `ready-for-agent`: fondamenta **ICH-195** (M2); knowledge page e failcheck **ICH-196** (M3, ADR 0016 e 0017); recall **ICH-197** (M3, ADR 0018); retain **ICH-213** (M3, ADR 0019 e 0020; ADR 0013 e 0018 estese); UI **ICH-233** (M4, nessuna ADR nuova). Ogni spec sta in `spec/<area>/spec.md`.
- **UI (2026-10-27):** pannello `hindsight-domande` aperto dalla mod senza focus, fascia sotto la soglia, campo del context, riga di stato solo con domande, guardia di `/exit`, avviso delle domande perse; Inspector `/hindsight-debug`, anche da solo con la chiave nuova `debug_panel: auto`; impostazioni `/hindsight` con tutte le 60 chiavi in schede per area. Punto di test principale: la mod con `claude plugin test` e `$.ui.mount` sulle quattro superfici. Decisioni D1–D4 in `memory/project_decisioni-prese.md`.
- **Precisazione al retain** (stessa sessione): `openQuestions` toglie e cancella una domanda con forma non valida (`spec/retain/spec.md` §12, ICH-213 aggiornata).
- **ICH-165 e ICH-172** (debug e impostazioni) sono segnate come doppioni di ICH-233 (decisione dell'utente, 2026-10-27).
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic. Testi esatti del legacy in `spike/ich-194/testi.ts` e `LEGACY.md`.
- **Chiave Anthropic:** `HINDSIGHT_ANTHROPIC_API_KEY` in `~/.config/zsh/api-keys.zsh`; mai `ANTHROPIC_API_KEY`. La mod non legge l'ambiente: andrà in `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Resta in pausa almeno fino a `/trinity:to-tickets`.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo i due file di `benchmark/` cambiati da Trinity `75c67ef`. Chi scrive le spec lo legge con `git -C "$TRINITY_PLUGIN_DIR" show legacy-baseline:<file>`; la config di Trinity sta alla radice (`hindsight.config.json`).

## Prossimo passo

1. **Avvio:** `git pull` su `master` e nel worktree di ICH-193. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Lavora nel worktree.
2. **Ticket:** l'utente lancia `/trinity:to-tickets` (la skill non parte dal tool Skill). Fonti: le cinque spec (ICH-195, ICH-196, ICH-197, ICH-213, ICH-233), `PLAYBOOK.md` §6 (M2–M6) e i punti «Da provare nella prima issue» di ogni spec.
3. **Dopo i ticket:** unisci `master` nel branch; PR con `Fixes ICH-193`; il merge lo fa l'utente.
4. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma.

## In attesa dell'utente, fuori dalle PR

- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures. I vecchi commit della #5 (`72270ea`, `79b0cea`, `8408747`) restano raggiungibili per SHA su GitHub (repo privato).
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere; la proposta dell'agente (32 su 60) e la sua regola stanno nelle Note di `spec/ui/spec.md`.
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. Prima di pubblicare, review con `gpt-bridge:reviewer`; ogni finding va controllato sulle fonti prima di correggere (nella UI 3 finding su 8 erano veri solo in parte).
- **ICH-195, ICH-196, ICH-197, ICH-213 e ICH-233 hanno `ready-for-agent`:** sono spec, non ticket. Con il loop acceso potrebbe prenderle da implementare: il loop resta in pausa fino ai ticket.
- **Ciclo di ogni issue:** branch a mano `miboscol/ich-NNN-…` (il `branchName` di Linear, che cambia con il titolo), con il loop `improvments/ICH-NNN-<modello>`; worktree in `.claude/worktrees/<prefisso>+<nome>`; PR con `Fixes ICH-NNN`; merge solo dell'utente; dopo il merge `git pull`, `git worktree remove`, `git branch -d`. Le PR toccano gli stessi file di memoria: prima del merge unisci `master` nel branch.
- **Review:** `gpt-bridge:reviewer` la lancia il modello; `/trinity:workflow:3_independent-review` solo l'utente.
- **Subagenti `gpt-bridge:*`:** servono LiteLLM attivo e `CLAUDE_CODE_AUTO_MODE_SERVER=0`. La unit `litellm` è `disabled`: dopo un riavvio della VPS va riaccesa con `systemctl --user start litellm`.
- **Istruzioni `mcp__hindsight__*` in Trinity:** non cambiarle prima del passaggio dei tool (ADR 0004).
- **`PLAYBOOK.md` è CRLF** in ogni riga: `git diff --check` segnala i `\r`; le modifiche devono tenere il CRLF. ADR, spec e memorie sono LF.
- **Loop:** dalle 07 alle 14 (ora italiana) anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. Log: `~/.local/state/hindsight-mod-loop/esiti.log` e `journalctl --user -u hindsight-mod-loop`.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID; vale `docs/agents/issue-tracker.md`. Il corpo di una spec è il file, costruito con `bun`, senza la riga del titolo e senza «, spec su Linear ICH-NNN», più `## Parent`. Linear salva le liste `-` come `*` e `` **`x`:** `` come `` `x`**:** ``: per cambiare un corpo, sostituisci un testo vicino.
- **Sostituzioni in JavaScript:** in `String.replace` con una stringa, `` $` `` e `$'` nel testo nuovo sono segnaposti (in questa sessione hanno duplicato `memory/MEMORY.md`): usa una funzione come secondo argomento.
- **zsh:** una variabile con spazi non si divide in parole; `====` all'inizio di una parola è un'espansione (usa `'----'`).
- **Tipi di Claude Code:** la copia più recente è in `~/.claude/mods/aside/.claude-plugin/types/` (2.1.310). Per `tsc` degli spike vanno copiati in `.claude-plugin/types/` di ciascuna mod. `bench.ts` di ICH-194 legge la chiave Anthropic da `~/.config/ich194/anthropic.key`.
- **Cancellazioni e push forzati:** Blast Radius mette in coda l'intero comando se contiene `rm -r`, `rm -f` o `--force`: l'utente risponde a mano. Non aggirarlo, e non mettere `rm` nei comandi composti.
- **Worktree:** mai `git worktree prune`. `git worktree remove` cancella anche i file ignorati del worktree: guardali prima. La cartella di lavoro della shell torna alla radice del repo: verso il worktree usa percorsi assoluti.
- **File da non committare:** `*.bak`, `fixtures/redact.local.json`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`.
- **Lingue:** commit, documenti, issue e spec Linear in italiano; prompt dei modelli in inglese.

## Ultima sessione (2026-10-27, vps-interattiva-20261027-ich193-ui)

- Spec «UI» scritta con `/trinity:to-spec`: punti di test approvati (mod con `claude plugin test` e `$.ui.mount` come principale, core con `bun test`); scelte D1–D4 dell'utente.
- Valutazione del catalogo delle chiavi sulla storia di `hindsight.config.json` di Trinity (44 commit): proposta di 32 chiavi su 60; l'utente le tiene tutte per ora.
- Review di `gpt-bridge:reviewer`: 8 finding e 2 dubbi, tutti trattati; precisazione su `openQuestions` nel retain.
- Commit `6214164` e `ffb1669` sul branch di ICH-193. Su Linear creata ICH-233, aggiornate ICH-213 e la riga «Avanzamento» di ICH-193; ICH-165 e ICH-172 segnate come doppioni di ICH-233.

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
