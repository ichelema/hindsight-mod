# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-11-19 · Sessione: interattiva-20261119-ich238 · Milestone corrente: **M2 — Foundation**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Done su `master`:** ICH-235 (PR #15), ICH-236 (PR #16), ICH-239 (PR #17), ICH-237 (PR #18, config effettiva in `src/core/config.ts`), ICH-238 (PR #19, bank in `src/core/banks.ts`, merge `041e3d4`).
- **Ticket liberi:** ICH-242 e ICH-243 (ora sbloccate), ICH-240, ICH-504, ICH-526; ICH-543 (bug, `session.end` in coda dietro un gestore lento); ICH-544 (bug, nomi di bank `.` e `..`: serve una tua decisione, ADR 0001); ICH-545 (bug basso, falsi positivi della redazione dell'evento `bank`). ICH-246 aspetta ICH-526; ICH-253 aspetta ICH-252; ICH-265 e ICH-266 aspettano ICH-240.
- **Gestori della mod in serie** (`hooks/register.ts`, `serial`): una chiamata `$` lenta ritarda anche gli eventi dopo; ICH-543 ne tratta il caso di `session.end`.
- **Bank (ICH-238):** `resolveBanks` è puro e si chiama a ogni evento con la porta `oneRepo` dell'evento (un solo `$.session.repo()`): chi usa i bank (ICH-242, 243, 246, 253) passa la stessa porta. L'evento `bank` non scrive mai il remote né gli URL; con `@ ? # ;` nell'identità slug e identità vanno come `[REDACTED]`.
- **Evento `config`:** chiavi applicate solo per nome (mai valori), segreti come `set`/`unset`. Se `repo()` o `root()` rifiutano vale l'ultima radice nota, altrimenti `no_root`.
- **Loop in pausa** (`loop/STOP` dal 2026-11-17 08:00): l'utente lavora in modo interattivo.
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic. Chiave: `HINDSIGHT_ANTHROPIC_API_KEY` nella shell, mai `ANTHROPIC_API_KEY`; la mod la leggerà da `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui (`PLAYBOOK.md` §1). Prove dal vivo della mod sulla VPS o sulla macchina Linux locale, mai sul PC Windows.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo 4 file: i due di `benchmark/` (Trinity `75c67ef`) e `hindsight-ensure-up.sh` con il suo test (Trinity `aaf567f`). Da M2 vale la clean room.

## Prossimo passo

1. **Avvio:** `git pull` su `master`. Il loop resta in pausa.
2. **Prossima issue:** scegli tra ICH-243 (failcheck) e ICH-242 (knowledge page), sbloccate da ICH-238; in modo interattivo `/trinity:issue-cycle loop master ICH-NNN`. Prima, una decisione su ICH-544 se vuoi chiuderla presto.
3. **Quando l'utente finisce:** `loop-start`.
4. **Fine della sessione:** riscrivi questo file, commit e push.

## In attesa dell'utente, fuori dalle PR

- **PC Windows:** cancellare `~/.claude/settings.json.bak`; prima del prossimo `git pull` copiare `CLAUDE_FABLE.md` fuori dal repo (il pull lo cancella, `ca5ff15`) e rimetterlo dopo.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures.
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere (proposta nelle Note di `spec/ui/spec.md`).

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **`issue-cycle` in questo repo:** il branch è il `branchName` di Linear, non `improvments/ICH-NNN-<modello>`; ai reviewer va detto in modo esplicito branch, PR e SHA, perché la regola `/<issue-id>-<model>` non lo trova. Nei worktree di review copia anche i tipi della mod.
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. Prima di pubblicare, review con `gpt-bridge:reviewer`, poi un controllo delle correzioni con lo stesso reviewer (`SendMessage`); ogni finding va controllato sulle fonti prima di correggere.
- **ADR 0001:** un difetto del legacy si corregge solo con un'ADR approvata dall'utente, anche se sembra un bug evidente.
- **Riga «Interattivo»:** il loop non prende le issue che la portano (`LOOP.md` §4, `loop/prompt.md` §3).
- **Mod e caricatore:** `$` va solo a funzioni dichiarate al livello alto del modulo di hook, nella forma `$.noun.event(...)`; dentro una freccia passata a `serial` va bene; import senza `.ts` (`memory/reference_api-mod-verificate.md`).
- **`pluginConfigs`:** un valore fuori dalle `options` del manifest arriva a `register` come default del manifest; una chiave senza campo nel manifest arriva invariata.
- **Test della mod:** un hook del `$` finto che lancia viene saltato e la mod riceve un errore senza il messaggio originale: un codice come `ENOENT` si prova nel core con `bun test`.
- **Client Hindsight:** niente parametri di percorso né query, i percorsi con `{…}` non compilano; la prima area che li usa li aggiunge in `callHindsight`, non chiama `fetchWithin` a mano. I test di tipo stanno in `tests/typecheck/` (li legge `tsc`, non `bun`).
- **Tipi della mod:** `hindsight-mod/.claude-plugin/types/` è ignorato da git. Un worktree nuovo non lo ha: copialo dal checkout di `master`.
- **Liste in `/config`:** stringhe con valori separati da virgola, mai `multiple: true` (`/config` non mostra quei campi).
- **Sessioni annidate:** Claude Code con la mod si avvia solo con `.claude/skills/verify/avvia.sh` (niente Trinity, niente MCP, legacy spento). Mai `claude --plugin-dir` a mano, mai `--safe-mode` (spegne anche la mod). Nella REPL: un comando `tmux -L hsverify …` per chiamata, senza niente davanti (regola `allow` in `.claude/settings.json`).
- **Ciclo di ogni issue:** branch `miboscol/ich-NNN-…` (il `branchName` di Linear), con il loop `improvments/ICH-NNN-<modello>`; worktree in `.claude/worktrees/<prefisso>+<nome>`; PR con `Fixes ICH-NNN`; merge solo dell'utente; dopo il merge `git pull`, `git worktree remove`, `git branch -d`. Unisci `master` nel branch prima che l'utente faccia il merge, mai mentre lo fa: un push dopo il merge ricrea il branch remoto.
- **Chiusura delle issue:** solo con il merge di una PR con `Fixes`; a mano solo su decisione dell'utente, con un commento (`docs/agents/issue-tracker.md`).
- **Subagenti `gpt-bridge:*`:** servono LiteLLM attivo e `CLAUDE_CODE_AUTO_MODE_SERVER=0`. La unit `litellm` è `disabled`: dopo un riavvio della VPS va riaccesa con `systemctl --user start litellm`.
- **Istruzioni `mcp__hindsight__*` in Trinity:** non cambiarle prima del passaggio dei tool (ADR 0004).
- **`PLAYBOOK.md` è CRLF** in ogni riga; ADR, spec e memorie sono LF.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID; il CLI scrive una riga `[linear]` su stderr: per `JSON.parse` usa `2>/dev/null`. Vale `docs/agents/issue-tracker.md`.
- **Sostituzioni in JavaScript:** in `String.replace` con una stringa, `` $` `` e `$'` sono segnaposti: usa una funzione come secondo argomento.
- **zsh:** una variabile con spazi non si divide in parole; `====` all'inizio di una parola è un'espansione (usa `'----'`); un glob senza corrispondenze ferma il comando (usa `bash -c` con `nullglob`).
- **Loop:** dalle 07 alle 14 (ora italiana) anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. Log: `~/.local/state/hindsight-mod-loop/esiti.log`.
- **Cancellazioni e push forzati:** Blast Radius mette in coda l'intero comando se contiene `rm -r`, `rm -f` o `--force`, tranne le cancellazioni sotto `~/.claude/tmp/` e in `.review-tmp/` dei worktree di review. Non aggirarlo, e non mettere `rm` nei comandi composti.
- **Worktree:** mai `git worktree prune`. `git worktree remove` cancella anche i file ignorati del worktree: guardali prima.
- **File da non committare:** `*.bak`, `fixtures/redact.local.json`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`.
- **Lingue:** commit, documenti, issue e spec Linear in italiano; prompt dei modelli in inglese.

## Ultima sessione (2026-11-19, interattiva-20261119-ich238)

- ICH-238 con `issue-cycle loop`: PR #19 (merge `041e3d4`), semplificazione 0 fix, verifica dal vivo PASS, 3 round Fable + GPT con 8 commit di fix (credenziali nel log, un `repo()` per evento, evento `bank` sul cambio, radici di volume Windows e UNC).
- Residui in ICH-544 (`MEDIUM`) e ICH-545 (`LOW`); worktree e branch di ICH-238 rimossi.
- Memoria aggiornata: `$.session.repo()` in un worktree senza `origin` dà la radice del working tree principale.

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
7. Solo nelle sessioni interattive: `retain` in Hindsight di decisioni, fatti verificati e lavoro aperto della sessione non ancora salvati (`CLAUDE.md`, «Memoria Hindsight»). Il loop salta questo passo.
8. Commit diretto su `master` (`docs: ripresa dopo la sessione <nome>`) e push: questo file non passa da PR.
