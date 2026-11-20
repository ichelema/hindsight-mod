# Ripresa del lavoro — Memory Mod `hindsight-mod`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-11-20 · Sessione: interattiva-20261120-ich243 · Milestone corrente: **M2 — Foundation**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`. **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Done su `master`:** ICH-235 (PR #15), ICH-236 (PR #16), ICH-239 (PR #17), ICH-237 (PR #18, config effettiva in `src/core/config.ts`), ICH-238 (PR #19, bank in `src/core/banks.ts`), ICH-242 (PR #20, knowledge page in `src/core/knowledge-page.ts`, merge `1d31a5b`), ICH-544 (PR #21, ADR 0029: nomi `.` e `..` rifiutati, merge `e26afbd`), ICH-243 con ICH-564 e ICH-565 (PR #22, failcheck in shadow in `src/core/failcheck.ts`, ADR 0030, merge `3433f64`).
- **Ticket liberi:** ICH-240 (stato di sessione in `$.store`: sblocca ICH-244, ICH-265 e ICH-266), ICH-499 (shadow della knowledge page sulla VPS, «Interattivo»), ICH-504, ICH-526; bug: ICH-543 (`session.end` in coda dietro un gestore lento), ICH-545 (falsi positivi della redazione dell'evento `bank`), ICH-546 (il log perde un evento che porta il file oltre 4 MiB), ICH-547 (basso, salto indietro dell'orologio nell'attesa della knowledge page), ICH-555 (basso, `.` e `..` nel punto che costruisce l'URL: serve una tua decisione prima di export, import e promote, ADR 0001). ICH-244 (avviso del failcheck nella fascia) aspetta ICH-240; ICH-245 aspetta ICH-244; ICH-246 aspetta ICH-526; ICH-253 aspetta ICH-252; ICH-265 e ICH-266 aspettano ICH-240.
- **Gestori della mod in serie** (`hooks/register.ts`, `serial`): una chiamata `$` lenta ritarda anche gli eventi dopo; ICH-543 ne tratta il caso di `session.end`.
- **Bank (ICH-238):** `resolveBanks` è puro e si chiama a ogni evento con la porta `oneRepo` dell'evento (un solo `$.session.repo()`): chi usa i bank (ICH-246, 253) passa la stessa porta, come fanno la knowledge page e il failcheck. L'evento `bank` non scrive mai il remote né gli URL; con `@ ? # ;` nell'identità slug e identità vanno come `[REDACTED]`. I nomi `.` e `..` non arrivano all'URL (ADR 0029): nella config sono `invalid` (`dotSegment` in `config.ts`), uno slug così ripiega sulla cartella, una cartella così porta `auto` al core. `bankUrl` e `callHindsight` non controllano da soli (ICH-555).
- **Knowledge page (ICH-242):** gestore `classic.SessionStart`; `next(e)` parte subito, in coda `serial` vanno solo `ensure` e la scrittura dell'evento, l'attesa del server sta fuori. `classic.SessionStart` arriva prima di `session.start`: `ensure` apre una sessione solo con un id nuovo, anche a `session.start`. `serial` restituisce l'esito del lavoro in coda. `callHindsight` ha `params` e `query` tipizzati dal contratto (liste come chiave ripetuta).
- **Failcheck (ICH-243):** `prompt.submit` lancia `failcheckOn` senza `await`: solo `origin.kind` `composer` senza `isMeta`, con `terminal` o `desktop` in `$.session.surfaces()`, un controllo in volo per sessione, config del prompt presa prima delle attese. Vale il §7.3 (ICH-564): un'operazione nata prima della finestra non si segnala anche con un retry recente. `failcheck_page_limit` oltre 100 è `invalid` (ADR 0030). Nel testo dell'evento il bank con un segreto è `[REDACTED]` e l'errore passa da `redact` prima del taglio: ICH-244 deve costruire a parte il testo della fascia.
- **Evento `config`:** chiavi applicate solo per nome (mai valori), segreti come `set`/`unset`. Se `repo()` o `root()` rifiutano vale l'ultima radice nota, altrimenti `no_root`.
- **Da provare dal vivo:** reload di `/config` che rilancia `classic.SessionStart` (blocco due volte?); campo `type: number` di `/config`; parser URL di `$.http.fetch` con `.` e `..` (ADR 0029, non provato); origine dei prompt scritti in Claude Code Desktop (`composer`?), da provare prima di ICH-244. Visto dal vivo: `/cost` (comando locale) non avvia il failcheck.
- **Loop in pausa** (`loop/STOP` dal 2026-11-17 08:00): l'utente lavora in modo interattivo.
- **Modelli (ADR 0014 e 0015):** gate `gpt-5.6-luna` + Jev 0.49; filtro `claude-haiku-5-5` via API Anthropic. Chiave: `HINDSIGHT_ANTHROPIC_API_KEY` nella shell, mai `ANTHROPIC_API_KEY`; la mod la leggerà da `/config`.
- **Solo VPS:** spike, misure e benchmark si fanno qui (`PLAYBOOK.md` §1). Prove dal vivo della mod sulla VPS o sulla macchina Linux locale, mai sul PC Windows.
- **Legacy congelato:** prima di leggerlo, `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/` deve mostrare solo 4 file: i due di `benchmark/` (Trinity `75c67ef`) e `hindsight-ensure-up.sh` con il suo test (Trinity `aaf567f`). Da M2 vale la clean room.

## Prossimo passo

1. **Avvio:** `git pull` su `master`. Il loop resta in pausa.
2. **Prossima issue:** ICH-240 (stato di sessione in `$.store`), senza blocchi: sblocca ICH-244 e quindi il failcheck `live`. Dopo il merge di una issue la sessione si chiude: la issue dopo parte in una sessione nuova, dalla creazione del worktree (`/trinity:workflow:1_create-worktree master ICH-240 opus`, lo lancia l'utente). Non proporre `/trinity:issue-cycle` come passo successivo.
3. **Quando l'utente finisce:** `loop-start`.
4. **Fine della sessione:** riscrivi questo file, commit e push.

## In attesa dell'utente, fuori dalle PR

- **PC Windows:** cancellare `~/.claude/settings.json.bak`; prima del prossimo `git pull` copiare `CLAUDE_FABLE.md` fuori dal repo (il pull lo cancella, `ca5ff15`) e rimetterlo dopo.
- **Valori aziendali:** `fixtures/redact.local.json` sta solo sulla VPS, fuori da git: copialo sul PC se serve rigenerare i fixtures.
- **Catalogo delle chiavi:** con la mod in uso l'utente valuterà quali delle 60 chiavi togliere (proposta nelle Note di `spec/ui/spec.md`).

## Attenzione

- **Decisioni dell'utente:** comportamenti e scelte, una domanda alla volta, in testo, con la raccomandazione; mai liste di funzioni né blocchi di `AskUserQuestion` (`memory/feedback_decisioni-utente.md`).
- **`issue-cycle` in questo repo:** il branch è il `branchName` di Linear, non `improvments/ICH-NNN-<modello>`; ai reviewer va detto in modo esplicito branch, PR e SHA, perché la regola `/<issue-id>-<model>` non lo trova. Nei worktree di review copia anche i tipi della mod. Con `loop` il report dei reviewer arriva come messaggio del subagente; il reviewer GPT non lancia `mise run test-mod` (riscrive i tipi) ma ne esegue le quattro fasi a mano. Il comando e i suoi step (`/trinity:workflow:*`) hanno `disable-model-invocation`: li avvia solo l'utente. L'agente scrive il comando e si ferma, non rifà il ciclo a mano.
- **Skill di Matt:** `/trinity:to-spec` e `/trinity:to-tickets` le lancia solo l'utente. Prima di pubblicare, review con `gpt-bridge:reviewer`, poi un controllo delle correzioni con lo stesso reviewer (`SendMessage`); ogni finding va controllato sulle fonti prima di correggere.
- **ADR 0001:** un difetto del legacy si corregge solo con un'ADR approvata dall'utente, anche se sembra un bug evidente.
- **Riga «Interattivo»:** il loop non prende le issue che la portano (`LOOP.md` §4, `loop/prompt.md` §3).
- **Mod e caricatore:** `$` va solo a funzioni dichiarate al livello alto del modulo di hook, nella forma `$.noun.event(...)`; dentro una freccia passata a `serial` va bene; import senza `.ts` (`memory/reference_api-mod-verificate.md`).
- **`pluginConfigs`:** un valore fuori dalle `options` del manifest arriva a `register` come default del manifest; una chiave senza campo nel manifest arriva invariata.
- **Test della mod e orologio:** nessuno risponde a `clock.sleep` in `claude plugin test`: fingilo, o la gara di `fetchWithin` finisce subito in timeout; per `setTimeout` serve `declare const setTimeout`. Un hook del `$` finto che lancia viene saltato e la mod riceve un errore senza il messaggio originale: un codice come `ENOENT` si prova nel core con `bun test`.
- **Client Hindsight:** `callHindsight` porta `params` e `query` tipizzati dal contratto (ICH-242): un'area nuova usa quelli, non chiama `fetchWithin` a mano. I test di tipo stanno in `tests/typecheck/` (li legge `tsc`, non `bun`).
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

## Ultima sessione (2026-11-20, interattiva-20261120-ich243)

- ICH-243 con `/trinity:issue-cycle loop`: PR #22 (merge `3433f64`), semplificazione 3 fix (`91992db`), verifica dal vivo PASS (REPL in tmux e `claude -p`, server finto), review Fable + GPT in 3 round con 13 fix (da `9340cb6` a `0116b8b`). Round 2 di Fable fermato dal limite d'uso, ripreso nel round 3.
- Decisioni dell'utente nella stessa PR: ICH-564 (vale il §7.3, `d4002ef`) e ICH-565 (pagina al massimo 100, ADR 0030, `e045805`); i due commit non sono passati da una review.
- Scarti motivati della review: slug del remote nel percorso dell'URL (fondamenta §7, serve un'ADR), attesa del log in coda `serial` (ICH-543), nessun evento dopo `session_end`.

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
