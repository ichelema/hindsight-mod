# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-24 · Sessione: vps-interattiva-20261024-ich193-kp · Milestone corrente: **M1 — Design & Feasibility** (ICH-193 in corso: fondamenta e knowledge page/failcheck approvate, 3 aree da fare)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-193** (spec per area, Gate C) in Todo, in italiano. Branch `miboscol/ich-193-scrivere-le-spec-per-area`, worktree `.claude/worktrees/miboscol+ich-193-scrivere-le-spec-per-area`, pushato, **nessuna PR**: una sola PR a fine ICH-193 con `Fixes ICH-193`; una PR parziale non deve avere `Fixes`.
- **Aree (decise il 2026-10-24):** fondamenta, knowledge page e failcheck, recall, retain, UI (`spec/00-macro.md` §4). Ogni spec sta in `spec/<area>/spec.md` e su Linear.
- **Fondamenta approvata:** `spec/fondamenta/spec.md`, su Linear **ICH-195** (Todo, `ready-for-agent`, M2). Decisioni D1–D4: file di progetto che abbassa i flag e non li alza, un log per sessione, battito delle sessioni ogni 60 s con soglia 10 min, chiave PEM tolta per intero (anche nell'ADR 0013).
- **Knowledge page e failcheck approvata:** `spec/knowledge-page-failcheck/spec.md`, su Linear **ICH-196** (Todo, `ready-for-agent`, M3). D1: avviso del failcheck nella fascia sopra il prompt, fuori dal contesto, senza attesa e senza `claude -p` (ADR 0016). D2: knowledge page anche dopo `/clear` e compattazione (ADR 0017). Spec, ADR e memorie stanno sul branch di ICH-193, non ancora su `master`. La spec definisce `recordRerankDegraded` e `recordRetainNotArrived`, che le spec di recall e retain devono chiamare.
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic. Testi esatti del legacy in `spike/ich-194/testi.ts` e `LEGACY.md`.
- **Chiave Anthropic:** `HINDSIGHT_ANTHROPIC_API_KEY` in `~/.config/zsh/api-keys.zsh`; mai `ANTHROPIC_API_KEY`. La mod non legge l'ambiente: andrà in `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Resta in pausa almeno fino a `/trinity:to-tickets`.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo i due file di `benchmark/` cambiati da Trinity `75c67ef`. Chi scrive le spec lo legge con `git -C "$TRINITY_PLUGIN_DIR" show legacy-baseline:<file>`.

## Prossimo passo

1. **Avvio:** `git pull` su `master`. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`. Lavora nel worktree di ICH-193.
2. **Spec «recall»:** l'utente lancia `/trinity:to-spec recall` (la skill non parte dal tool Skill). Fonti: allegato A.6, A.7 e A.8 di `PLAYBOOK.md`, `doc/inventario-legacy.md` (REC, F, MB, RL), legacy al tag, registrazioni in `fixtures/hs-golden/hindsight-recall/`, ADR 0006, 0007, 0014, le spec della fondamenta e di knowledge page e failcheck (marker del reranker degradato). Poi retain e UI, una per sessione.
3. **Dopo l'ultima spec:** `/trinity:to-tickets`; unisci `master` nel branch; PR con `Fixes ICH-193`.
4. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma.

## In attesa dell'utente, fuori dalle PR

- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures. I vecchi commit della #5 (`72270ea`, `79b0cea`, `8408747`) restano raggiungibili per SHA su GitHub (repo privato).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. La skill vuole i punti di test concordati prima della bozza; le scelte aperte si chiedono dopo la bozza, una alla volta.
- **ICH-195 e ICH-196 hanno `ready-for-agent`:** sono spec, non ticket. Con il loop acceso potrebbe prenderla da implementare: il loop resta in pausa fino ai ticket.
- **Ciclo di ogni issue:** branch a mano `miboscol/ich-NNN-…` (il `branchName` di Linear, che cambia con il titolo), con il loop `improvments/ICH-NNN-<modello>`; worktree in `.claude/worktrees/<prefisso>+<nome>`; PR con `Fixes ICH-NNN`; merge solo dell'utente; dopo il merge `git pull`, `git worktree remove`, `git branch -d`. Le PR toccano gli stessi file di memoria: prima del merge unisci `master` nel branch.
- **Review:** `gpt-bridge:reviewer` la lancia il modello; `/trinity:workflow:3_independent-review` solo l'utente.
- **Subagenti `gpt-bridge:*`:** servono LiteLLM attivo e `CLAUDE_CODE_AUTO_MODE_SERVER=0`. La unit `litellm` è `disabled`: dopo un riavvio della VPS va riaccesa con `systemctl --user start litellm`.
- **Istruzioni `mcp__hindsight__*` in Trinity:** non cambiarle prima del passaggio dei tool (ADR 0004).
- **`PLAYBOOK.md` è CRLF** in ogni riga: `git diff --check` segnala i `\r`; le modifiche devono tenere il CRLF. ADR, spec e memorie sono LF.
- **Loop:** dalle 07 alle 14 (ora italiana) anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. Log: `~/.local/state/hindsight-mod-loop/esiti.log` e `journalctl --user -u hindsight-mod-loop`.
- **Linear:** body lunghi con `--variables @file.json` (per una spec, JSON costruito con `bun` dal file); nelle mutation l'`id` UUID; vale `docs/agents/issue-tracker.md`.
- **zsh:** una variabile con spazi non si divide in parole; `====` all'inizio di una parola è un'espansione (usa `'----'`).
- **Tipi di Claude Code:** la copia più recente è in `~/.claude/mods/aside/.claude-plugin/types/` (2.1.310). Per `tsc` degli spike vanno copiati in `.claude-plugin/types/` di ciascuna mod. `bench.ts` di ICH-194 legge la chiave Anthropic da `~/.config/ich194/anthropic.key`.
- **Cancellazioni e push forzati:** Blast Radius mette in coda l'intero comando se contiene `rm -r`, `rm -f` o `--force`: l'utente risponde a mano. Non aggirarlo, e non mettere `rm` nei comandi composti.
- **Worktree:** mai `git worktree prune`. `git worktree remove` cancella anche i file ignorati del worktree: guardali prima.
- **File da non committare:** `*.bak`, `fixtures/redact.local.json`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`.
- **Lingue:** commit, documenti, issue e spec Linear in italiano; prompt dei modelli in inglese.

## Ultima sessione (2026-10-24, vps-interattiva-20261024-ich193-kp)

- Spec «knowledge page e failcheck» scritta con `/trinity:to-spec`: punti di test uguali alla fondamenta, vettori V1 e V2 del taglio calcolati dal legacy, risposte vere del server controllate (date con microsecondi, `batch_retain` e `retain` con lo stesso `created_at`).
- D1 e D2 decise una alla volta, ADR 0016 e 0017. Commit `43fe7af` sul branch di ICH-193, pubblicata su Linear come ICH-196; riga aggiunta in «Avanzamento» di ICH-193.
- Review di `gpt-bridge:reviewer`: 8 finding, tutti corretti nel commit `f6030df` (attesa con guardia sul budget, solo prompt della persona, righe esatte dell'avviso, passi dello stato che si fermano al primo errore, shadow senza stato); ICH-196 aggiornata.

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
