# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-11-17 · Sessione: loop-20261117-0700 · Milestone corrente: **M2 — Foundation**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-235 Done** (PR #15, `c7dafbb`): scheletro della mod e log di debug per sessione su `master`.
- **ICH-236 in PR:** PR #16 (https://github.com/ichelema/hindsight-mod/pull/16), branch `improvments/ICH-236-opus`, worktree `.claude/worktrees/improvments+ICH-236-opus`. `redact` e `hasOutcomeSecret` nel core, log di debug redatto; review del loop in 3 round (solo Fable), `mise run test-mod` verde. Aspetta il merge dell'utente. Dopo il merge si liberano ICH-237 e ICH-251, se non hanno altri blocchi.
- **Issue nuove dalla review di ICH-236** (Bug, priorità 4, `related` a ICH-236, senza `ready-for-agent`): **ICH-526** (tempo quadratico di `redact` su catene S3 e su S5), **ICH-527** (caratteri Unicode rari che Python trova e la mod no: serve una decisione dell'utente).
- **Ticket liberi**, tutti senza riga «Interattivo»: **ICH-239** (porta HTTP), **ICH-240** (stato in `$.store`; contiene anche i due casi rimandati da ICH-235: `session_start` doppio dopo un reload, gara tra due istanze del log).
- **Ticket pubblicati**: ICH-235 … ICH-267 (M2–M4) e ICH-496 … ICH-520 (M5–M6), mappa in `spec/ticket-m2-m6.md`.
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic. Chiave: `HINDSIGHT_ANTHROPIC_API_KEY` nella shell, mai `ANTHROPIC_API_KEY`; la mod la leggerà da `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1). Le prove dal vivo della mod si fanno sulla VPS o sulla macchina Linux locale, mai sul PC Windows.
- **Loop autonomo ATTIVO** dal 2026-11-17 06:55 (`loop-start`). Quando l'utente lavora: `loop-pausa`.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo 4 file: i due di `benchmark/` (Trinity `75c67ef`) e `hindsight-ensure-up.sh` con il suo test (Trinity `aaf567f`). Da M2 vale la clean room: chi sviluppa non legge `hooks/hindsight/`.

## Prossimo passo

1. **Avvio:** `git pull` su `master`. Se l'utente lavora, lancia `loop-pausa`.
2. **Loop:** prende ICH-239 o ICH-240, una issue per sessione. ICH-236 non si riprende: la PR #16 aspetta il merge.
3. **Fine della sessione:** riscrivi questo file, commit e push.

## In attesa dell'utente, fuori dalle PR

- **PR #16 (ICH-236):** merge; poi `git pull`, `git worktree remove .claude/worktrees/improvments+ICH-236-opus` (dentro c'è solo la copia ignorata dei tipi) e `git branch -d improvments/ICH-236-opus`.
- **ICH-527:** con caratteri rari (`ſ`, segno Kelvin, `\x1c`–`\x1f`, `\x85`) la mod redige meno del legacy. Scelta: flag `u` nei pattern o differenza dichiarata nel §11 della spec della fondamenta. Raccomandazione: dichiararla, perché i caratteri sono rari e i pattern restano alla lettera. Va decisa prima di ICH-251.
- **ICH-526:** triage; con `ready-for-agent` la prende il loop.
- **Chiavi:** resta da cancellare sul PC `~/.claude/settings.json.bak`.
- **PC, `CLAUDE_FABLE.md`:** dal 2026-11-14 i file `CLAUDE_*.md` sono fuori da git (`ca5ff15`). Sul PC il prossimo `git pull` cancella `CLAUDE_FABLE.md`: copialo fuori dal repo prima del pull e rimettilo dopo.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures.
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere (proposta nelle Note di `spec/ui/spec.md`).
- **Dopo il loop** (`LOOP.md` §10): `OnFailure=` con `avviso` per `hindsight.service` e il backup; porte 3389 e 5355 aperte sulla VPS con il firewall spento.

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. Prima di pubblicare, review con `gpt-bridge:reviewer`, poi un controllo delle correzioni con lo stesso reviewer (`SendMessage`); ogni finding va controllato sulle fonti prima di correggere.
- **ADR 0001:** un difetto del legacy si corregge solo con un'ADR approvata dall'utente, anche se sembra un bug evidente.
- **Riga «Interattivo»:** il loop non prende le issue che la portano (`LOOP.md` §4, `loop/prompt.md` §3).
- **Mod e caricatore:** `$` va solo a funzioni dichiarate al livello alto del modulo di hook, nella forma `$.noun.event(...)`; import senza `.ts` (`memory/reference_api-mod-verificate.md`).
- **Tipi della mod:** `hindsight-mod/.claude-plugin/types/` è ignorato da git. Un worktree nuovo non lo ha: copialo dal checkout di `master`.
- **Liste in `/config`:** stringhe con valori separati da virgola, mai `multiple: true` (`/config` non mostra quei campi).
- **Sessioni annidate:** non lanciare `claude --plugin-dir` dal loop: partirebbero anche gli hook Hindsight del legacy.
- **Issue delle spec senza `ready-for-agent`:** ICH-195, ICH-196, ICH-197, ICH-213, ICH-233, ICH-466, ICH-467, ICH-480 e ICH-492 sono parent dei ticket, non lavoro per il loop.
- **Ciclo di ogni issue:** branch `miboscol/ich-NNN-…` (il `branchName` di Linear), con il loop `improvments/ICH-NNN-<modello>`; worktree in `.claude/worktrees/<prefisso>+<nome>`; PR con `Fixes ICH-NNN`; merge solo dell'utente; dopo il merge `git pull`, `git worktree remove`, `git branch -d`. Unisci `master` nel branch prima che l'utente faccia il merge, mai mentre lo fa: un push dopo il merge ricrea il branch remoto.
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

## Ultima sessione (2026-11-17, loop-20261117-0700)

- ICH-236: PR #16 con 7 commit (`ce6ea8e` … `f70f5f3`): `src/core/redact.ts` (pattern S1–S5 e W6–W11, punto fisso per l'idempotenza, PEM intero), log di debug che redige valori e nomi dei campi; prova di W6 nella mod caricata riuscita.
- Review del loop, solo Fable, 3 round senza BLOCKER, HIGH o MEDIUM: 4 fix, 2 LOW del terzo round dichiarati con `ponytail:`; i LOW senza fix minimo sono in ICH-526 e ICH-527. Commenti sulla PR e su ICH-236.
- Da sapere: la redazione del log è per stringa, quindi un valore grezzo in un campo `password` resta in chiaro (conforme al §10).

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
