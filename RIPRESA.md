# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-26 · Sessione: vps-interattiva-20261026-ich193-retain · Milestone corrente: **M1 — Design & Feasibility** (ICH-193 in corso: fondamenta, knowledge page/failcheck, recall e retain approvate; resta la UI)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-193** (spec per area, Gate C) in Todo, in italiano. Branch `miboscol/ich-193-scrivere-le-spec-per-area`, worktree `.claude/worktrees/miboscol+ich-193-scrivere-le-spec-per-area`, pushato, **nessuna PR**: una sola PR a fine ICH-193 con `Fixes ICH-193`; una PR parziale non deve avere `Fixes`. Spec, ADR 0016–0020, le aggiunte alle ADR 0013 e 0018 e le memorie nuove stanno solo sul branch, non ancora su `master`.
- **Aree (decise il 2026-10-24):** fondamenta, knowledge page e failcheck, recall, retain, UI (`spec/00-macro.md` §4). Ogni spec sta in `spec/<area>/spec.md` e su Linear.
- **Spec approvate**, tutte in Todo con `ready-for-agent`: fondamenta **ICH-195** (M2); knowledge page e failcheck **ICH-196** (M3, ADR 0016 e 0017); recall **ICH-197** (M3, ADR 0018); retain **ICH-213** (M3, ADR 0019 e 0020; ADR 0013 e 0018 estese).
- **Retain (2026-10-26):** finestra su tutte le righe di `$.session.messages()` (ADR 0019); context in un campo modificabile, precompilato con il context del gate, poi con la proposta del modello, poi con la riga da repo e branch (ADR 0020); percorsi e comandi notevoli redatti come il dialogo (ADR 0013); risposta del gate controllata su tutto lo schema strict (ADR 0018). Vettori in `fixtures/retain/`, generati dal legacy al tag.
- **Legami per la UI:** il core del retain dà `openQuestions(sessionId)` e `answerQuestion(sessionId, id, yes|no, context?)`; domande nello store `s:<sid>:q:<id>` (salvataggio con il campo del context, ritiro); `RetainUiPort.available()` resta falso fino alla UI; testi in retain §12–§14. Il recall porta il suo pannello `hindsight-recall` (recall §12). Punto aperto: la superficie mobile non ha `Input` (tipi 2.1.310), quindi lì il campo del context non si disegna.
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic. Testi esatti del legacy in `spike/ich-194/testi.ts` e `LEGACY.md`.
- **Chiave Anthropic:** `HINDSIGHT_ANTHROPIC_API_KEY` in `~/.config/zsh/api-keys.zsh`; mai `ANTHROPIC_API_KEY`. La mod non legge l'ambiente: andrà in `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Resta in pausa almeno fino a `/trinity:to-tickets`.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo i due file di `benchmark/` cambiati da Trinity `75c67ef`. Chi scrive le spec lo legge con `git -C "$TRINITY_PLUGIN_DIR" show legacy-baseline:<file>`.

## Prossimo passo

1. **Avvio:** `git pull` su `master` e nel worktree di ICH-193. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Lavora nel worktree.
2. **Spec «UI», l'ultima:** l'utente lancia `/trinity:to-spec ui` (la skill non parte dal tool Skill). Fonti: ADR 0006–0009, 0016 e 0020; spec della fondamenta (stato di sessione, sessioni morte), del recall (§12, pannello e domanda), del retain (§12–§14, domande e testi) e di knowledge page e failcheck (avviso nella fascia); `memory/reference_api-mod-verificate.md` (fascia, pannelli, tasti, soglie di 110 e 144 colonne); `doc/spike-ich191.md`.
3. **Dopo la spec UI:** `/trinity:to-tickets`; unisci `master` nel branch; PR con `Fixes ICH-193`.
4. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma.

## In attesa dell'utente, fuori dalle PR

- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures. I vecchi commit della #5 (`72270ea`, `79b0cea`, `8408747`) restano raggiungibili per SHA su GitHub (repo privato).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. La skill vuole i punti di test concordati prima della bozza; le scelte aperte si chiedono dopo la bozza, una alla volta. Prima di pubblicare, review della bozza con `gpt-bridge:reviewer`; ogni finding va controllato sulle fonti prima di correggere (nel retain 2 finding su 6 erano veri solo in parte).
- **ICH-195, ICH-196, ICH-197 e ICH-213 hanno `ready-for-agent`:** sono spec, non ticket. Con il loop acceso potrebbe prenderle da implementare: il loop resta in pausa fino ai ticket.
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

## Ultima sessione (2026-10-26, vps-interattiva-20261026-ich193-retain)

- Spec «retain» scritta con `/trinity:to-spec`: punti di test approvati (core con `bun test` e vettori generati dal legacy al tag, mod con `claude plugin test`); prova di `$.session.messages()` a `turn.complete` con una mod usa-e-getta.
- Scelte dell'utente: D1 finestra senza limite di righe (ADR 0019), D2 context con campo e proposta del modello (ADR 0020), dopo la review la redazione di percorsi e comandi notevoli (ADR 0013).
- Review di `gpt-bridge:reviewer`: 6 finding, tutti trattati; vettori rigenerati (26 finestre, 37 validazioni del gate, `esito_mod` dove la mod si scosta dal legacy).
- Commit `ecb08b9` sul branch di ICH-193. Su Linear creata ICH-213 e aggiunta la riga in «Avanzamento» di ICH-193.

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
