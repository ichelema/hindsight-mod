# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-11-17 · Sessione: utente-20261117 · Milestone corrente: **M2 — Foundation**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **ICH-235 Done:** PR #15 unita (`c7dafbb`). Scheletro della mod in `hindsight-mod/`, log di debug per sessione, regola `deny` in `.claude/settings.json`; `mise run test-mod` verde su `master` (10 test bun, 9 della mod). Worktree e branch rimossi.
- **Prove dal vivo (esiti nella PR #15):** caricamento, log, subagente e `session_end` riusciti; `deny` su `/Dati/...` riuscito sulla macchina Linux locale. `/config` **non mostra** i campi `multiple`: le liste diventano stringhe con virgole (piano B della spec della fondamenta §3), nota su ICH-237.
- **Ticket liberi**, tutti senza riga «Interattivo»: **ICH-236** (redazione dei segreti), **ICH-239** (porta HTTP), **ICH-240** (stato in `$.store`; contiene anche i due casi rimandati da ICH-235: `session_start` doppio dopo un reload, gara tra due istanze del log). Gli altri 54 ticket `ready-for-agent` hanno un blocco aperto.
- **Spec approvate**, parent dei ticket, in Todo **senza** `ready-for-agent`: ICH-195, ICH-196, ICH-197, ICH-213, ICH-233 (M4), ICH-466, ICH-467, ICH-480, ICH-492.
- **Ticket pubblicati**: ICH-235 … ICH-267 (M2–M4) e ICH-496 … ICH-520 (M5–M6), mappa in `spec/ticket-m2-m6.md`.
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic. Chiave: `HINDSIGHT_ANTHROPIC_API_KEY` nella shell, mai `ANTHROPIC_API_KEY`; la mod la leggerà da `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui, con il server locale (`PLAYBOOK.md` §1).
- **Loop autonomo in pausa:** `loop/STOP` esiste dal 2026-11-16 09:32.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo 4 file: i due di `benchmark/` (Trinity `75c67ef`) e `hindsight-ensure-up.sh` con il suo test (Trinity `aaf567f`). Da M2 vale la clean room: chi sviluppa non legge `hooks/hindsight/`.

## Prossimo passo

1. **Avvio:** `git pull` su `master`. Controlla che `loop/STOP` esista; se manca e l'utente lavora, lancia `loop-pausa`.
2. **Loop:** quando l'utente smette di lavorare, togli `loop/STOP`. Il loop prende uno dei ticket liberi (ICH-236, ICH-239, ICH-240), una issue per sessione.
3. **Fine della sessione:** riscrivi questo file, commit e push.

## In attesa dell'utente, fuori dalle PR

- **Prova `deny` sul PC Windows:** in una sessione `claude` nel repo, chiedi a Read `D:/AI/Claude/Trinity/hooks/hindsight/prova-inesistente.txt` e la forma con `\`. Atteso: lettura negata da un permesso. Se dà «File does not exist», correggi la riga `//d/` in `.claude/settings.json`.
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

## Ultima sessione (2026-11-17, utente-20261117)

- Prove dal vivo della PR #15 con l'utente (VPS e macchina Linux locale); esiti nel commento della PR, nota sul piano B delle liste su ICH-237.
- Merge della PR #15 (`c7dafbb`): ICH-235 Done; worktree, branch locale e branch remoto rimossi.
- Memoria: `/config` senza campi `multiple`, reload al salvataggio, macchina Linux locale, push dopo il merge.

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
