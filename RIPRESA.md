# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-11-21 · Sessione: interattiva-20261121-ich579 · Milestone corrente: **M2 — Foundation**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Done su `master`:** ICH-235 (PR #15), ICH-236 (PR #16), ICH-239 (PR #17), ICH-237 (PR #18, config effettiva in `src/core/config.ts`), ICH-238 (PR #19, bank in `src/core/banks.ts`), ICH-242 (PR #20, knowledge page in `src/core/knowledge-page.ts`, merge `1d31a5b`), ICH-544 (PR #21, ADR 0029: nomi `.` e `..` rifiutati, merge `e26afbd`), ICH-243 con ICH-564 e ICH-565 (PR #22, failcheck in shadow in `src/core/failcheck.ts`, ADR 0030, merge `3433f64`), ICH-240 (PR #23, stato di sessione in `src/core/session-state.ts`, merge `2e16fa7`), ICH-241 (PR #24, battito e sessioni morte, merge `ab323a4`), ICH-578 (PR #25, battito anche dagli eventi, merge `213123e`), ICH-579 (PR #26, stato lasciato sigillato dopo `/clear` e al reload, merge `a057964`).
- **Ticket liberi:** ICH-244 (avviso del failcheck nella fascia), ICH-265, ICH-266, ICH-499 («Interattivo»), ICH-504, ICH-526; bug: ICH-543, ICH-545, ICH-546, ICH-547 (basso), ICH-555 (basso, serve una tua decisione, ADR 0001), e dalla review di ICH-240: ICH-570 (errori della pulizia senza sessione corrente fuori dal log), ICH-571 (budget di `session.end` con molte chiavi, da misurare), ICH-572 (reload senza superfici non legge la scheda), ICH-573 (`startedAt` senza scheda dall'ora dell'evento). ICH-245 aspetta ICH-244; ICH-246 aspetta ICH-526; ICH-252 aspetta ICH-251; ICH-253 aspetta ICH-252.
- **Stato di sessione (ICH-240):** chiavi `s:<id>:`, scheda `meta` = `{ startedAt, seenAt, root }` riservata e scritta per prima; `bornState` (core, `SessionPort.surfaces`) crea lo stato solo con superfici e fuori dai turni dei subagenti, che leggono soltanto la scheda; `claude -p` non tocca lo store. `SessionState` ha `set`, `delete` e `close`, con una coda per chiave in cui la `set` entra prima di aspettare la scheda; niente `get` né aggiornamento atomico (lo aggiungerà chi conta, ICH-252). `session.end` chiude solo `e.sessionId`, con flush del log e pulizia dello store in parallelo; un `turn.complete` dopo `session.end` non riapre (`ended`). Errori dello store nel log come `store_error`.
- **Battito e sessioni morte (ICH-241):** `heartbeat` riscrive `seenAt` ogni 60 s nella coda di `meta`; dopo un reload riparte al primo evento, con un battito subito. La ricerca (`sweeper`, una al minuto, senza `await` e fuori da `serial`) cancella le sessioni senza battito da oltre 10 minuti e le orfane, mai la corrente né le chiavi senza `s:`. Alla nascita la scheda dello stesso id senza battito vale come morta (`claude --resume` dopo un crash); con una `delete` rifiutata niente stato e nuovo tentativo all'evento dopo. `lostReporter` passa a `recordLostQuestions` (vuota fino a ICH-264) una volta per morte di un id. `store_sweep` solo se la ricerca pulisce o cancella qualcosa. Da ICH-578 anche `prompt.submit` e `turn.complete` del loop principale battono, senza `await`, se l'ultimo `seenAt` accettato dallo store (`beaten`) ha più di 60 s; il confronto sta nella coda di `meta` e i suoi rifiuti non vanno nel log. Limite noto (spec §9): con l'intervallo chiuso, più di 10 minuti senza eventi del loop principale, anche in un turno lungo, valgono come morte. Da ICH-579 lo stato che la mod lascia (id nuovo dopo `/clear`, reload) passa da `retire` → `seal()` (niente scritture nuove, nessuna cancellazione) e va nella mappa `sealed`; `session.end` di quell'id senza sessione corrente aspetta le scritture in volo al massimo 1 s (`SEALED_WAIT_MS`), poi `clearSession`. Non coperto: dopo un reload e la riapertura dello stesso id, `session.end` (ramo con sessione corrente) non aspetta `sealed`.
- **Gestori della mod in serie** (`hooks/register.ts`, `serial`): una chiamata `$` lenta ritarda anche gli eventi dopo; ICH-543 ne tratta il caso di `session.end`.
- **Bank (ICH-238):** `resolveBanks` è puro e si chiama a ogni evento con la porta `oneRepo` dell'evento (un solo `$.session.repo()`): chi usa i bank (ICH-246, 253) passa la stessa porta, come fanno la knowledge page e il failcheck. L'evento `bank` non scrive mai il remote né gli URL; con `@ ? # ;` nell'identità slug e identità vanno come `[REDACTED]`. I nomi `.` e `..` non arrivano all'URL (ADR 0029): nella config sono `invalid` (`dotSegment` in `config.ts`), uno slug così ripiega sulla cartella, una cartella così porta `auto` al core. `bankUrl` e `callHindsight` non controllano da soli (ICH-555).
- **Knowledge page (ICH-242):** gestore `classic.SessionStart`; `next(e)` parte subito, in coda `serial` vanno solo `ensure` e la scrittura dell'evento, l'attesa del server sta fuori. `classic.SessionStart` arriva prima di `session.start`: `ensure` apre una sessione solo con un id nuovo, anche a `session.start`. `serial` restituisce l'esito del lavoro in coda. `callHindsight` ha `params` e `query` tipizzati dal contratto (liste come chiave ripetuta).
- **Failcheck (ICH-243):** `prompt.submit` lancia `failcheckOn` senza `await`: solo `origin.kind` `composer` senza `isMeta`, con `terminal` o `desktop` in `$.session.surfaces()`, un controllo in volo per sessione, config del prompt presa prima delle attese. Vale il §7.3 (ICH-564): un'operazione nata prima della finestra non si segnala anche con un retry recente. `failcheck_page_limit` oltre 100 è `invalid` (ADR 0030). Nel testo dell'evento il bank con un segreto è `[REDACTED]` e l'errore passa da `redact` prima del taglio: ICH-244 deve costruire a parte il testo della fascia.
- **Evento `config`:** chiavi applicate solo per nome (mai valori), segreti come `set`/`unset`. Se `repo()` o `root()` rifiutano vale l'ultima radice nota, altrimenti `no_root`.
- **Da provare dal vivo:** reload di `/config` che rilancia `classic.SessionStart` (blocco due volte?); campo `type: number` di `/config`; parser URL di `$.http.fetch` con `.` e `..` (ADR 0029, non provato); origine dei prompt scritti in Claude Code Desktop (`composer`?), da provare prima di ICH-244; i percorsi di ICH-240 cambiati dalla review (`session.end` per id, nascita tardiva, riallineamento del log) dopo il merge; di ICH-241 il reload e `claude --resume` con lo stesso id. Visto dal vivo: `/cost` (comando locale) non avvia il failcheck; `$.clock.every` batte ogni 60 s per tutta la sessione, anche ferma (2.1.330, ICH-578).
- **Loop in pausa** (`loop/STOP` dal 2026-11-17 08:00): l'utente lavora in modo interattivo.
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic. Chiave: `HINDSIGHT_ANTHROPIC_API_KEY` nella shell, mai `ANTHROPIC_API_KEY`; la mod la leggerà da `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui (`PLAYBOOK.md` §1). Prove dal vivo della mod sulla VPS o sulla macchina Linux locale, mai sul PC Windows.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo 4 file: i due di `benchmark/` (Trinity `75c67ef`) e `hindsight-ensure-up.sh` con il suo test (Trinity `aaf567f`). Da M2 vale la clean room.

## Prossimo passo

1. **Avvio:** `git pull` su `master`. Il loop resta in pausa.
2. **Prossima issue:** ICH-244, dopo la prova dal vivo dell'origine dei prompt di Claude Code Desktop (la fa l'utente); altrimenti ICH-543 (`session.end` in coda dietro un gestore lento: da ICH-579 `end` può aspettare anche fino a 1 s le scritture di una sessione lasciata). Dopo il merge di una issue la sessione si chiude: la issue dopo parte in una sessione nuova, dalla creazione del worktree (`/trinity:workflow:1_create-worktree master ICH-NNN opus`, lo lancia l'utente). Non proporre `/trinity:issue-cycle` come passo successivo.
3. **Quando l'utente finisce:** `loop-start`.
4. **Fine della sessione:** riscrivi questo file, commit e push.

## In attesa dell'utente, fuori dalle PR

- **PC Windows:** cancellare `~/.claude/settings.json.bak`; prima del prossimo `git pull` copiare `CLAUDE_FABLE.md` fuori dal repo (il pull lo cancella, `ca5ff15`) e rimetterlo dopo.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures.
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere (proposta nelle Note di `spec/ui/spec.md`).

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **`issue-cycle` in questo repo:** il branch segue la regola standard dei command (decisione dell'utente del 2026-11-21): i command trovano da soli worktree e branch. Nei worktree di review copia anche i tipi della mod. Con `loop` il report dei reviewer arriva come messaggio del subagente; il reviewer GPT non lancia `mise run test-mod` (riscrive i tipi) ma ne esegue le quattro fasi a mano. Il comando e i suoi step (`/trinity:workflow:*`) hanno `disable-model-invocation`: li avvia solo l'utente. L'agente scrive il comando e si ferma, non rifà il ciclo a mano.
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. Prima di pubblicare, review con `gpt-bridge:reviewer`, poi un controllo delle correzioni con lo stesso reviewer (`SendMessage`); ogni finding va controllato sulle fonti prima di correggere.
- **ADR 0001:** un difetto del legacy si corregge solo con un'ADR approvata dall'utente, anche se sembra un bug evidente.
- **Riga «Interattivo»:** il loop non prende le issue che la portano (`LOOP.md` §4, `loop/prompt.md` §3).
- **Mod e caricatore:** `$` va solo a funzioni dichiarate al livello alto del modulo di hook, nella forma `$.noun.event(...)`; dentro una freccia passata a `serial` va bene; import senza `.ts` (`memory/reference_api-mod-verificate.md`).
- **`pluginConfigs`:** un valore fuori dalle `options` del manifest arriva a `register` come default del manifest; una chiave senza campo nel manifest arriva invariata.
- **Test della mod e orologio:** nessuno risponde a `clock.sleep` in `claude plugin test`: fingilo, o la gara di `fetchWithin` finisce subito in timeout; per `setTimeout` serve `declare const setTimeout`. Un hook del `$` finto che lancia viene saltato e la mod riceve un errore senza il messaggio originale: un codice come `ENOENT` si prova nel core con `bun test`. Due `on()` sullo stesso evento fanno fallire il caricamento («registered twice»); con `fakeFs` il timer del log scatta subito, quindi un test sull'ordine dei flush usa un `fs` finto senza `clock.after`. Il kit non ricarica la mod dentro un test (un reload a metà sessione si prova nel core); una `set` in volo si trattiene con `holdingStore` di `tests/mod/hooks.test.ts`.
- **Sessione dentro un worktree (`EnterWorktree`):** Claude Code rifiuta i comandi Bash composti che non sa ricondurre al worktree (heredoc lunghi, `git` dopo `sed` o `cp`): per i file usa Edit e Write, per git comandi semplici e separati. `mise run test-mod` va lanciato con `mise -C <wt-path>`: dal checkout principale prova `master`. Un `clock.every` finto nei test della mod deve trattenere il periodo, altrimenti il battito scatta in ciclo.
- **Worktree di review con `EnterWorktree`:** la sessione isolata nel worktree di implementazione non può creare né rimuovere altri worktree: esci con `ExitWorktree` `keep`, gestiscili dal checkout principale e rientra. Dopo una ripresa della sessione i reviewer possono trovare Bash bloccato: falli ripartire con `SendMessage`.
- **Client Hindsight:** `callHindsight` porta `params` e `query` tipizzati dal contratto (ICH-242): un'area nuova usa quelli, non chiama `fetchWithin` a mano. I test di tipo stanno in `tests/typecheck/` (li legge `tsc`, non `bun`).
- **Tipi della mod:** `hindsight-mod/.claude-plugin/types/` è ignorato da git. Un worktree nuovo non lo ha: copialo dal checkout di `master`.
- **Liste in `/config`:** stringhe con valori separati da virgola, mai `multiple: true` (`/config` non mostra quei campi).
- **Sessioni annidate:** Claude Code con la mod si avvia solo con `.claude/skills/verify/avvia.sh` (niente Trinity, niente MCP, legacy spento). Mai `claude --plugin-dir` a mano, mai `--safe-mode` (spegne anche la mod). Nella REPL: un comando `tmux -L hsverify …` per chiamata, senza niente davanti (regola `allow` in `.claude/settings.json`). Con `--plugin-dir` ogni modifica a un file della mod la ricarica nella sessione aperta: durante una misura dal vivo non toccare `hindsight-mod/` (`mise run test-mod` non ricarica).
- **Ciclo di ogni issue:** branch `<prefisso>/ICH-NNN-<modello>` (prefisso `bug` o `improvments`, scelto da `/trinity:workflow:1_create-worktree`), anche nelle sessioni interattive come nel loop; worktree in `.claude/worktrees/<prefisso>+ICH-NNN-<modello>`; PR con `Fixes ICH-NNN`; merge solo dell'utente; dopo il merge `git pull`, `git worktree remove`, `git branch -d`. Unisci `master` nel branch prima che l'utente faccia il merge, mai mentre lo fa: un push dopo il merge ricrea il branch remoto.
- **Chiusura delle issue:** solo con il merge di una PR con `Fixes`; a mano solo su decisione dell'utente, con un commento (`docs/agents/issue-tracker.md`).
- **Subagenti `gpt-bridge:*`:** servono LiteLLM attivo e `CLAUDE_CODE_AUTO_MODE_SERVER=0`. La unit `litellm` è `disabled`: dopo un riavvio della VPS va riaccesa con `systemctl --user start litellm`.
- **Istruzioni `mcp__hindsight__*` in Trinity:** non cambiarle prima del passaggio dei tool (ADR 0004).
- **`PLAYBOOK.md` è CRLF** in ogni riga; ADR, spec e memorie sono LF.
- **Linear:** body lunghi con `--variables @file.json`; nelle mutation l'`id` UUID; il CLI scrive una riga `[linear]` su stderr: per `JSON.parse` usa `2>/dev/null`. Vale `docs/agents/issue-tracker.md`.
- **Sostituzioni in JavaScript:** in `String.replace` con una stringa, `` $` `` e `$'` sono segnaposti: usa una funzione come secondo argomento.
- **zsh:** una variabile con spazi non si divide in parole; `====` all'inizio di una parola è un'espansione (usa `'----'`); un glob senza corrispondenze ferma il comando (usa `bash -c` con `nullglob`).
- **Loop:** dalle 07 alle 14 (ora italiana) anche il loop riscrive questo file e lavora su `master`; quando l'utente lavora, `loop-pausa`. Log: `~/.local/state/hindsight-mod-loop/esiti.log`.
- **Cancellazioni e push forzati:** Blast Radius mette in coda l'intero comando se contiene `rm -r`, `rm -f` o `--force`, tranne le cancellazioni sotto `~/.claude/tmp/` e in `.review-tmp/` dei worktree di review. Non aggirarlo, e non mettere `rm` nei comandi composti. Il percorso va scritto per esteso: con `rm -r "$R/.review-tmp"` Blast Radius non espande la variabile e mette il comando in coda.
- **Worktree:** mai `git worktree prune`. `git worktree remove` cancella anche i file ignorati del worktree: guardali prima.
- **File da non committare:** `*.bak`, `fixtures/redact.local.json`, i documenti sulle mod, `.claude/worktrees/`, `loop/STOP`.
- **Lingue:** commit, documenti, issue e spec Linear in italiano; prompt dei modelli in inglese.

## Ultima sessione (2026-11-21, interattiva-20261121-ich579)

- ICH-579: `seal()` dello stato lasciato dopo `/clear`, `session.end` che aspetta le scritture in volo (PR #26, `8cf1ddb`, spec `a7f35a4`); semplificazione: nessuna.
- Review indipendente `hard`: 4 finding `LOW` `PLAUSIBLE`, tutti corretti su richiesta dell'utente (`56ea333` voce di `sealed` tolta a fine `seal`, `b9b989e` anche al reload, `5ca3ec4` attesa massima 1 s, `da75747` test del battito del timer); merge dell'utente `a057964`.
- Rimossi i worktree `review+ICH-579-opus` e `bug+ICH-579-opus` e il branch `bug/ICH-579-opus`.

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
