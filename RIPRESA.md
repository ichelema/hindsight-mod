# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-25 · Sessione: vps-interattiva-20261025-ich193-recall · Milestone corrente: **M1 — Design & Feasibility** (ICH-193 in corso: fondamenta, knowledge page/failcheck e recall approvate; restano retain e UI)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-193** (spec per area, Gate C) in Todo, in italiano. Branch `miboscol/ich-193-scrivere-le-spec-per-area`, worktree `.claude/worktrees/miboscol+ich-193-scrivere-le-spec-per-area`, pushato, **nessuna PR**: una sola PR a fine ICH-193 con `Fixes ICH-193`; una PR parziale non deve avere `Fixes`. Spec, ADR 0016–0018 e memorie nuove stanno solo sul branch, non ancora su `master`.
- **Aree (decise il 2026-10-24):** fondamenta, knowledge page e failcheck, recall, retain, UI (`spec/00-macro.md` §4). Ogni spec sta in `spec/<area>/spec.md` e su Linear.
- **Spec approvate**, tutte in Todo con `ready-for-agent`: fondamenta **ICH-195** (M2); knowledge page e failcheck **ICH-196** (M3, ADR 0016 e 0017); recall **ICH-197** (M3).
- **Recall (2026-10-25):** con sole memorie medium il prompt aspetta la risposta nel pannello `hindsight-recall` (Esc e crocetta valgono No); shadow staccato; log con `outcome` e `recall_consent`; vettori dalle 96 registrazioni golden. **ADR 0018:** un valore di config senza senso lascia il valore sotto; una risposta fuori formato vale come errore, con il ripiego che la spec ha già. Vale anche per ICH-196, aggiornata.
- **Legami per il retain:** chiama `recordRetainNotArrived` (spec knowledge page e failcheck §9) e toglie il blocco del recall dal suo trailer (`strip_memory_block`, recall §13). Il lato retain di `hindsight-recall.sh` è fuori dal recall: va nella spec del retain.
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic. Testi esatti del legacy in `spike/ich-194/testi.ts` e `LEGACY.md`.
- **Chiave Anthropic:** `HINDSIGHT_ANTHROPIC_API_KEY` in `~/.config/zsh/api-keys.zsh`; mai `ANTHROPIC_API_KEY`. La mod non legge l'ambiente: andrà in `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Resta in pausa almeno fino a `/trinity:to-tickets`.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo i due file di `benchmark/` cambiati da Trinity `75c67ef`. Chi scrive le spec lo legge con `git -C "$TRINITY_PLUGIN_DIR" show legacy-baseline:<file>`.

## Prossimo passo

1. **Avvio:** `git pull` su `master` e nel worktree di ICH-193. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Lavora nel worktree.
2. **Spec «retain»:** l'utente lancia `/trinity:to-spec retain` (la skill non parte dal tool Skill). Fonti: allegato A.1–A.5, A.8 e A.9 di `PLAYBOOK.md`; `doc/inventario-legacy.md` (REC lato retain, W, G, C, LCK); legacy al tag; ADR 0005–0015 e 0018; le spec di fondamenta, knowledge page e failcheck e recall; il dataset `jev2` (`memory/reference_benchmark-ich194.md`). Non ci sono registrazioni golden del retain. Poi la UI, in un'altra sessione.
3. **Dopo l'ultima spec:** `/trinity:to-tickets`; unisci `master` nel branch; PR con `Fixes ICH-193`.
4. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma.

## In attesa dell'utente, fuori dalle PR

- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures. I vecchi commit della #5 (`72270ea`, `79b0cea`, `8408747`) restano raggiungibili per SHA su GitHub (repo privato).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. La skill vuole i punti di test concordati prima della bozza; le scelte aperte si chiedono dopo la bozza, una alla volta. Prima di pubblicare, review della bozza con `gpt-bridge:reviewer`.
- **ICH-195, ICH-196 e ICH-197 hanno `ready-for-agent`:** sono spec, non ticket. Con il loop acceso potrebbe prenderle da implementare: il loop resta in pausa fino ai ticket.
- **Ciclo di ogni issue:** branch a mano `miboscol/ich-NNN-…` (il `branchName` di Linear, che cambia con il titolo), con il loop `improvments/ICH-NNN-<modello>`; worktree in `.claude/worktrees/<prefisso>+<nome>`; PR con `Fixes ICH-NNN`; merge solo dell'utente; dopo il merge `git pull`, `git worktree remove`, `git branch -d`. Le PR toccano gli stessi file di memoria: prima del merge unisci `master` nel branch.
- **Review:** `gpt-bridge:reviewer` la lancia il modello; `/trinity:workflow:3_independent-review` solo l'utente.
- **Subagenti `gpt-bridge:*`:** servono LiteLLM attivo e `CLAUDE_CODE_AUTO_MODE_SERVER=0`. La unit `litellm` è `disabled`: dopo un riavvio della VPS va riaccesa con `systemctl --user start litellm`.
- **Istruzioni `mcp__hindsight__*` in Trinity:** non cambiarle prima del passaggio dei tool (ADR 0004).
- **`PLAYBOOK.md` è CRLF** in ogni riga: `git diff --check` segnala i `\r`; le modifiche devono tenere il CRLF. ADR, spec e memorie sono LF.
- **Loop:** dalle 07 alle 14 (ora italiana) anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. Log: `~/.local/state/hindsight-mod-loop/esiti.log` e `journalctl --user -u hindsight-mod-loop`.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID; vale `docs/agents/issue-tracker.md`. Il corpo di una spec è il file, costruito con `bun`, senza la riga del titolo e senza «, spec su Linear ICH-NNN», più `## Parent`. Linear salva le liste `-` come `*`.
- **zsh:** una variabile con spazi non si divide in parole; `====` all'inizio di una parola è un'espansione (usa `'----'`).
- **Tipi di Claude Code:** la copia più recente è in `~/.claude/mods/aside/.claude-plugin/types/` (2.1.310). Per `tsc` degli spike vanno copiati in `.claude-plugin/types/` di ciascuna mod. `bench.ts` di ICH-194 legge la chiave Anthropic da `~/.config/ich194/anthropic.key`.
- **Cancellazioni e push forzati:** Blast Radius mette in coda l'intero comando se contiene `rm -r`, `rm -f` o `--force`: l'utente risponde a mano. Non aggirarlo, e non mettere `rm` nei comandi composti.
- **Worktree:** mai `git worktree prune`. `git worktree remove` cancella anche i file ignorati del worktree: guardali prima. La cartella di lavoro della shell torna alla radice del repo: verso il worktree usa percorsi assoluti.
- **File da non committare:** `*.bak`, `fixtures/redact.local.json`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`.
- **Lingue:** commit, documenti, issue e spec Linear in italiano; prompt dei modelli in inglese.

## Ultima sessione (2026-10-25, vps-interattiva-20261025-ich193-recall)

- Spec «recall» scritta con `/trinity:to-spec`: punti di test approvati (core con `bun test` e vettori dalle 96 registrazioni golden, mod con `claude plugin test`).
- Review di `gpt-bridge:reviewer`: 12 finding, tutti corretti. Per i finding 5, 6 e 11 l'utente ha scelto la regola dei dati fuori contratto (ADR 0018).
- Commit `dfb670f` sul branch di ICH-193: spec del recall, ADR 0018, note della spec knowledge page e failcheck, memorie. Su Linear creata ICH-197, aggiornata ICH-196, aggiunta la riga in «Avanzamento» di ICH-193.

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
