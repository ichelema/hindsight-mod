# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-23 · Sessione: vps-interattiva-20261023-ich192 · Milestone corrente: **M1 — Design & Feasibility** (ICH-192 in PR #10; ICH-194 in Todo, bloccata da ICH-192; ICH-193 bloccata da ICH-194)

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-192 in PR #10** (https://github.com/ichelema/hindsight-mod/pull/10), da unire: 15 ADR in `docs/adr/`, 14 `accepted`; la 0014 (modelli) resta `proposed` fino al benchmark. Inventario (4 righe aperte su 18), `PLAYBOOK.md`, us-01, `spec/00-macro.md` e memorie allineati. Branch `miboscol/ich-192-write-the-adrs-for-the-first-release`, worktree `.claude/worktrees/miboscol+ich-192-write-the-adrs-for-the-first-release`.
- **Decisioni dell'utente del 2026-10-23** (`memory/project_decisioni-prese.md`): il prompt del recall aspetta il clic sulle medium (al massimo 60 s); tasti `s` / `n`; prima il benchmark dei modelli, anche per il filtro; soglia di Jev scelta su metà di `jev2`; ultimi turni della sessione persi come oggi; redazione su retain, recall e debug; file di config alla radice git; soglia del pannello 144 / 110 (120 non è possibile).
- **ICH-194** (benchmark di Haiku e luna su gate e filtro, dentro una mod): creata in Todo con `ready-for-agent`; due passi, prima l'Architect copia dal legacy i testi esatti, poi la mod di benchmark in clean room.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Git:** solo `master` più il branch della PR #10. Dopo il merge GitHub cancella da solo il branch remoto; branch locali e worktree vanno tolti a mano.
- **Loop autonomo IN PAUSA:** `loop/STOP` (fuori da git). Non ha lavoro: ICH-194 è bloccata da ICH-192 e chiede le chiavi OpenAI e TypeSafe nell'ambiente della sessione.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo i due file di `benchmark/` cambiati da Trinity `75c67ef`. Al tag recall e retain automatici sono spenti (`hindsight.config.json`:10-11).

## Prossimo passo

1. **Avvio:** `git pull`. Controlla che `loop/STOP` esista; se manca, lancia `loop-pausa`.
2. **Se la PR #10 è unita:** `git pull`, `git worktree remove` del worktree di ICH-192 (contiene solo copie `*.bak` ignorate: `PLAYBOOK.md.bak`, `doc/inventario-legacy.md.bak`, `spec/00-macro.md.bak`, `spec/retain/us-01-domanda-consenso.md.bak`), `git branch -d`. Se non è unita: chiedi all'utente.
3. **ICH-194:** branch `miboscol/ich-194-misurare-haiku-e-luna-su-gate-e-filtro-con-un-benchmark` e worktree. Sessione interattiva: servono `OPENAI_API_KEY` e `TYPESAFE_API_KEY` nella shell di login e `$.model.complete` per Haiku. Alla fine aggiorna le ADR 0014 e 0015 con i numeri; la scelta del modello è dell'utente. Poi ICH-193 (spec per area).
4. **Fine della sessione:** riscrivi questo file, commit e push. `loop-start` solo se c'è lavoro per il loop e l'utente conferma.

## In attesa dell'utente, fuori dalle PR

- **Merge della PR #10** (ICH-192).
- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures. I vecchi commit della #5 (`72270ea`, `79b0cea`, `8408747`) restano raggiungibili per SHA su GitHub (repo privato).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Ciclo di ogni issue:** branch a mano `miboscol/ich-NNN-…` (il `branchName` di Linear), con il loop `improvments/ICH-NNN-<modello>`; worktree in `.claude/worktrees/<prefisso>+<nome>`; PR con `Fixes ICH-NNN`; merge solo dell'utente; dopo il merge `git pull`, `git worktree remove`, `git branch -d`. Le PR toccano gli stessi file di memoria: prima del merge unisci `master` nel branch.
- **Review:** `gpt-bridge:reviewer` la lancia il modello; `/trinity:workflow:3_independent-review` solo l'utente.
- **Subagenti `gpt-bridge:*`:** servono LiteLLM attivo e `CLAUDE_CODE_AUTO_MODE_SERVER=0`. La unit `litellm` è `disabled`: dopo un riavvio della VPS va riaccesa con `systemctl --user start litellm`.
- **Istruzioni `mcp__hindsight__*` in Trinity:** non cambiarle prima del passaggio dei tool (ADR 0004).
- **`PLAYBOOK.md` è CRLF** in ogni riga: `git diff --check` segnala i `\r`; le modifiche devono tenere il CRLF.
- **Loop:** dalle 07 alle 14 (ora italiana) anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. Log: `~/.local/state/hindsight-mod-loop/esiti.log` e `journalctl --user -u hindsight-mod-loop`.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID; vale `docs/agents/issue-tracker.md`.
- **zsh:** una variabile con spazi non si divide in parole; `====` all'inizio di una parola è un'espansione (usa `'----'`).
- **Prototipi e spike:** `spike/ich-191/` si carica da `~/.claude/tmp/ich191-run` con `claude --plugin-dir /Dati/AI/Claude/hindsight-mod/spike/ich-191` (comandi in `doc/spike-ich191.md`). Per `tsc` servono i tipi copiati in `spike/ich-191/.claude-plugin/types/`.
- **Cancellazioni e push forzati:** Blast Radius mette in coda l'intero comando se contiene `rm -r`, `rm -f` o `--force`: l'utente risponde a mano. Non aggirarlo.
- **Worktree:** mai `git worktree prune`. `git worktree remove` cancella anche i file ignorati del worktree: guardali prima.
- **File da non committare:** `*.bak`, `fixtures/redact.local.json`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`.
- **Lingue:** commit, documenti, issue e spec Linear in italiano; prompt dei modelli in inglese.

## Ultima sessione (2026-10-23, vps-interattiva-20261023-ich192)

- ICH-192 con l'utente: otto domande una alla volta, poi i meccanismi approvati. 15 ADR e documenti allineati in `64ba45c` e `25536ba`; memoria delle API in `5093f0a`.
- Review di `gpt-bridge:reviewer` in due giri (0 blocking; 3 major e 4 minor, poi 2 allineamenti e 1 minor), corretti in `c6d794c` e `a52a983`. PR #10 aperta.
- Linear: creata ICH-194, con i blocchi ICH-192 → ICH-194 → ICH-193.
- Hindsight: retain dei fatti su soglie del pannello, tasti a lettera e `$.session.root()` che segue `/cd`.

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
