---
name: api-mod-verificate
description: API delle mod Claude Code verificate: $.model.complete/classify/fork, $.http, $.store, $.fs, $.env, fascia AbovePrompt e pannelli, comandi, session.start/end, hook classic.*
metadata:
  type: reference
---

# API delle mod (verificate)

Tipi: `<mod>/.claude-plugin/types/claude-code/index.d.ts` (generati dal motore; esempio in
`~/.claude/mods/jev-skill-suggestion/`). I tipi installati prevalgono sulla doc. Le mod si
caricano da `~/.claude/mods` (`CLAUDE_CODE_PLUGIN_DIRS` in `~/.claude/settings.json`) all'avvio;
**reload senza riavvio** (doc 2.1.290, 2026-10-09): `/reload-plugins` ricarica le mod installate,
`claude --plugin-dir <dir>` ricarica il modulo hook al salvataggio. Non verificato: se il reload al salvataggio vale
anche per `CLAUDE_CODE_PLUGIN_DIRS` (la prova di ICH-503 qui sotto riguarda l'aggiunta di una mod, non il
ricaricamento dei file di una mod già caricata). **Una mod aggiunta a `~/.claude/mods` parte
anche nelle sessioni già aperte** (2.1.352, VPS, 2026-12-18, ICH-503): un minuto dopo `mise run install-memory-mod`
`hindsight-mod` ha scritto `session_start`, `config` e `bank` in 4 sessioni aperte prima dell'installazione, compresa
quella che l'aveva installata. Installare la mod vuol dire accenderla subito ovunque: prima scegli le options. Struttura minima: `.claude-plugin/plugin.json`,
`hooks/hooks.json` (`{"modules": ["./register.ts"]}`), `hooks/register.ts` (`.tsx` per JSX, con `h`
e `Fragment` globali). Claude Code scrive i tipi solo per le mod installate, non per quelle caricate
con `--plugin-dir`: per `tsc` vanno copiati da una mod installata (spike ICH-191, 2.1.308).

| API | Fatti |
|---|---|
| `$.model.complete({model, prompt, system?, maxTokens?, effort?, timeoutMs?})` | Usa client e OAuth della sessione. Alias `haiku` o id completo `claude-haiku-5-5`. **Nessun parametro per lo schema JSON**: lo schema va nel prompt come testo. Risultato `{isAnswered, text, usage}` oppure `{isAnswered:false, reason: api-error/empty-reply/aborted}`. `usage` non contiene il nome del modello. Testato: 1200 chiamate, 4 in parallelo, 1 sola interrotta. |
| `$.model.classify(text, labels, {model?})` | Una etichetta fra `labels`; candidato per il filtro del recall. |
| `$.model.fork({prompt})` | Riusa il transcript con il modello **principale**: non serve per Haiku. |
| `$.http.fetch(url, {method, headers, body})` | HTTP dal processo host; raggiunge `127.0.0.1:8888`. Niente `signal` né timeout: limite interno 30000 ms (`aborted: no complete answer within 30000ms`). Un gate lanciato senza `await` a `turn.complete` tiene aperta `claude -p` fino alla sua fine. Il fetch che perde un `Promise.race` resta in volo e `claude -p` lo aspetta: con 2.1.308 `session.end` arriva 30082 ms dopo l'avvio del fetch; con 2.1.301 25,5 s dopo il turno, prima dei 30 s (differenza non spiegata). Recall vero della VPS in `prompt.submit`: p50 775 ms, p95 1462 ms, +14 ms (p50) su un fetch diretto da Bun, 57 query (spike ICH-191, `doc/spike-ich191.md` §4). |
| Budget degli hook | `prompt.submit` 10000 ms (con 2.1.354 sulla VPS `classic.SessionStart` ha 40000 ms, build senza JIT: voce del 2026-12-22; `prompt.submit` non rimisurato). Il budget non scende mentre una chiamata `$` è in volo (fetch, `$.process.run`), anche con un `$.clock.sleep` nello stesso race; scende solo con le attese di `$.clock` da sole (`sleep(800)`: da 9999 a 9198 ms). Quindi `prompt.submit` può aspettare un clic con un ciclo su `$.process.run(['sleep', '0.25'])`: 26,3 s di attesa, budget da 10000 a 9956 (spike ICH-191). |
| `$.store.get/set/delete/keys` | Un file JSON per plugin in `~/.claude/plugins/store/<plugin>_inline-<hash>.json` (caricato con `--plugin-dir`), 4 MiB in tutto. Con 2 e 4 sessioni in parallelo nessuna chiave distinta si perde; il read-modify-write della stessa chiave perde aggiornamenti senza `ifVersion` (2.1.308, quando le operazioni con versione non c'erano; dal vivo con 2.1.337 il compare-and-set regge: voce ICH-654 sotto). File `0600` (umask `022`), cartella `0700`; ogni scrittura riscrive il file intero con un inode nuovo e riporta i permessi a `0600` (spike ICH-191). Costo di una `delete` dal vivo (2.1.330, VPS, ICH-571, `spike/ich-571/`): con lo store piccolo circa 1 ms (200 in serie 214 ms); a 3,9 MiB mediana 6–14 ms, con punte di una sola `delete` di 492 e 910 ms (50 in serie 1015 ms, 200 in serie 4127 ms). Le `delete` in parallelo non aiutano (200 in 5743 ms): lo store le esegue una alla volta. |
| `session.end` | `next.budget.ms` 1499 ms per tutta la catena; 60 KB salvati in `$.store` in 2–6 ms. `reason`: `other` in `-p` e con SIGTERM; `prompt_input_exit` con `/exit` e Ctrl+C; `clear` con `/clear`, e dopo `/clear` arriva un id di sessione nuovo **senza `session.start`**. La coda è salvata in tutti i modi di chiusura provati; non provati la finestra chiusa (SIGHUP) e un crash (spike ICH-191). Dai tipi 2.1.330 (`SessionEndInput`, `budget.remainingMs`; non provato dal vivo, ICH-543): il limite è di orologio per tutta la catena e, a differenza degli altri hook, scorre anche durante le attese `$`; alla scadenza `next.signal` interrompe le chiamate `$` in volo; `$.clock.sleep(ms, { signal })` si annulla con un `AbortController`. Dal vivo 2.1.330 (ICH-571): `next.budget.ms` 1498, ma `next.budget.remainingMs` resta fermo durante le chiamate `$` (1445 prima e dopo 434 ms di `delete`); con 200 `delete` a 3,9 MiB Claude Code taglia lo stesso la catena dopo circa 90, e il codice dopo non gira. Per una scadenza dentro `session.end` serve `$.clock.now()`. |
| `session.start` e cartelle | `e.cwd` = `$.session.root()` = `$.session.cwd()` = cartella di avvio = `CLAUDE_PROJECT_DIR` degli hook classici, anche da una sottocartella del repo (e da lì partono solo i settings di quella sottocartella). `$.session.repo()` dà un oggetto `SessionRepo` con la radice git nel campo `root`, `null` fuori da un repo. I tipi 2.1.309 dicono che `root()` segue anche `/cd`, un cambio di cartella dell'host e lo spostamento in un worktree, non un `cd` nella shell: non è sempre la cartella di avvio (ADR 0005). Nella mod `$.env.get('CLAUDE_PROJECT_DIR')` vale `null` (spike ICH-191). |
| `$.command.register({name, description})` | Crea `/<name>` **senza prefisso** (`/<plugin>:<name>` non esiste); il testo della risposta compare con `<plugin>: ` davanti. Un hook `command.run` che risponde `{text}` senza `next` sostituisce il comando, anche `/exit` (la sessione resta aperta). I tipi: un nome registrato di nuovo sostituisce il precedente (spike ICH-191). **Un nome che è anche il nome breve di una skill di un plugin è rifiutato** (2.1.358, ICH-266, in fondo al file). |
| Fascia `AbovePrompt` (`ui.render`) | **Dai tipi 2.1.330** la fascia chiede un disegno per ogni plugin (`e.plugin`) e `AbovePromptList` impila le righe: `next(e)` è solo la catena della riga della mod, e una mod toglie la riga di un'altra solo con un hook che la nomina (o `"*"`) o con un hook su `AbovePromptList`. I limiti dell'albero contano su tutte le righe, dall'alto. Fino ai tipi 2.1.310 (spike ICH-191) c'era un solo disegno, deciso dall'hook più esterno, con `next(e)` che restituiva le mod più interne. Il `[-]` lo disegna Claude Code. Un numero con il prompt vuoto preme il bottone della fascia con quel tasto, non quelli di un pannello; con due bottoni sullo stesso tasto vince quello disegnato dopo (spike ICH-191, REPL). `hotkey` accetta una cifra o una lettera minuscola; le lettere valgono solo nella fascia con il focus (clic o Ctrl+X Tab) o in un pannello con il focus, mai dal prompt (tipi 2.1.308). Replay usa `r` e `h` nella fascia (`p`, `n`, `c` solo nel suo pannello). Tipi 2.1.310: la fascia esiste solo su `terminal` e `desktop`, non su `vscode` e `mobile`; ha `hasSurvey`, `isWorking`, `maxRows`, `bodyColumns`; un `Input` nella fascia funziona dopo il focus. |
| Fascia dal vivo (ICH-244) | Prova del 2026-11-23 in REPL (tmux a 100 colonne, Claude Code 2.1.330, macchina Linux locale, `failcheck_mode` `live`, server finto). Dai tipi 2.1.330 la fascia chiede una riga per plugin (`e.plugin`) e `AbovePromptList` le impila: la riga della mod sta sopra quella di blast-radius (in fascia sotto le 110 colonne) ed entrambe restano visibili. `Text` con `bold` dà `ESC[1m`; `Text` con `wrap: 'wrap'` in un `Box` largo `bodyColumns` va a capo dentro la fascia. Ctrl+X Tab e poi `c` premono «Chiudi» della mod anche con i tasti `1` e `2` di blast-radius nella fascia. Dopo `/reload-plugins` l'avviso letto dallo store ricompare; la coda di blast-radius invece sparisce (la tiene in memoria). Nei tipi `Text` non ha la prop `key`. |
| Pannelli (`$.ui.open`, `ui.render` di `Pane`) | Pannello chiesto (comando, prompt o bottone della persona dietro l'apertura): collocato a ogni larghezza, in fullscreen `inline` sopra il prompt sotto le 110 colonne e `dock` a destra da 110. Pannello aperto da solo (per esempio a `turn.complete`): da 144 colonne, da 110 per un id chiesto almeno una volta, che Claude Code ricorda in `~/.claude.json` (`pluginPanes.asked`) per tutte le sessioni, finché la persona non chiude il pannello a mano: allora torna a 144 (tipi 2.1.308, `PaneOpenArgs`). La soglia non è configurabile dalla mod. Sotto la soglia aspetta senza disegno (`isPlaced: false`) e viene collocato quando il terminale si allarga. In `-p`: `no-surface` (spike ICH-191, REPL). Tipi 2.1.310: il pannello esiste su ogni superficie; con più pannelli uno è in vista e gli altri sono schede (`UiPane.isShown`); `ui.render` parte per props, larghezza, load e `$.ui.invalidate`, non per un cambio di scheda; `ui.close` ha origine `plugin`, `person` o `unload`; un modulo ricaricato ritrova in `$.ui.panes()` il pannello rimasto aperto (che resti aperto al reload non è provato). |
| Senza UI | In `claude -p`: `session.start` dà `isInteractive: false`, `surface: null`; `$.session.surfaces()` è `[]`. Nella REPL: `isInteractive: true`, `surface: "terminal"`, `surfaces()` = `["terminal"]`. I turni dei subagenti arrivano a `turn.complete` con `agentId` e non generano `session.start` (spike ICH-191). |
| Claude Code Desktop | Prova dell'utente del 2026-11-23 su Desktop Linux (`/usr/bin/claude-desktop`, con dentro Claude Code 2.1.328), prima di ICH-244. `CLAUDE_CODE_PLUGIN_DIRS` nel blocco `env` di `~/.claude/settings.json` carica la mod anche nella scheda Code, con l'id `hindsight-mod@inline`; le options arrivano da `pluginConfigs["hindsight-mod@inline"]`. Un prompt scritto nel composer arriva a `prompt.submit` con `origin.kind` `composer`, senza `isMeta`, e `$.session.surfaces()` contiene `terminal` o `desktop`: il log ha l'evento `failcheck` 0,9 s dopo `session_start`. Desktop tiene le sue sessioni in `~/.config/Claude/claude-code-sessions/…/local_<id>.json`, con l'id della sessione della mod nel campo `cliSessionId`. |
| `turn.complete` e gate | Scatta anche dopo un'interruzione dell'utente (nella prova 42 ms dopo; i tipi: `isAborted`, `reason === 'aborted'`). Un gate lanciato senza `await` non blocca il turno e sopravvive a un turno nuovo e all'interruzione: i gate si sovrappongono e finiscono da soli (spike ICH-191, REPL). Con `editorMode: vim` un solo Esc non interrompe il turno e ne servono due di seguito (dichiarato dall'utente). |
| `$.fs.read/write/list/exists/stat` | `write` crea le cartelle; **nessun delete** (dai tipi 2.1.352 c'è `$.fs.remove`, non provato); **nessun append**: un file per record, come il cronometro di ICH-503; limite 4 MiB. `write` non atomico: sostituisce il contenuto sul posto (documentazione web, `doc/claude-mod/appendice_note_ricerca_EN/03_dollar_api_namespaces.md`). |
| `$.env.get/set(name)` | `set` vale per il processo e i figli avviati dopo (hook, Bash). Nome come stringa letterale. Propagazione agli hook **da verificare** (spike ICH-171). |
| `$.clock.now/every(ms, fn)` | timer; `every` per polling e heartbeat. |
| `$.process.run(argv, {cwd, env, stdin, timeoutMs})` | Lancia un comando senza shell e risolve `{exitCode, stdout, stderr}` con qualunque exit code; rifiuta se il comando non parte o se gira ancora allo scadere (30 s di default, 10 minuti al massimo). Git gira con gli hook del repo spenti (tipi 2.1.310). |
| Elementi per superficie | Tipi 2.1.310: `terminal` ha `Input`, `Select`, `Raster`, `Image`, niente `Svg`; `desktop` e `vscode` hanno `Input` e `Select`; `mobile` non ha `Input` né `Select` (il pannello delle impostazioni di skins lì non si apre). `Input` di una riga o con `rows`, `value`, `onInput`, `onSubmit` (obbligatorio), `submitLabel`, `autoFocus`; nessuna maschera per i segreti. `Text` ha `wrap` (`truncate-end` e gli altri), `Box` ha `flexWrap`. Nel kit di test `$.ui.mount({plugin, surface, component, props})` disegna attraverso gli hook veri e rifiuta un albero che la superficie non sa disegnare. |
| `$.config.list()` e `$.config.set({key, value})` | Tipi 2.1.310: le righe di `/config`, con la chiave `<plugin>.<campo>`; `ConfigRow` ha `key`, `label`, `description`, `kind` (`boolean`, `choice`, `text`, `number`), `value`, `options`, `provider`, `isLocked`, **ma non dice se il campo è `sensitive`**. `ConfigValue` = booleano, stringa, numero o lista di stringhe. `set` dà `{value}` o `{deny}`; che ricarichi la mod come un cambio in `/config` non è provato. |
| `$.ui.log(text, {to})`, `$.ui.toast`, `$.ui.status` | `$.ui.log` aggiunge una riga dim alla conversazione, «not sent to the model»; con `{to: "debug"}` solo nel log di debug; in `-p` arriva come `ui_log` (tipi 2.1.310). `$.ui.status(text)` fissa una riga per mod sotto il prompt, `undefined` la toglie. UI fuori dal contesto del modello. |
| `$.session.messages()` | Righe `{role, text, toolUses[{tool_use_id, tool, input, result, text}], toolResults?[{tool_use_id, text, isError, result}]}`, al massimo le ultime 4096 (tipi 2.1.310). Prova del 2026-10-25 a `turn.complete` (`claude -p`, 2.1.310): una riga per ogni voce user o assistant del file JSONL, nello stesso ordine, ultima risposta compresa; niente allegati, promemoria né record tecnici; una voce di solo pensiero dà una riga assistant con `text` vuoto; il testo del prompt non è strippato (`\n` finale); l'output di Bash sta in `text`, `result.stdout` era vuoto. La forma `{as: 'api'}` unisce i `<system-reminder>` al prompt. A `classic.Stop` il file JSONL non ha ancora l'ultima risposta (37 righe contro 39), e contiene molti record tecnici (`attachment`, `api-request-blob`, `atis-latch`, `queue-operation`): 312 KB per una sessione di un turno. Per questo il retain legge le righe e non il file (spec del retain, ADR 0019). Tipi 2.1.332 (ICH-252): `role` è solo `user` o `assistant`; argomenti `last` (le più recenti), `after` (`uuid` di una riga), `agentId` (la conversazione di un subagente) e `as: 'api'`; con `agentId` illeggibile o `after` sparito la risposta è `{ deny }`. Senza argomenti resta un array di righe. Nel kit l'aggancio finto è `session.messages`. |
| `next.trace` di `prompt.submit` | Dal vivo 2.1.352 (VPS, ICH-503, cronometro di `spike/ich-503/`): dopo `await next(e)` c'è una voce per ogni anello sotto l'hook, il più vicino per primo e `engine` per ultimo, con `plugin`, `tier` (`user` per le mod), `outcome` (`returned`), `ms` (tempo proprio dell'anello, senza i suoi `next()` in volo) e `received` (l'evento ricevuto: il `context` dell'anello dopo una mod mostra ciò che la mod ha aggiunto). `next(e)` si risolve quando il turno è partito: `t1 - t0` è l'attesa del prompt per tutta la catena sotto. Ordine osservato: prima le mod di `--plugin-dir` nell'ordine degli argomenti, poi quelle di `CLAUDE_CODE_PLUGIN_DIRS` in ordine alfabetico (solo quelle con un gestore dell'evento). `jev-skill-suggestion` costa circa 1,3 s per prompt. |
| `claude -p` e mod | Dal vivo 2.1.352 (ICH-503): `origin.kind` è `sdk` (prompt da stdin), quindi una domanda della mod vale `no_ui`; un prompt da stdin che comincia con `/` seguito da testo non è diventato un comando (`command` assente). `--setting-sources project,local` carica comunque le mod di `CLAUDE_CODE_PLUGIN_DIRS` (variabile d'ambiente), anche quella installata in `~/.claude/mods`, con l'id `hindsight-mod@inline`: le sue options arrivano da `--settings <file>` con `pluginConfigs["hindsight-mod@inline"]`. `--append-system-prompt` accorcia la risposta di haiku (da 77 s a 8 s per un prompt reale) senza toccare gli hook. |
| `context` di `prompt.submit` nel transcript | Dal vivo 2.1.352 (ICH-503, REPL): ogni stringa che una mod aggiunge a `context` diventa una voce `attachment` di tipo `hook_additional_context` con `content[]` uguale carattere per carattere; il testo compare anche in `rendered` e nella voce `api-request-blob` della richiesta, quindi 3 copie nel file per turno. Il blocco resta nel contesto dei turni dopo. |
| `on('classic.<Evento>', ($, e, next) => …)` | Hook classici. La catena è [managed settings hooks, hooks delle mod, altri settings hooks]: `next(e)` esegue quelli sotto. `UserPromptSubmit` restituisce `additionalContext` come **array di stringhe**. |

## Tool registrati (tipi 2.1.325, 2026-11-14)

- `$.tool.register({ name, description, inputSchema?, isDeferred? })` → `mcp__<plugin>__<name>`; rifiuta prima di
  `session.start`; nessuna API per togliere un tool; un nome registrato di nuovo si sostituisce; `title`,
  `outputSchema` e `annotations` non esistono in `ToolSpec`.
- Un hook di `tool.call` che risponde `{ result }` prende il posto del core, **dialogo dei permessi compreso**: i tool
  serviti da un hook non chiedono il permesso. `$.tool.check({ tool, input })` dà `{ decision, reason? }` senza dialogo
  e senza il classificatore della modalità auto; `$.ui.ask(domanda, opzioni)` apre il dialogo AskUserQuestion e
  rifiuta in `claude -p`.
- `$.http.fetch` restituisce `headers`, ma `HttpPort` della fondamenta non li passa: la spec dei tool MCP li aggiunge.
- Dai tipi 2.1.325 (letti il 2026-11-15, non ancora provati): un gestore di `command.run` risponde con `{ text, context? }`
  e non avvia un turno; il turno lo avvia `$.prompt.submit({ text })`, che parte quando la sessione è libera.
  `$.process.run(argv, { cwd, env, stdin, timeoutMs })` ha 30 s di default e 10 minuti al massimo, senza shell, con 4 MiB
  per stream. L'evento `tool.call` porta `agentId` (assente nel main loop); `$.tool.check` no.
- Provato il 2026-11-16 con `claude plugin test` 2.1.325 (ICH-235): il caricatore rifiuta il modulo di hook se `$` va a
  una funzione non dichiarata al livello alto del file o se compare in una forma diversa da `$.noun.event(...)`. Quindi
  `$.fs` non si passa come oggetto: l'adapter di una porta è una funzione al livello alto con una freccia per metodo.
  Nei test `clock.after` e il risultato di `session.end` (con `sessionId`) vanno finti. `claude plugin validate` fa un
  suo typecheck senza il `tsconfig.json` della mod: import senza estensione `.ts`, e i `*.spec.ts` di bun danno solo
  avvisi. Un hook senza `.catch` che fallisce viene saltato e l'evento prosegue.
- Provato dal vivo il 2026-11-17 con Claude Code 2.1.326 (ICH-235, esiti nella PR #15): `/config` **non mostra** i
  campi `userConfig` con `multiple: true` (gli altri campi della mod sì), quindi le liste di `/config` sono stringhe con
  valori separati da virgola (piano B di `spec/fondamenta/spec.md` §3, in ICH-237). Il salvataggio di `/config`
  ricarica la mod (`options changed — reloaded`) e `session.start` riparte con lo stesso id. Un subagente non cambia
  `$.session.id()`. La regola `deny` `Read(//Dati/...)` nel `.claude/settings.json` del progetto blocca Read con
  `File is in a directory that is denied by your permission settings`.
- Provato dal vivo il 2026-11-24 con Claude Code 2.1.331 (ICH-246, REPL in tmux con `avvia.sh`): `/config` **non
  svuota** un campo `number` già impostato: con il campo vuoto «Save» risponde «It takes a number» e il valore resta.
  Un campo `number` senza `default` arriva a `register` come stringa vuota `""`, anche nel kit di `claude plugin test`.
  `/config` scrive le options di una mod caricata con `--plugin-dir` in `~/.claude/settings.json`
  (`pluginConfigs["hindsight-mod@inline"]`) anche con `--setting-sources project,local`: prima di una prova salva una
  copia del file e rimettila dopo.
- Provato dal vivo il 2026-12-31 con Claude Code 2.1.358 (ICH-502, VPS): `/config` **non mostra i campi `sensitive`** della
  mod (visto dall'utente per `openai_api_key` e `typesafe_api_key`). Si impostano con `claude plugin configure
  hindsight-mod@inline --values-stdin`, che legge da stdin un oggetto JSON; i campi assenti restano come sono:
  `jq -n '{openai_api_key: env.OPENAI_API_KEY}' | claude plugin configure hindsight-mod@inline --values-stdin`. Senza
  `--values-stdin` il comando elenca i campi come `set` o `not set`, senza valori. Le chiavi vanno in
  `~/.claude/.credentials.json` (`pluginSecrets`, `0600`), le altre opzioni in `~/.claude/settings.json`. Il comando risponde
  «Restart Claude Code to apply it», ma le 5 sessioni aperte si sono ricaricate entro 2 s, con le chiavi a `set` nell'evento
  `config`. Le spec che dicono di mettere le chiavi in `/config` (fondamenta, recall, comandi) vanno lette con questo comando.
  `$.config.list()` non dà le righe dei campi `sensitive` (ICH-266, in fondo al file).
- Provato il 2026-11-19 con Claude Code 2.1.328 (ICH-237, PR #18): un valore di `pluginConfigs` fuori dalle `options`
  del manifest arriva a `register` come default del manifest; una chiave senza campo nel manifest arriva invariata.
  Un valore del tipo sbagliato è peggio (2.1.358, ICH-500): con `recall_banks` come lista, dove il manifest vuole una
  stringa (`auto,core`), la mod non ha scritto nessun log e nessuna chiave nello store, in 3 sessioni su 3 (non caricata,
  dedotto). Prima di leggere un'assenza controlla l'evento `config`.
  Il caricatore accetta `$` passato dentro una freccia a una funzione al livello alto (`serial(() => ensure($, true))`).
  Con `claude plugin test`, un hook del `$` finto che lancia viene saltato e la mod riceve l'errore del hook di fondo,
  senza il messaggio originale (niente `ENOENT`): un codice d'errore non si prova con un fake che lancia,
  quindi un codice come `ENOENT` si prova nel core con `bun test`.
- Provato dal vivo il 2026-11-19 con Claude Code 2.1.328 (ICH-238, PR #19, `claude -p` con `.claude/skills/verify/`):
  in un worktree senza `origin`, `$.session.repo()` restituisce `{ root: <working tree principale>, remote: null }`,
  quindi lo slug di ripiego del §7 è il nome del working tree principale. Fuori da git `repo()` restituisce `null`; in
  un repo con `origin` HTTPS con credenziali `remote` le contiene: non va mai scritto nel log. Con `claude plugin
  test`, un hook `session.repo` del `$` finto che lancia fa rifiutare `$.session.repo()` nella mod.
- Provato dal vivo il 2026-11-20 con Claude Code 2.1.328 (ICH-242, PR #20, `claude -p` e REPL in tmux con
  `.claude/skills/verify/` e server Hindsight finti in Bun): `classic.SessionStart` arriva alla mod **prima** di
  `session.start`, quindi un gestore che apre la sessione al primo evento la apre lì (da `6e096f3` `session.start`
  apre la sessione solo con un id nuovo). Arriva con `source` `clear` (con l'id nuovo, dopo il `session.end` con
  `clear` della sessione vecchia) e `compact` (stesso id); con `--resume` arriva `resume`. Il tempo proprio dell'hook
  resta fermo durante `$.clock.sleep` mentre `next(e)` è in volo: con un hook `SessionStart` di progetto da 25 s sotto
  la mod, 16 pause da 1 s senza toccare il budget; senza hook lento la guardia `next.budget.remainingMs < 2000` scatta
  dopo circa 8 s di pause. Claude Code aspetta la fine di `SessionStart` prima del primo prompt, anche in `claude -p`.
  Con `claude plugin test` nessuno risponde a `clock.sleep`: senza un fake rifiuta subito, e la gara di `fetchWithin`
  finisce in timeout; il runtime dei test ha `setTimeout`, i tipi della mod no (`declare const setTimeout`).
  `$.fs.write` rifiuta oltre 4 MiB (tipi 2.1.328, 2.1.358): il log passa prima al file dopo (ICH-546, provato solo nei test).
- Provato dal vivo il 2026-11-20 con Claude Code 2.1.329 (ICH-240, PR #23, prima dei fix della review; `claude -p` e
  REPL in tmux con `.claude/skills/verify/`): in REPL `$.session.surfaces()` non è vuoto già a `classic.SessionStart`,
  quindi la scheda `s:<id>:meta` nasce all'avvio; in `claude -p` le superfici sono vuote e la mod non crea il file
  dello store. `/reload-plugins` rilancia `register`: il primo evento dopo trova la scheda nello store. Lo store di una
  mod caricata con `--plugin-dir` è `~/.claude/plugins/store/hindsight-mod_inline-<hash>.json`; dopo `/exit` vale `{}`.
  Dai tipi 2.1.328: tra gli eventi della sessione solo `turn.complete` porta `agentId` (`prompt.submit` e
  `session.start` vengono solo dal loop principale); `session.end` porta `e.sessionId`; `$.store.set` rifiuta uno
  store oltre 4 MiB di JSON.
- Visto il 2026-11-20 con `claude plugin test` (2.1.329, ICH-240): due `on()` sullo stesso evento fanno fallire il
  caricamento («hooks module did not load: on("…") registered twice»); una chiamata `$.store.*` senza hook finto
  rifiuta. Senza hook finto per `clock.after` il timer del log non parte e il buffer va nel file solo con un flush
  esplicito; con `fakeFs` (che finge `clock.after`) il timer scatta subito, quindi un test sull'ordine dei flush deve
  usare un `fs` finto senza `clock.after`. Una sessione isolata in un worktree con `EnterWorktree` non può creare né
  rimuovere altri worktree: per i worktree di review esce con `ExitWorktree` `keep`, li gestisce dal checkout
  principale e rientra. Dopo una ripresa della sessione i reviewer (subagenti) possono trovare Bash bloccato:
  falli ripartire con `SendMessage`.
- **Kit di test e `$.clock.every` (2026-11-21, ICH-241, Claude Code 2.1.329):** senza un hook finto `$.clock.every`
  viene rifiutato («no implementation for clock.every») e l'intervallo finisce. Un hook finto che risponde subito fa
  scattare il periodo in ciclo: il finto deve trattenere il periodo finché il test non lo libera. Dopo `cancel()` il
  timer non chiede un altro periodo. Dai tipi: un hot reload ferma `every`, e un periodo rifiutato chiude l'intervallo
  (ICH-578). In una sessione isolata con `EnterWorktree` Claude Code rifiuta i comandi Bash composti che non sa
  ricondurre al worktree (heredoc lunghi, `git` dopo `sed` o `cp`): file con Edit e Write, git con comandi semplici.
- **`$.clock.every` dal vivo (2026-11-21, ICH-578, Claude Code 2.1.330, REPL sulla VPS):** il
  battito di 60 s scatta per tutta la sessione anche senza eventi (sette periodi di fila da 60 001–60 002 ms, sessione
  ferma) e continua dopo la fine dell'hook che lo ha creato; `/exit` lo ferma e `session.end` svuota lo store. Con
  `--plugin-dir` una modifica a un file del modulo (`hooks/`, `src/`) ricarica la mod nella sessione aperta: nel log
  una coppia `config` + `bank` senza `session_start`, e il battito riparte subito. `mise run test-mod` (che copia i
  tipi) non ha causato un reload. Un periodo rifiutato non si è visto dal vivo: lo copre il battito degli eventi.
- **Kit di test, reload e `clock.sleep` (2026-11-21, ICH-579, Claude Code 2.1.330):** ogni test della mod parte da
  un `register` nuovo e il kit non ricarica la mod dentro un test, quindi un reload a metà sessione (per esempio
  uno stato lasciato con un battito in volo) non si prova nella mod: lo copre il test del core. Una scrittura in volo
  si trattiene con uno store finto scritto nel test (`holdingStore` in `tests/mod/hooks.test.ts`), perché
  `fakeStore` non ha `hold` e un secondo `on('store.set')` fa fallire il caricamento. Un test che passa da
  `session.end` con una sessione lasciata deve fingere `clock.sleep`: senza hook finto l'attesa di 1 s finisce subito.
  Senza hook finto `$.session.usage()` rifiuta: la mod usa l'ora dell'evento (ICH-573).
- **Kit di test e pannelli (2026-11-28, ICH-249, tipi 2.1.332):** `$.ui.mount({ plugin, surface, component: 'Pane',
  requestId, props })` disegna il pannello con l'hook vero della mod, anche mentre un `prompt.submit` lanciato senza
  `await` aspetta la risposta; `ui.press({ key })` esegue l'`onPress` del bottone. Il kit non sa sollevare `ui.close`
  con origine `person`: il `$` del test non ha `ui.close`, e un hook del test che chiama `$.ui.close` viene rifiutato
  («its hooks module does not call it»). Il ramo Esc o crocetta si prova solo dal vivo. Gli hook finti di `ui.open`,
  `ui.close` e `process.run` rispondono sotto la mod (`fakeRecall` in `tests/mod/hooks.test.ts`).
- **Kit di test e `$.ui.log` (2026-12-01, ICH-255, Claude Code 2.1.333):** un hook finto
  `on('ui.log', (_, e) => (lines.push(e.text), { value: undefined }))` riceve ogni `$.ui.log` della mod, anche dal
  lavoro staccato dopo il ritorno del gestore di `turn.complete` (`fakeRetain` in `tests/mod/hooks.test.ts`). Provato
  con un mutante: senza lo `shadow` forzato di `retainOn` il test riceve la riga esatta dell'avviso del gate. Dal vivo
  la stessa chiamata non è ancora provata (`project_prove-dal-vivo.md`, ICH-255).
- **Tipi 2.1.333 per il retain `live` (2026-12-01, ICH-256, letti nei tipi, non provati dal vivo):**
  `$.session.cwd()` è «the directory the session runs in», mentre `root()` segue `/cd`, un cambio di cartella
  dell'host e lo spostamento in un worktree; un timer che sopravvive all'hook legge la cartella della sessione.
  `$.process.run` senza `cwd` parte dalla cartella della sessione (`ProcessRunInit.cwd`: «absent, the session's
  working directory») e `$.process` è segnato «CLI only». Un modulo di hook non ha Node né DOM, ma ha i globali web
  (`crypto.subtle.digest`, `TextEncoder`, `URL`): il core li usa per lo sha256 del `document_id`. Nel kit l'evento
  `process.run` porta `argv` e `init`, e un hook finto che lancia fa rifiutare la chiamata della mod
  (`fakeRetain` in `tests/mod/hooks.test.ts`).
- **Retain `live` dal vivo (2026-12-01, ICH-256, Claude Code 2.1.333, REPL in tmux sulla VPS):** `/cd <cartella>`
  chiede la fiducia per una cartella nuova («Moving to a new directory», «Yes, move here»); dopo, `$.session.cwd()` dà
  la cartella nuova (non solo `root()`) e `$.process.run` senza `cwd` lancia `git` lì. La mod rilegge config e bank
  (eventi `config` e `bank` senza `session_start`). Le cartelle arrivano con i link risolti (`~/.claude/tmp/…` →
  `/mnt/data/home-offload/claude-tmp/…`). `$.http.fetch`, le righe del log e `$.store.set` dal lavoro staccato dopo il
  ritorno del gestore di `turn.complete` funzionano in una sessione reale. Dopo `/clear` il log della sessione nuova
  nasce al primo prompt (nessun `session.start`, come già noto).
- **Tipi 2.1.335 per pannelli, comandi e reload (2026-12-03, ICH-260, letti nei tipi, non provati dal vivo):**
  `session.end` ha anche la ragione `unload`, per i soli hook di una mod che viene spenta: comandi, pannelli e tool sono
  già andati; «a reload or an update of a plugin that stays on raises nothing». `$.state` tiene valori «that survive a
  hot reload of the plugin's code»: fa pensare che un reload rilegga il modulo da zero e perda le variabili del modulo,
  ma non è provato (`project_prove-dal-vivo.md`, ICH-260). Il pannello resta dopo `/clear` («the pane outlasts
  `/clear`»); `$.ui.close` di un id non aperto non fa niente; un pannello il cui disegno lancia si chiude con origine
  `unload`. `PaneOpenArgs` ha anche `rows`, `columns`, `placement` (`widget`, `full`) e `wait`. `$.command.register`
  risponde `{ command, dispose }` e rifiuta il nome di un comando built-in; `CommandRunResult` ha `isTextDisplayOnly`
  (il testo resta fuori dalle richieste al modello) ed `exitCode`. `Text` e `Button` hanno `dimColor`.
  **`$.store` ha operazioni con versione** (trovato dalla review di ICH-260): `get(key, { isVersioned: true })` dà
  `{ value, version }` (0 senza chiave; la lettura può scrivere, per dare la versione alla chiave); `set(key, value,
  { ifVersion })` scrive solo se la chiave è a quella versione e risponde `{ isSet, version }`; `delete(key,
  { ifVersion })` risponde `{ isDeleted, version }`. Una scrittura tiene il lock dello store e rifiuta se non lo
  ottiene in tempo. La riga `$.store` della tabella sopra («niente compare-and-set») è delle prove del 2026-10 con
  2.1.308. Provate dal vivo il 2026-12-07 (voce ICH-654 sotto); l'ADR 0036 decide dove usarle, e da ICH-676 la porta
  `StorePort` le passa (`getVersioned`, `setIf`, `deleteIf`).
- **Operazioni condizionali di `$.store` dal vivo (2026-12-07, ICH-654, Claude Code 2.1.337, VPS, `spike/ich-654/`,
  report in `doc/spike-ich654.md`):** `ifVersion` regge, anche fra processi.
  - Forma: la lettura versionata risponde `{ value, version }`, una chiave assente `{ version: 0 }`. La versione è un
    numero grande senza ordine, un gettone da restituire. Con una versione vecchia `set` e `delete` condizionali
    rispondono `isSet`/`isDeleted` `false`, non toccano niente e danno la versione attuale.
  - Una `set` normale cambia la versione. Niente ABA: dopo `delete` e una nuova `set` dello stesso valore la versione
    è nuova. `ifVersion: 0` vale «solo se assente», provato su una chiave nata da una `set` condizionale e, il
    2026-12-09 (ICH-677, Claude Code 2.1.340, `doc/spike-ich677.md`), su chiavi presenti scritte con una `set` normale
    e mai lette con la versione, da un altro processo e dallo stesso: `set` risponde `isSet: false`, `delete`
    `isDeleted: false`, e i valori restano. **`delete` con `ifVersion: 0` su una chiave assente risponde
    `isDeleted: true`.** Letture ripetute, anche con una `get` normale in mezzo, danno la stessa versione; i tipi però
    dicono che la versione «may change with none» (senza scritture): lo spike non l'ha visto e non lo esclude, quindi
    una condizione che non regge può essere un falso conflitto.
  - Le versioni stanno nel file dello store, come righe di spazi e tabulazioni dopo il JSON; `keys()` non le mostra, e
    la versione resta da un processo all'altro. **La prima lettura versionata di una chiave scritta con una `set`
    normale riscrive il file** (la seconda no), quindi può rifiutare come una scrittura. Costo con lo store piccolo:
    200 coppie lettura versionata + `delete` condizionale in 825 ms, contro 423 ms delle coppie normali.
  - Fra processi (2 e 4 sessioni `claude -p` in parallelo): un contatore con `set` condizionale e ritentativi arriva
    esatto (160 su 160 con 4 sessioni e 328 ritentativi; il contatore normale 140). 30 chiavi consumate da tutte le
    sessioni con lettura versionata e `delete` condizionale: 30 vincitori distinti (con 4 sessioni la gara è stata quasi
    solo fra due, perché le chiavi di partenza erano vicine). Una `set` normale di un altro
    processo fra lettura e `delete` fa fallire la `delete`, e il valore nuovo resta.
  - Store al limite dei 4 MiB: una chiave nuova rifiuta («the store would be N characters, over the 4194304 limit»;
    il limite conta i caratteri del JSON). La lettura versionata, anche di una chiave mai versionata, e `set`/`delete`
    condizionali su chiavi esistenti di pari dimensione passano. **Anche la `set` normale della scheda con un
    `seenAt` di pari cifre passa** (prova (1) di ICH-653).
  - Nessun rifiuto per il lock dello store nemmeno con 4 sessioni, con lo store piccolo. **Con lo store vicino ai
    4 MiB e 3 processi in parallelo il rifiuto c'è** (2026-12-09, ICH-677): «$.store.set failed: Lock file is already
    being held», e lo stesso per `$.store.delete`; in un secondo giro uguale nessun rifiuto.
  - Tempi con lo store a 4 MiB meno 4 000 caratteri (2026-12-09, ICH-677, `doc/spike-ich677.md`): una lettura
    versionata più una `set` condizionale 12–32 ms di mediana; 43 chiamate su 3 120 oltre 100 ms, la più lenta 1,4 s.
    I tempi della catena di `raiseLost` stanno in `project_architettura-mod.md` (domande perse).
  - Kit di `claude plugin test`: nessuno store di fondo («no implementation for store.delete»). Un finto che risponde
    `{ value }` fa rifiutare la lettura versionata («a hook answered with no version»); un finto che tiene le versioni
    funziona senza `next`, con `{ value, version }` per la lettura e `{ value: { isSet | isDeleted, version } }` per le
    chiamate condizionali. I finti di ICH-676 prendono le versioni da `tests/unit/versions.ts`.
  - Kit con i prototipi congelati (2026-12-08, ICH-676, Claude Code 2.1.339): assegnare un metodo a un'istanza
    (`map.set = …`) lancia «Attempted to assign to readonly property», perché la proprietà del prototipo non è
    scrivibile; `Object.defineProperty(map, 'set', { value: … })` sull'istanza funziona. In `bun test` passano tutte e
    due. Una seconda `defineProperty` sulla stessa istanza lancia: `versions()` va chiamata una volta per `Map`.
  - Gestori: `prompt.submit` ha un budget di 10 s (con la build di allora: vedi la voce del 2026-12-22); oltre, Claude Code salta il gestore e manda il prompt al modello,
    mentre il gestore continua finché il processo non si chiude. Il caricatore rifiuta un alias di `$`
    (`const s = $.store`): «$ is always spelled $.noun.event(...) at the call site».
- **Kit di test, comandi e pannelli (2026-12-03, ICH-260, Claude Code 2.1.335):** senza un hook finto
  `$.command.register` rifiuta; il finto `on('command.register', (_, e) => ({ value: { command: e.name } }))` riceve il
  `CommandSpec` intero (`fakeCommands` in `tests/mod/hooks.test.ts`, chiamato da `fakeFs`). `$.command.run({ command,
  args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } })` esegue il gestore
  `command.run` della mod anche senza registrazione e restituisce `{ text }`. `$.ui.mount` di un `Pane` funziona prima
  di ogni evento (il gestore `ui.render` gira senza sessione); un secondo mount dello stesso `requestId` sulla stessa
  superficie rifiuta («is mounted … already; unmount it first»), su un'altra superficie no. Dopo
  `$.ui.invalidate('ui.render')` il kit ridisegna da solo i pannelli montati. `ui.press` si risolve dopo il lavoro
  staccato dell'`onPress`; premere un bottone non più disegnato rifiuta («no Button … is drawn»). `ui.drawn()` dà
  `{ type, props, children }`, e `{ type: 'engine', ref }` quando la mod restituisce `next(e)` senza un disegno sotto;
  `ui.findAll({ type: 'Text' })` elenca anche i `Text` annidati, il più esterno per primo, e `ui.find` dà il più
  esterno. Gli hook finti di `ui.open` e `ui.close` che lanciano arrivano alla mod come rifiuto.
  **Dalla review mirata di ICH-260 (stesso giorno):** `import { register } from '../../hooks/register'` nel file di
  test dà un'altra istanza del modulo, non quella che il kit ha caricato (provato: una seconda chiamata non azzera lo
  stato della mod), quindi un reload sullo stesso modulo non si prova nel kit nemmeno così: la logica va nel core. Il
  kit non mette in fila i disegni di un pannello: un primo disegno di `$.ui.mount` che finisce in ritardo (lettura
  dello store trattenuta) resta l'ultimo disegnato anche se nel frattempo c'è stato un `invalidate`, e `press` preme i
  suoi bottoni; serve a provare un disegno superato. `$.command.run` rifiuta con `HooksError: no implementation for
  command.run` quando il gestore della mod restituisce `next(e)`. `fakeStore` ha il gancio `reading(key)` sulle
  `store.get`: se lancia la lettura rifiuta, se dà una promessa la lettura aspetta.
- **Kit di test, `Input` e `$.ui.focus` (2026-12-04, ICH-261, Claude Code 2.1.336):** `ui.input({ key, text, kind })`
  esegue `onInput` con `kind: 'change'` e `onSubmit` senza `kind` (Invio) e risolve `{ element, value }`; il kit non
  ridisegna dopo `onInput`. `ui.findAll({ type: 'Input' })` dà `key` e `props` (`label`, `value`, `rows`); in
  `ui.drawn()` l'`Input` non ha figli. **`$.ui.focus` chiamato dalla mod rifiuta sempre** con `no implementation for
  ui.focus`, senza passare dagli hook `on('ui.focus', …)` del test, con qualunque matcher; la stessa chiamata fatta dal
  `$` del test arriva all'hook senza matcher, con `{ requestId, key }`, e risolve il suo valore. Quindi il focus di
  una mod si vede nel kit solo dal rifiuto: dove va il focus è una prova dal vivo. Tipi 2.1.335: la tabella degli
  elementi di `mobile` ha `Input` e `Select`, ma un'app che non li ha nominati in `draws` al suo `ui_attach` riceve un
  Box vuoto e l'hook non può saperlo; il kit accetta un `Input` su `mobile`.
- **Kit di test, fascia e `ui.close` (2026-12-04, ICH-262, Claude Code 2.1.336):** il `$` del test **non ha ancora
  `ui.close`** (`TypeError: $.ui.close is not a function`, e `tsc` lo rifiuta), anche se il commento di `EngineNoun`
  dice che il `$` del test porta ogni evento del nome: la chiusura della persona si prova solo dal vivo. Una
  `$.ui.close` della mod chiamata dal `$` di un disegno, per esempio dentro una pressione nel pannello, arriva all'hook
  `on('ui.close')` del test senza far girare il gestore `ui.close` della mod; chiamata dal `$` di `session.end` lo fa
  girare. Dal vivo non è provato (`project_prove-dal-vivo.md`, ICH-262). `$.ui.mount` di `AbovePrompt` impila le righe
  dei plugin: la radice di `ui.drawn()` è un Box con la riga dell'hook `ui.render` del test (`part: { plugin: 'test' }`)
  e poi la riga della mod, quindi un blocco della mod non è un figlio diretto della radice. La `key` di un Box sta in
  `props`, e `ui.find({ key })` trova il Box con i suoi figli. `$.ui.panes()` si finge con
  `on('ui.panes', () => ({ value: [{ id, title, isShown, isFocused, isPlaced }] }))`.
- **Kit di test, `$.ui.status` e `/exit` (2026-12-04, ICH-263, Claude Code 2.1.336):** `$.ui.status(text)` restituisce
  `void` (tipi), quindi la mod non riceve mai un rifiuto. Senza un hook finto il kit scarta la chiamata
  (`$.ui.status dropped: HooksError: no implementation for ui.status`, riga che compare solo nel resoconto di un test
  fallito) e il test passa lo stesso; con `on('ui.status', (_, e) => ({ value: undefined }))` il test legge `e.text`,
  `undefined` quando la mod toglie la riga. Un hook finto di `ui.status` che lancia non arriva alla mod: il kit lo
  salta e scarta la chiamata, quindi un errore di `$.ui.status` non si prova nel kit. In generale un hook finto che
  lancia viene saltato («hook was skipped») e la mod riceve il rifiuto `no implementation for <evento>`, non il
  messaggio del test: non confrontare il testo dell'errore. `$.command.run({ command: 'exit', … })` esegue il gestore
  `command.run` della mod con il matcher `exit`, senza registrazione; perché `next(e)` della mod non rifiuti serve un
  hook finto sotto, `on('command.run', (_, e) => ({}))`, che riceve solo i comandi lasciati passare. `claude plugin
  validate` elenca il gestore tra i «gating hook without .catch», come gli altri `command.run`: è un'informazione,
  non un errore. Dal vivo restano da provare gli alias di `/exit` (`e.command` è il nome con «aliases and folds
  resolved», dai tipi) e la riga di stato sulle superfici diverse dal terminale (`project_prove-dal-vivo.md`).
- **`$.session.usage().startedAt` dal vivo (2026-11-22, ICH-573, Claude Code 2.1.330, REPL e `claude -p` sulla
  VPS, `spike/ich-573/`):** il valore è l'inizio della sessione in millisecondi di `$.clock.now()`, già pronto al
  primo `classic.SessionStart`. All'avvio è l'ora del lancio del processo (4 s prima del caricamento della mod,
  prima della domanda di fiducia nella cartella). Dopo `/clear` è il momento del `/clear` (1,8 s prima del
  `classic.SessionStart` con `source: clear`), e un prompt arrivato 20 minuti dopo riporta lo stesso valore. Dopo
  `/reload-plugins` il valore non cambia. Con `--resume` l'id resta lo stesso e il valore è il primo inizio della
  sessione (il lancio, o il `/clear` che l'ha aperta), anche da un processo nuovo. A `session.end` dopo `/clear`,
  `$.session.id()` dà ancora l'id vecchio e `usage()` il suo inizio: `session.end` arriva prima del
  `classic.SessionStart` della sessione nuova. In `claude -p` risponde come nella REPL. Durata: 0–25 ms, una volta
  449 ms (al `classic.SessionStart` dopo `/clear`) e 151–159 ms dopo un reload o un `--resume`. Mai visto un
  rifiuto. All'avvio della REPL non è arrivato `session.start`; è arrivato dopo `/reload-plugins` e in `claude -p`.
- **Pannello di una mod e comando (2026-12-05, ICH-501, Claude Code 2.1.337, REPL in tmux a 200×50):** `$.ui.open`
  senza `focus` da `changed()` mostra il pannello senza focus: un tasto va al prompt. Dopo Ctrl+X Tab il tasto `s` è
  finito ancora nel prompt (con `prompt-rail` caricata: il focus era sulla fascia, vedi la voce di ICH-662). Un comando
  che chiama `$.ui.open` con `focus: true` porta il focus al pannello, e i tasti del pannello rispondono subito; con il
  focus sul pannello la riga in basso perde `(shift+tab to cycle)`. La risposta `isTextDisplayOnly` del comando compare
  come `hindsight-mod: <testo>` sotto il comando. A quella dimensione il pannello `hindsight-domande` mostrava solo il
  titolo e due righe di contenuto (domanda e preview), senza campo né bottoni: causa nella voce di ICH-662.
  Le righe di `$.ui.log` dal lavoro staccato compaiono come `∷ hindsight-mod: …` nel transcript.
- **Altezza e focus di un pannello (2026-12-12, ICH-662, Claude Code 2.1.346, VPS, REPL in tmux, `doc/prova-ich662.md`):**
  - **Altezza sopra il prompt:** Claude Code conserva in `~/.claude.json` `pluginPanes.inlineRows` (qui 5), l'altezza
    che la persona ha dato al blocco dei pannelli sopra il prompt, comune a tutti i pannelli. Vale più di `rows` di
    `$.ui.open`: a 200×50 una mod di prova con `rows=14` resta a 5 righe (2 di bordo, `scroll.bodyRows` 3, o 2 con la
    riga delle schede), anche dopo una chiusura e da sola. Il pannello della mod, senza `rows`, resta a 5 righe anche a
    100×50 e a 100×30: l'altezza non segue il terminale. Senza altezza conservata i tipi danno
    un terzo dello spazio, o `rows` (non provato). Come la persona la cambia dall'interfaccia non è provato.
  - **Fullscreen:** in tmux il default è il layout normale (tipi di `CommandPresentation`: «false on the main screen
    (`CLAUDE_CODE_NO_FLICKER=0`, tmux by default)»), e il fullscreen arriva con `"tui": "fullscreen"`; fuori da tmux
    non è provato. `command.run` lo dice in `presentation.isFullscreen`. Da 110
    colonne il pannello sta a destra a tutta altezza, largo `pluginPanes.dockColumns` (72); sotto le 110 sta sopra il
    prompt con l'altezza conservata. Nel layout normale sta sempre sopra il prompt.
  - **Ctrl+X Tab:** porta il focus prima alla fascia, se ha righe, poi al pannello. Con il focus sulla fascia una
    lettera senza bottone della fascia esce e finisce nel prompt. Senza righe nella fascia il primo Ctrl+X Tab va al
    pannello. `prompt-rail` disegna una riga nella fascia dopo il primo turno (`#1 <prompt>`).
  - **Pannello con il focus:** le frecce scorrono il corpo; i tasti dei bottoni sotto il bordo rispondono lo stesso.
    Esc rende i tasti al prompt e il pannello resta (senza `closeOnEscape`). Dopo una pressione che fa rimettere la
    domanda (Sì con la POST fallita) il focus torna al prompt e il pannello resta.
  - **`Input` sul terminale:** Claude Code disegna la `label`, poi `: `, poi il campo (`label` `Context: ` →
    `Context: : …`). Il kit di test non aggiunge niente. Sul desktop e su VS Code non è provato.
  - `/hindsight-domande`, che la mod registra al primo evento, risponde anche come primo input della REPL, prima di
    ogni prompt. Quale evento lo registra non è stato guardato: per la voce ICH-573 all'avvio della REPL
    `session.start` non arriva (domanda aperta nella riga ICH-260 di `project_prove-dal-vivo.md`).
- Provato dal vivo il 2026-12-22 con Claude Code 2.1.354 sulla VPS (ICH-499, `doc/verifica-knowledge-page-ich499.md`):
  - **`next.budget.ms` vale 40 000**, non 10 000: i tipi danno 40 s «in a build with no JIT» (e 15 s invece di 1 a un
    `.catch`). Dopo `$.clock.sleep(1000)` `remainingMs` è 38 998. Le prove del 2026-11-20 con la guardia dopo circa 8 s
    (2.1.328) non valgono qui: leggi sempre `next.budget`, mai un numero fisso.
  - (Provato il 2026-12-22 con ICH-798 anche per il blocco che la mod aggiunge ad `additionalContext` in `live`.) Il
    contesto degli hook classici di `SessionStart` sta nel transcript in due tipi di allegato: `hook_success` (`content`
    = stdout, con `command`) e `hook_additional_context` (`content` = lista, per `additionalContext`).
  - `/clear` dà `source: clear` e `/compact` `source: compact` alla mod anche con Trinity attivo; con `--resume` e con
    `--fork-session` in `claude -p` la knowledge page non fa richieste.
  - In tre REPL su quattro il log della mod comincia con `config`, senza `session_start`, anche con un id di sessione
    casuale. Causa dedotta, non provata: all'avvio la mod parte due volte entro circa 1,5 s, e la seconda partenza arriva
    prima della prima scrittura del log.
- Provato dal vivo il 2026-12-23 con Claude Code 2.1.357 sulla VPS (ICH-505, `doc/passaggio-knowledge-page-ich505.md` §3),
  con la mod in `~/.claude/mods` e 4 sessioni aperte:
  - **Un ricaricamento della mod non rilancia `classic.SessionStart`**: né il salvataggio in `/config` né
    `/reload-plugins`. La knowledge page non arriva una seconda volta.
  - Un salvataggio in `/config` ricarica la mod in **tutte** le sessioni aperte entro 1 s; `/reload-plugins` solo in quella
    che lo esegue; un `touch` di `hooks/register.ts` in nessuna, in 75 s.
  - Un pull che cambia i file della mod la ricarica nelle sessioni aperte, senza rilanciare `classic.SessionStart` (6
    sessioni il 2026-12-24: 5 da 26 a 150 s dopo il pull, una dopo 44 minuti; log e transcript controllati il 2026-12-29).
  - La compattazione automatica dà `source: compact` alla mod, come `/compact` (3 casi, 2026-12-24 e 2026-12-26). Vale
    anche per un subagente che si compatta: l'evento va nel log della sessione madre, l'avvio nel transcript del subagente
    (`subagents/agent-*.jsonl`; 3 casi, 2026-12-24).
  - Il transcript segna l'origine di ogni avvio in `attachment.hookName` (`SessionStart:startup`, `:clear`, `:compact`) sulle
    righe `hook_success`; la riga `hook_additional_context` ha solo `SessionStart`.
  - Il transcript segna da dove nasce una sessione nella riga `type: derived-from`, in `sessions[]` con `id` e `via`: `fork`,
    `clear`, `subprocess` e `launch` puntano a un'altra sessione, `compact` e `resume` alla sessione stessa (letto nei
    transcript della VPS il 2026-12-29). Alcune sessioni nate da `/clear` non hanno la riga (10 su 27).
- **Pannelli dal vivo (2026-12-29, ICH-265, Claude Code 2.1.358, VPS, REPL in tmux, con una mod usa-e-getta e poi con la
  mod vera):**
  - **Quando un `$.ui.open` conta come chiesto dalla persona:** quando la chiamata nasce in un gestore `prompt.submit` o
    `command.run` della mod **ancora in corso** (`isPlaced: true` a 120 colonne e id scritto in `pluginPanes.asked`). Vale
    anche da un timer avviato lì e con il `$` di un gestore precedente già tornato: conta da dove parte la chiamata, non
    quale `$` usa. Dopo la fine del gestore no: `isPlaced: false` con `unasked below 144 columns (120 now)`.
  - **Non contano come chieste**, nemmeno mentre un comando è in corso: un'apertura da un timer avviato in un gestore già
    finito (provato durante `/compact` e durante un comando della mod), una da `turn.complete`, una da `session.end` e una
    da `classic.SessionStart` di `/clear` e `/compact`. Con la mod vera un evento del recall arrivato durante `/compact` ha
    lasciato l'Inspector in attesa a 120 colonne. **Un `command.run` senza filtro non serve, e fa contare come chieste le
    aperture che partono da lì**: una sonda che lo registrava ha fatto sembrare chieste aperture che nella mod vera non lo
    sono.
  - Un comando che apre un id già aperto e in attesa sotto la soglia lo colloca e lo porta davanti (`isPlaced: true`).
  - Un pannello nuovo va davanti anche senza `focus`. Un `$.ui.open` su un id già aperto dietro un'altra scheda non lo
    porta davanti. Allargando il terminale compaiono i pannelli in attesa, con l'ultimo aperto davanti.
  - **Ricarica della mod** (file cambiato con `--plugin-dir`): i pannelli e le schede restano, il modulo riparte da zero
    (una variabile di modulo che `register` non tocca torna al valore iniziale) e il pannello si ridisegna. Dopo `/clear` il pannello resta.
  - **Ctrl+X X** chiude il pannello solo se ha il focus (prima Ctrl+X Tab); dà `ui.close` con origine `person` e toglie l'id
    da `pluginPanes.asked`.
  - Il testo scritto in un `Input` resta anche se arriva un `$.ui.invalidate` mentre la persona scrive.
- **Kit e tipi 2.1.358 (2026-12-29, ICH-265):** `Code` vuole `source` e `language`; `lang` si perde senza errore. Oltre
  100.000 caratteri in un disegno Claude Code disegna solo i primi. Un carattere di controllo (`\x1b`, da `\x7f` a `\x9f`) in
  `Code` o `Text` fa rifiutare tutto l'albero, fuori dal `try` del gestore: nel kit resta il disegno di sotto, dal vivo un
  pannello vuoto con la riga `ui.render hook skipped`. `JSON.stringify` protegge solo da quelli sotto `\x20`. Il `$` del test
  non ha ancora `ui.close`. Il ridisegno chiesto con `$.ui.invalidate` arriva alla lettura dopo (`ui.drawn()`): per provare
  un giro infinito leggi il pannello più volte.
- **`$.config.list()`, nomi dei comandi e bottoni dal vivo (2026-12-31, ICH-266, Claude Code 2.1.358, VPS, REPL in tmux, con
  una mod usa-e-getta e poi con la mod vera):**
  - **`$.config.list()` non dà mai le righe dei campi `sensitive`**, né impostati né vuoti; le `options` di `register` invece
    hanno il loro valore. Le altre righe hanno `key` `<nome del plugin>.<campo>` (senza `@inline`), una lista arriva come testo
    (`uno,due`), e un valore dato con `--settings` ha `isLocked: true`. Risponde in 5–23 ms, anche da un disegno.
  - **`$.command.register` rifiuta un nome che è il nome breve di una skill di un plugin:** `"/hindsight" refused: it is the
    plugin's /finta:hindsight`. `/hindsight` avvia la skill. Con Trinity `trinity:hindsight` occupa `/hindsight`. Il kit non lo
    vede: prima di scegliere il nome di un comando, guarda i nomi delle skill e provalo dal vivo.
  - Un `$.ui.open` con `focus: true` da un comando dà i tasti al pannello: Tab passa da un bottone all'altro, Invio preme.
    Anche la crocetta prende il focus (Maiusc+Tab dal primo bottone), e lì Invio chiude il pannello.
  - Sul terminale Claude Code disegna in grassetto la label di **ogni** bottone: un `Text` con `bold` dentro un `Button` lì non
    lo distingue dagli altri. Un `Box` con `flexWrap: 'wrap'` e `width: bodyColumns` manda i bottoni a capo (provato a 60, 80,
    160 e 200 colonne).
  - **Reload con il pannello aperto (2027-01-01, sul codice della PR #83):** con un file della mod cambiato il pannello resta e
    si ridisegna da solo, sulla scheda salvata e con i valori nuovi (provato con un default del manifest e `register.ts`
    cambiati in una copia della mod). Con `/reload-plugins` senza file cambiati il pannello resta com'è: il disegno nuovo
    arriva con un clic o con un altro ridisegno.
  - Un clic del mouse in tmux si prova con `send-keys -l` e la sequenza SGR `ESC[<0;<colonna>;<riga>M`, poi la stessa con `m`
    (in fullscreen). Ctrl+X X vuole la `x` minuscola: `send-keys C-x`, poi `x`.
  - Con il focus sul pannello un testo senza un bottone con quel tasto finisce nel prompt. In `claude -p` un comando della mod
    risponde con il suo testo (`hindsight-mod: nessuna interfaccia in questa sessione.`), senza turno del modello.
  - **Dopo `/clear` il pannello aperto si ridisegna con un ritardo variabile** (2027-01-01): in 5 prove il disegno della sessione
    vecchia c'era ancora dopo 0, 0,1 e 1 s, e non più dopo 0,3 e 3 s. Un clic in quel momento chiama il gestore del disegno
    vecchio, con l'id della sessione chiusa.
