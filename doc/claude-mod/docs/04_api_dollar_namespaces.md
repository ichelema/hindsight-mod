# 04 - API `$` e namespace (nomi) dei mod di Claude Code

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti:

- `claude-code.d.ts` della build 2.1.296 (21.537 righe, prima riga "Written by Claude Code 2.1.296"), file locale `/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/types/claude-code.d.ts`. È l'autorità per firme, tipi e limiti. Le citazioni `Lnnn` sono numeri di riga di quel file.
- `reference.md` e `examples/` della skill `plugin-authoring` 2.1.296 (stessa cartella).
- Pagine web `https://code.claude.com/docs/en/plugins/mods/` (reference, api, interface, events, admin, create, troubleshoot), scritte "as of v2.1.287", e `https://code.claude.com/docs/en/plugins-reference.md`.
- Note di ricerca in inglese: `appendice_note_ricerca_EN/03_dollar_api_namespaces.md` (base di questo file), `01_official_docs.md`, `02_events_and_hooks.md`, `05_announcements_changelog_ecosystem.md`, `06_community_examples.md`, `07_practices_testing_security_windows.md`.

**Leggimi prima**

- A cosa serve: riferimento dell'oggetto `$` con i suoi 21 noun, le firme, i limiti e gli errori di ciascun namespace.
- Quando leggerlo: quando si deve leggere un file, lanciare un processo, chiamare un modello, registrare un tool o un comando; cercare il noun, non leggere tutto.
- Prerequisiti: 01 e 03. Per stato e store in dettaglio: 06; per il disegno: 05.

Legenda di affidabilità usata in tutto il file:

| Etichetta | Significato |
| :- | :- |
| [verificato 2.1.296] | Controllato sul `claude-code.d.ts` locale della build 2.1.296 |
| [doc ufficiale] | Affermato dalle pagine web ufficiali o dal changelog, non controllabile sul d.ts. Dove web e build divergono, vince la build e il file lo dichiara (sezione 4) |
| [dedotto] | Inferenza ragionevole, oppure misura fatta da terzi (repository della community), non confermata da una dichiarazione ufficiale |

Avvertenze di metodo:

- Le 10 ricette della sezione 5 e i frammenti del catalogo sono stati controllati con `tsc` (strict, `noUncheckedIndexedAccess`) contro il d.ts 2.1.296; le 10 ricette passano `claude plugin validate` della build 2.1.296 (con il solo avviso "author: No author information provided"); le ricette 1, 3, 4, 5, 6, 7 e 10 sono state anche eseguite con `claude plugin test` contro un mondo simulato (`mock.store`, `mock.clock` e stub di `process.run`, `settings.read`, `http.fetch`, `model.fork`, `prompt.submit`). Non sono state eseguite in una sessione reale di Claude Code: lo stato di prova di ogni ricetta è nella sezione 5. Prima di fidarsi di un esempio: `claude plugin validate <percorso>` sul proprio plugin.
- Il d.ts dichiara se stesso "EARLY ACCESS: this surface may change between releases without notice". Il motore scrive nella cartella del plugin la propria copia in `.claude-plugin/types/claude-code/index.d.ts`: per la build in uso, quella copia vale più di questo documento.
- Il documento non copre il disegno (`$.ui.resolve`, `$.ui.blit`, `ui.render`: vedi 05), il contenuto di `$.state`/`$.store` oltre il necessario (vedi 06) e gli eventi (vedi 03).

## Indice

1. [Natura di `$` e regole generali](#s1)
   - 1.1 [Definizione](#s1-1) - 1.2 [Forma dell'hook, budget, fallimenti](#s1-2) - 1.3 [Ogni metodo di `$` è anche un evento](#s1-3) - 1.4 [Regole del validatore statico](#s1-4) - 1.5 [Ambiente di esecuzione](#s1-5) - 1.6 [Cosa rigetta e cosa risolve](#s1-6) - 1.7 [Guida rapida: quale API per quale bisogno](#s1-7)
2. [Catalogo per namespace](#s2)
   - [`$.plugin`](#n-plugin) - [`$.ui`](#n-ui) - [`$.model`](#n-model) - [`$.audio`](#n-audio) - [`$.mcp`](#n-mcp) - [`$.session`](#n-session) - [`$.turn`](#n-turn) - [`$.prompt`](#n-prompt) - [`$.tool`](#n-tool) - [`$.command`](#n-command) - [`$.config`](#n-config) - [`$.telemetry`](#n-telemetry) - [`$.agent`](#n-agent) - [`$.fs`](#n-fs) - [`$.store`](#n-store) - [`$.state`](#n-state) - [`$.clock`](#n-clock) - [`$.http`](#n-http) - [`$.process`](#n-process) - [`$.settings`](#n-settings) - [`$.env`](#n-env)
3. [Cosa tocca il mondo esterno e con quali limiti](#s3)
4. [Differenze tra documentazione web e build 2.1.296 (e novità dopo 2.1.287)](#s4)
5. [Ricette](#s5)
6. [Lacune e punti da verificare](#s6)
7. [Riferimenti incrociati](#s7)

<a id="s1"></a>
## 1. Natura di `$` e regole generali

<a id="s1-1"></a>
### 1.1 Definizione

- `$` è il primo parametro di ogni hook: `($, e, next)`. Il suo tipo è `EngineInterface`, che estende `CoreEngineInterface` (L2321-3618, L4494). [verificato 2.1.296]
- È un oggetto congelato e piatto: i metodi si chiamano `$.<nome>.<metodo>(...)`. Non contiene `on` (si riceve come parametro di `register`). [verificato 2.1.296]
- Contiene 21 nomi core: `plugin`, `ui`, `model`, `audio`, `mcp`, `session`, `turn`, `prompt`, `tool`, `command`, `config`, `telemetry`, `agent`, `fs`, `store`, `state`, `clock`, `http`, `process`, `settings`, `env`. Il numero 21 è un conteggio fatto sull'interfaccia, non una cifra dichiarata. [verificato 2.1.296]
- Più i nomi che altri plugin aggiungono nel passo `engine.create` (contratto `.d.ts` indicato in `plugin.json` `"types"`, vedi 06). Un plugin che usa un nome aggiunto da un altro lo elenca sotto `dependencies`. [verificato 2.1.296]
- `$.plugin.name` e `$.plugin.root` sono dati, non chiamate. Tutto il resto sono funzioni.

Forma di ritorno dei metodi:

| Forma | Metodi |
| :- | :- |
| `void` sincrono (nessuna attesa) | `$.ui.notice`, `$.ui.invalidate`, `$.ui.log`, `$.ui.toast`, `$.ui.status` |
| `Timer` sincrono (`{ cancel(): void }`) | `$.clock.after`, `$.clock.every` |
| Stream asincrono (`HookStream<Chunk, Result>`, un `AsyncGenerator`) | `$.process.spawn` |
| `Promise<...>` | tutti gli altri |

I metodi `void` non danno modo di sapere se la riga è stata disegnata: sono "spara e dimentica". [verificato 2.1.296]

<a id="s1-2"></a>
### 1.2 Forma dell'hook, budget, fallimenti

- Un modulo hooks esporta `register(on, options)`: `export type Register = (on: On, options: PluginOptions) => unknown;` (L9309). Il valore restituito è scartato; una promise restituita è attesa. [verificato 2.1.296]
- Ogni hook ha forma `($, e, next)`; `e` è congelato a ogni profondità (una riscrittura è una copia passata a `next`). `next(e)` esegue gli hook sottostanti e poi il core; un hook che ritorna senza chiamare `next` risponde da sé; "returning nothing is a failure". [verificato 2.1.296]

Budget (`HookBudget`, L5107-5133) [verificato 2.1.296] e limiti web:

| Voce | Valore |
| :- | :- |
| Tempo proprio di un hook per dispatch | 10.000 ms; il tempo dentro `next` e dentro qualsiasi chiamata `$` non conta, tranne `$.clock.sleep` che conta |
| Gestore `.catch` | 1.000 ms |
| Tempo di "linger" dopo l'abort di `next.signal` | 5.000 ms |
| Tutti gli hook `session.end` insieme | 1,5 s [doc ufficiale] |
| Un test di `claude plugin test` | 5 s salvo `timeoutMs` del test [doc ufficiale] |

Conseguenza pratica: una chiamata `$` lunga (`$.model.complete`, `$.process.run`, `$.ui.ask`, `$.http.fetch`) non fa scadere l'hook, ma un ciclo che non cede mai (`while (true) {}`) blocca il worker condiviso dei mod e fa scaricare il mod ("it crashed the hooks worker") [doc ufficiale]. Per aspettare usare `$.clock.sleep` con `{ signal: next.signal }`, che però conta sul budget.

Fallimento di un hook (lancia, scade, ritorna una forma sbagliata): l'hook viene saltato e gira il successivo, a meno che il suo `.catch` risponda. Il caso più importante è la guardia "fail closed":

```ts
on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
  // ... giudizio PRIMA di chiamare next ...
  return next(e)
}).catch(($, e, next) => next.called ? next(e) : { deny: 'guard failed' })
```

`HookFailure.kind` vale `'throw' | 'timeout' | 're-entry'`, con `cause?: 'lent'` per il rientro attraverso un nome (il web dice solo `throw` o `timeout`: vedi sezione 4). Nel gestore `.catch`, `next` è "replay-safe": se l'hook aveva già chiamato `next`, `next(e)` risolve a ciò che l'ultima chiamata aveva dato, senza rieseguire nulla; altrimenti esegue una volta gli hook sotto. Interpellato per `re-entry`, le chiamate `$` del gestore rigettano. [verificato 2.1.296]

<a id="s1-3"></a>
### 1.3 Ogni metodo di `$` è anche un evento

Regola: ogni chiamata su `$` servita dall'host è un evento `<nome>.<metodo>` che gli hook sopra il chiamante possono osservare, riscrivere, rifiutare o a cui possono rispondere. [verificato 2.1.296]

- L'argomento `e` è "l'argomento della chiamata così come attraversa verso l'host". Risultato: `ValueOrDeny<V>` = `{ value: V } | { deny: string }` (`OpEventOf` L6844-7193, `OpValueOf` L7205-7313).
- `{ deny }` fa rigettare la promise del chiamante. Il testo di `deny` compare nell'errore [dedotto]. Quindi ogni chiamata `$` che un'altra policy potrebbe rifiutare va in `try`/`catch` se il mod deve sopravvivere al rifiuto.
- L'hook chiamante è l'unico saltato: "skips this hook and runs every other, its plugin's others too". `next.origin` (`{ plugin, tier }`) nomina il chiamante: `{ plugin: 'engine', tier: 'core' }` per il motore. Un hook non gira mai "sotto il proprio frame": in quel caso `next.error.kind === 're-entry'` e `next.called === false`.
- Le chiamate di un plugin attraversano gli stessi hook di quelle del motore: un mod di policy in `prependPlugins` può auditare o rifiutare ogni `$.fs.write`, `$.process.run`, `$.http.fetch`, `$.env.set` di ogni altro mod e leggere `next.origin.plugin`. [doc ufficiale: admin]
- Il validatore elenca le chiamate di ogni modulo (righe `calls:`, `env reads:`, `env writes:`, `state reads:`, `state writes:`). L'evento `plugin.register` porta `uses.calls` scritto `noun.method` (es. `fs.write`) e un mod di policy può rifiutare un modulo da lì con `{ refuse: reason }`. [verificato 2.1.296]

Quali metodi sono eventi (di sola lettura: i dettagli degli eventi sono in 03):

| Gruppo | Metodi di `$` | Tipo di risultato dell'evento |
| :- | :- | :- |
| Eventi "operazione" (`OpEventOf`), risultato `{ value } \| { deny }` | `model.complete`, `model.classify`, `model.fork`, `audio.play`, `audio.speak`, `mcp.call`, `mcp.connect`, `session.cwd`, `session.root`, `session.model`, `session.turns`, `session.id`, `session.messages`, `session.repo`, `session.surface`, `session.surfaces`, `session.authorize`, `session.usage`, `session.version`, `turn.abort`, `prompt.read`, `tool.list`, `tool.register`, `command.list`, `command.register`, `config.list`, `agent.list`, `agent.register`, `ui.toast`, `ui.status`, `ui.log`, `ui.notice`, `ui.invalidate`, `ui.open`, `ui.close`, `ui.panes`, `ui.selection`, `ui.copy`, `ui.notify`, `ui.blit`, `fs.read`, `fs.write`, `fs.list`, `fs.exists`, `fs.stat`, `fs.ancestors`, `store.get`, `store.set`, `store.delete`, `store.keys`, `state.get`, `state.set`, `clock.now`, `clock.sleep`, `clock.after`, `clock.every`, `http.fetch`, `process.run`, `process.spawn`, `settings.read`, `env.get`, `env.set` | `{ value }` o `{ deny }` |
| Eventi del motore chiamabili da `$` (`EventCalls`, L4713), con il proprio tipo di risultato | `tool.call`, `tool.check`, `command.run`, `config.set`, `prompt.submit`, `prompt.fill`, `prompt.suggest`, `prompt.compose`, `agent.spawn`, `session.append`, `session.send`, `session.compact`, `telemetry.log`, `telemetry.mark`, `ui.resolve`, `ui.scroll`, `ui.focus` | il risultato dell'evento (es. `ToolCallResult`, `{ deny }` incluso nei tipi) |
| Non sono eventi | `plugin.name`, `plugin.root`; `ui.ask` (è una `tool.call` di `AskUserQuestion` fatta "through every hook but the calling one") | - |

Forme di `e` che una policy vede (campi essenziali): `fs.read {path, as}`, `fs.write {path, text}`, `fs.list {path}`, `fs.exists {path}`, `fs.stat {path, resolve}`, `store.get {key}`, `store.set {key, value}`, `http.fetch {url, init?}`, `process.run {argv, init?}`, `process.spawn` = la richiesta stessa, `env.get {name}`, `env.set {name, value?}`, `mcp.call {server, tool, args}`, `model.complete` = `ModelCompleteInput` (con `prompt`/`system` uniti in stringa e `promptBlocks`/`systemBlocks`), `ui.toast {text, timeoutMs?}`, `ui.log {text, to}`, `tool.register` = spec registrata, `command.register` = `CommandSpec`, `agent.register` = `AgentSpec`. [verificato 2.1.296]

Esempio breve: policy che osserva chi chiama `process.run` (ricetta completa nella sezione 5, ricetta 8).

```ts
on('process.run', ($, e, next) => {
  $.ui.log(`${next.origin.plugin} runs ${e.argv[0]}`, { to: 'debug' })
  return next(e)
}).catch(($, e, next) => next.called ? next(e) : { deny: 'audit guard failed' })
```

Cosa vede una policy, osservato con `claude plugin test` sulla build 2.1.296 [verificato 2.1.296]:

- L'argomento attraversa come dato semplice (JSON): `$.ui.status(undefined)` arriva all'hook `ui.status` come `e.text === null`; `process.run` arriva come `{ "argv": [...], "init": { "timeoutMs": 20000 } }`.
- Un rifiuto compare nell'errore del chiamante come `HooksError: <plugin chiamante>: $.<nome>.<metodo>: <testo di deny>` (esempio: `HooksError: proc-mod: $.process.run: spawn ENOENT`).
- Un `$.agent.spawn` di plugin arriva agli hook come `{ "tool": "Agent", "prompt": ..., "description": ..., "run_in_background": true, "subagent_type": "<plugin>:<nome>" }`.

Effetti collaterali noti: un hook su un evento "operazione" che risponde `{ value }` senza `next` fa da finto host (utile nei test con `mock.*`); un hook che nega dopo aver chiamato `next(e)` su `config.set`/`state.set`/`env.set`/`agent.spawn` è riportato come fallito (changelog 2.1.292) [doc ufficiale].

<a id="s1-4"></a>
### 1.4 Regole del validatore statico

`claude plugin validate` e il caricamento leggono il modulo senza eseguirlo. "Claude Code refuses to load a mod that uses the mods API in a way this command can't read" [doc ufficiale]. Regole:

| Regola | Corretto | Rifiutato |
| :- | :- | :- |
| Scrivere ogni chiamata per intero | `$.store.get('notes')` | `const ui = $.ui; ui.log(...)` (errore `$.ui is used as a value`); `const { fs } = $` |
| `$` si può passare solo a una funzione dichiarata al livello superiore dello stesso file | `async function loadNotes($: EngineInterface) {...}` chiamata come `loadNotes($)` (il validatore scrive `$.store.get (via loadNotes)`) | passarlo a un metodo, a una funzione definita dentro l'hook, a una funzione importata da un altro file (errore: `$ is followed only into a function declared in this same file`; `tsc` NON lo segnala) |
| Nome evento di `on` come stringa letterale | `on('tool.call', ...)` | `on(name, ...)`; errore `the event name passed to on() is not a string literal` |
| Non oscurare `on` | usare il parametro di `register` | dichiarare un'altra variabile/parametro `on` in `register` (`"on" is declared again (shadowed)`) |
| Importazioni | solo relative nella cartella del plugin più il bare import `claude-code` | `import()` dinamico, `require`, pacchetti npm |
| `$.env.get/set` | nome come stringa letterale: `$.env.get('HOME')` | nome calcolato |
| `$.state` | `plugin` e `key` letterali; solo l'`id` di un membro di famiglia può essere calcolato; dichiarare il valore nel file `types` | chiavi calcolate; `var` di primo livello riassegnata per leggere lo stato (rifiutata dal 2.1.292) |
| Evento scritto male | - | `"tool.calls" is not an event` |

Messaggi esatti stampati da `claude plugin validate` 2.1.296 per i casi sbagliati (provati uno per uno) [verificato 2.1.296]:

| Codice sbagliato | Messaggio (parte iniziale) |
| :- | :- |
| `const ui = $.ui;` | `$.ui is used as a value (a noun of $ bound, passed or read); $ is always spelled $.noun.event(...) at the call site, on is always on("<event>", hook), and next.to always next.to(e, "<tier>")` |
| `$.ui[k]('x')` | lo stesso messaggio `$.ui is used as a value` |
| `const { fs } = $;` | `$ itself is bound to a name (bound, passed, spread, returned or read); ...` |
| `obj.m($)` (metodo) | `$ itself is passed as an argument (bound, passed, spread, returned or read); ...` |
| `helper($)` con `helper` definita dentro `register` | `$ is passed to "helper", which is not a function declared at the top of this file (a function declaration, or a const bound to one); $ is followed nowhere else; ...` |
| `helper($)` con `helper` importata | `$ is passed to "helper", imported from "./helper.ts": $ is followed only into a function declared in this same file, never across an import; ...` |
| `$.env.get(name)` | `$.env.get takes a literal name as its first argument, so the variables a module reads and writes can be listed (got the variable name); ...` |

Esempio di uscita corretta (ricetta 3): `./register.ts hooks: session.start, command.run{command=recap}` e `./register.ts calls: $.clock.after (via forkWithin), $.command.register, $.model.fork (via forkWithin)`. Le righe `gating hook with .catch:` / `gating hook without .catch:` sono informative, non errori.

Regole collegate:

- `import type { Register, EngineInterface } from 'claude-code'` è ammesso (è il bare import). [verificato 2.1.296]
- Una closure che usa `$` direttamente dentro un hook (il callback di `$.clock.every`, l'esecutore di una `new Promise`) è accettata dal validatore (provato nelle ricette 2, 3, 6, 10) e non si tratta come "passare `$`". Una funzione di primo livello che riceve `$` come parametro è accettata anche se è una `const` legata a una funzione. [verificato 2.1.296]
- Architettura consigliata dalla community: un nucleo puro senza `$` più un solo file "adattatore" che tocca `$`, perché il validatore non segue `$` nei file importati. [dedotto] (rabe, devtools, flightdeck)
- Da 2.1.290 `validate` stampa anche le righe `gating hook with .catch:` / `gating hook without .catch:` per gli hook che possono rifiutare qualcosa, e `answers its own command:` per un `command.run` che risponde al proprio comando. [doc ufficiale: changelog]

<a id="s1-5"></a>
### 1.5 Ambiente di esecuzione

- Nessun DOM e nessun Node: tutto ciò che sta fuori si raggiunge con `$`. Niente timer (`setTimeout` non esiste: usare `$.clock`), niente `eval` e `new Function` su stringa (lanciano), niente `WebAssembly` ("a module that needs compiled code runs it in a process of its own through `$.process.run`"). [verificato 2.1.296]
- Globali disponibili: `h` e `Fragment` (JSX classico), il namespace JSX, API web come `URL`, `TextEncoder`, `AbortController`, `crypto.subtle`. [verificato 2.1.296]
- `console` non è dichiarato dalla libreria `es2023` della tsconfig consigliata: per il log usare `$.ui.log(testo, { to: 'debug' })`. [dedotto]
- Le variabili a livello di modulo si perdono a ogni hot reload (`register` e `session.start` rigirano); lo stato che deve sopravvivere va in `$.state` (sessione) o `$.store` (disco). I timer di `$.clock` sono annullati dal reload. [verificato 2.1.296]
- Sotto `claude plugin test`, `$` è quello del motore più `$.ui.mount/press/input/select` e `$.classic`; `mock.clock`, `mock.store`, `mock.env`, `mock.session` rispondono dalla memoria. Il test kit non può sollevare una tool call di subagente né un controllo di permesso. [verificato 2.1.296]
- Nel test kit ogni chiamata `$` che nessuno risponde lancia `HooksError: no implementation for <evento>` (per esempio `no implementation for clock.now`, `no implementation for session.start`): ogni test deve stubbare con `on('<evento>', ...)` gli eventi che il mod usa, oppure usare `mock.*`. Un `agentId` è "Set by core": uno stub di `agent.spawn` che risponde senza core non lo produce, quindi il flusso completo di uno spawn non è provabile nel kit. Il `$` del corpo del test non ha il nome `process` (`$.process.run` è `undefined` lì: i comandi si provocano con `$.command.run`, le tool call con `$.tool.call`). [verificato 2.1.296] Dettagli e messaggi in 07.

<a id="s1-6"></a>
### 1.6 Cosa rigetta e cosa risolve

Regola generale: i metodi rigettano solo per richieste che il motore rifiuta di inviare o per un `{ deny }` di una policy; i fallimenti "normali" arrivano come valore. Mai assumere che una chiamata riuscita significhi esito positivo.

| Metodo | Esito "normale" senza rigetto | Rigetta quando |
| :- | :- | :- |
| `$.model.complete` | `{ isAnswered: false, reason: 'api-error' \| 'empty-reply' \| 'aborted', ... }` | richiesta rifiutata dal motore (modello bloccato, `maxTokens` oltre il limite, `timeoutMs` non valido, effort fuori dai cinque livelli); `{ deny }` di un hook |
| `$.model.fork` | idem più `reason: 'nothing-to-fork'` | come sopra |
| `$.model.classify` | `undefined` se la risposta non nomina nessuna etichetta | richiesta fallita, abort, risposta senza testo ("naming the cause") |
| `$.process.run` | qualunque `exitCode`, anche non zero (un figlio terminato da segnale legge 1) | il comando non parte, o è ancora vivo al timeout |
| `$.http.fetch` | qualunque `status`, con `ok: false` fuori da 2xx | rete irraggiungibile, policy di web-fetch dell'organizzazione, `auth` rifiutato, corpo oltre 4 MiB [doc ufficiale] / [dedotto] |
| `$.mcp.call` | `{ isError: true, content }` se il tool MCP segnala errore [dedotto] | server non connesso/sconosciuto [dedotto] |
| `$.mcp.connect` | `{ isConnected: false, reason, message }` | - |
| `$.fs.*` | `$.fs.exists` risolve `false` | file mancante (`ENOENT`), oltre 4 MiB, posizione di rete, errore del SO con errno; `exists` rigetta solo per posizioni di rete |
| `$.store.set` | - | funzione, ciclo, store oltre 4 MiB di JSON |
| `$.tool.call` | `{ deny }` o `{ result, isError: true, ... }` | nessun tool con quel nome, chiamata abortita |
| `$.tool.register`, `$.agent.register`, `$.command.register` | - | prima che la sessione sia legata (cioè prima di `session.start`); spec rifiutata dallo schema; nome di comando built-in; `{ deny }` di un hook |
| `$.command.run` | - | nome sconosciuto; chiamata dentro un hook su cui il turno sta aspettando |
| `$.config.set` | `{ deny }` (riga bloccata, valore non valido, hook che rifiuta) | chiave inesistente |
| `$.session.send` | `{ isDelivered: false, reason }` | `{ deny }` di un hook [dedotto] |
| `$.session.append` | `{ deny }` | riga/blocco non ammessi, `agentId` senza loop in corso, run non modellabile da plugin |
| `$.session.compact` | `{ skip }` se vietata | un turno è in corso |
| `$.turn.abort` | - | `turnId` diverso dal turno in corso |
| `$.prompt.fill`/`suggest` | `isFilled: false` / `isShown: false` | `{ deny }` di un hook [dedotto] |
| `$.ui.ask` | - | dialogo chiuso dall'utente, esecuzione `-p` (nessun dialogo) |
| `$.ui.open`, `copy`, `notify` | `isPlaced: false`, `isCopied: false`, `isSent: false` con `reason` | `{ deny }` di un hook, scrittura fallita (`notify`) |
| `$.clock.sleep` | - | `signal` abortito (rigetta subito) |
| `$.audio.play`/`speak` | - | clip non riproducibile, sintetizzatore assente, voce non installata |

<a id="s1-7"></a>
### 1.7 Guida rapida: quale API per quale bisogno

| Bisogno | API | Nota |
| :- | :- | :- |
| Dare al modello uno strumento servito dal mod | `$.tool.register` + hook `tool.call` | rispondere senza `next` salta il prompt di permesso |
| Definire un subagente | `$.agent.register`, poi `$.agent.spawn` | spawn sempre in background; risposta nel `turn.complete` |
| Una domanda al modello senza storia né tool | `$.model.complete` (`timeoutMs` consigliato) | non rigetta per errori del provider |
| Una domanda sul transcript corrente (stessa cache) | `$.model.fork` | nessun annullamento: fare la corsa con `$.clock.after` |
| Scegliere tra etichette | `$.model.classify` | rigetta se la richiesta fallisce |
| Slash command | `$.command.register` in `session.start` + hook `command.run` | registrare i comandi per ultimi o in `try` |
| Eseguire un programma | `$.process.run` (corto) / `$.process.spawn` (flusso) | argv, nessuna shell |
| Rete | `$.http.fetch` | nessun timeout nativo: corsa con `$.clock.after` |
| Persistenza tra sessioni | `$.store` | non atomico; una chiave per elemento |
| Stato che il disegno legge | `$.state` | vedi 06 |
| Lavoro periodico | `$.clock.every` / `$.clock.after` | persi al reload: riarmare in `session.start` |
| Avviare un turno da un job | `$.prompt.submit` | in coda fino a sessione inattiva; non attenderlo in un handler durante il lavoro |
| Aggiungere una riga al contesto | `$.session.append` | solo blocchi di testo |
| Mostrare qualcosa senza turno | `$.ui.status`, `$.ui.toast`, `$.ui.log`, `$.ui.notify` | vedi tabella `$.ui` |
| Leggere configurazione di Claude Code | `$.settings.read` | nessun filtro: redigere i segreti |

<a id="s2"></a>
## 2. Catalogo per namespace

Ordine dell'interfaccia (`CoreEngineInterface`, L2321-3618). Per ogni nome: tabella dei metodi con firma esatta [verificato 2.1.296], parametri e limiti, errori, sicurezza, differenze Windows/POSIX, esempio breve. I tipi citati (`ToolSpec`, `AgentSpec`, `Timer`, `EngineInterface`, ...) sono esportati da `claude-code`. Gli esempi dei paragrafi assumono `import type { EngineInterface, Register, Timer } from 'claude-code'` in testa al file e sono frammenti: le ricette complete e controllate sono nella sezione 5.

<a id="n-plugin"></a>
### 2.1 `$.plugin`

```ts
plugin: { name: string; root: string }   // L2325-2335
```

| Membro | Significato |
| :- | :- |
| `name` | Nome da `plugin.json`; compare nelle righe di log di debug e di `$.ui.log` e compone i nomi `mcp__<name>__<tool>` e `<name>:<agent>` |
| `root` | Cartella del plugin (quella con `plugin.json`), percorso assoluto |

- Non sono chiamate e non sono eventi: si leggono in modo sincrono. [verificato 2.1.296]
- Un file distribuito col plugin si legge con `$.fs.read(`${$.plugin.root}/hooks/weights.bin`, { as: 'bytes' })`. [verificato 2.1.296]
- Windows: il separatore che `root` contiene non è dichiarato. Per confronti di percorso normalizzare entrambi i separatori (`\` e `/`) e la maiuscolezza della lettera di unità. [dedotto]
- `name` è il nome del manifest: con `--plugin-dir` la chiave in `pluginConfigs` è `<name>` oppure `<name>@inline` [doc ufficiale], ma il nome del tool resta `mcp__<name>__...`.

<a id="n-ui"></a>
### 2.2 `$.ui` (parti non grafiche)

`resolve` e `blit` si limitano a elencare: il loro uso (tabelle di elementi, `ui.render`, `Raster`, `Image`) è in 05.

| Metodo | Firma | Ritorno |
| :- | :- | :- |
| `notice` | `(tool_use_id: string, text: string \| undefined) => void` | niente |
| `invalidate` | `(event: InvalidatableEventName) => void` | niente |
| `log` | `(text: string, options?: UiLogOptions) => void` | niente |
| `ask` | `(question: string, options?: readonly string[] \| AskOptions) => Promise<string>` | etichetta scelta |
| `toast` | `(text: string, options?: ToastOptions) => void` | niente |
| `notify` | `(text: string, options?: NotifyOptions) => Promise<UiNotifyResult>` | esito |
| `status` | `(text: string \| undefined) => void` | niente |
| `open` | `(pane: PaneOpenArgs) => Promise<UiOpenResult>` | `{ isPlaced }` |
| `close` | `(pane: PaneCloseArgs) => Promise<void>` | niente |
| `panes` | `() => Promise<readonly UiPane[]>` | pannelli del plugin |
| `scroll` | `(args: UiScrollArgs) => Promise<UiScrollResult>` | `{}` o `{ deny }` |
| `focus` | `(args: UiFocusArgs) => Promise<UiFocusResult>` | `{}` o `{ deny }` |
| `copy` | `(args: UiCopyArgs) => Promise<UiCopyResult>` | `{ isCopied }` |
| `selection` | `() => Promise<UiSelection \| undefined>` | `{ text, requestId? }` o `undefined` |
| `resolve`, `blit` | vedi 05 | - |

Parametri e comportamento [verificato 2.1.296]:

- `notice(tool_use_id, text)`: una riga sotto il dialogo aperto per quella chiamata; `undefined` la toglie; il core la toglie quando la chiamata si risolve. Una chiamata non aperta è rifiutata, come lo è la `$.tool.call` di un altro plugin. Il dialogo dei permessi non si ridisegna: un plugin vi "aggiunge contesto" con `notice`.
- `invalidate(event)`: `event` è uno tra `'ui.render' | 'prompt.section' | 'prompt.context' | 'prompt.attachment' | 'tool.describe' | 'command.describe' | 'config.describe'`. Per `ui.render` ridisegna le istanze selezionabili dai matcher del plugin, al massimo 10 al secondo (30 per riquadro mostrato, banda espansa e suggerimento del prompt; chiamate ravvicinate si fondono). Non serve per le letture di `$.state` durante il disegno.
- `log(text, { to })`: `to` è `'transcript'` (predefinito: riga attenuata, non inviata al modello, presente anche nel log di debug) o `'debug'` (solo log di debug, fino a 10.000 caratteri per riga). Il terminale disegna i primi 2.000 caratteri, una superficie remota 10.000. In `-p`/SDK arriva come `ui_log`. L'evento `ui.log` ha `e.to` riscrivibile da un hook sopra.
- `ask(question, options)`: apre il dialogo AskUserQuestion del motore e risolve con l'etichetta scelta, con le etichette unite da virgola (`multiSelect`), o con il testo libero scritto sotto "Other" (confrontare quindi con le etichette esatte). Rigetta se il dialogo è chiuso e in `-p`. `AskOptions = { options?: readonly string[] (2-4 etichette; meno di 2 sono completate con Yes/No); header?: string (max 12 caratteri); multiSelect?: true }`.
- `toast(text, { timeoutMs })`: predefinito 4.000 ms; pila in alto a destra; primi 2.000 caratteri (10.000 remoto); non tocca transcript né modello. Aspetta (timer non avviato) mentre è mostrato un riquadro aperto con `holdToasts`; oltre 50 in attesa i più vecchi escono.
- `notify(text, { title })`: notifica nativa sul canale `preferredNotifChannel` dell'utente, dopo i suoi hook classici `Notification`. Titolo predefinito: nome del plugin. Esito `{ isSent: true, channel: 'iterm2' | 'iterm2_with_bell' | 'kitty' | 'ghostty' | 'terminal_bell' }` oppure `{ isSent: false, reason: 'disabled' | 'no-channel' | 'no-surface' | 'refused' }`. `no-surface` vale per `-p`, SDK, app desktop, sessione non ancora legata, processo in uscita. `terminal_bell` suona e non mostra né testo né titolo. Nessun limite di frequenza. Attenzione: la notifica è sentita sia dagli hook `ui.notify` sia dagli hook `classic.Notification`; due mod che notificano di nuovo da un timer quando ne sentono una "si fanno eco senza fine: nulla nel motore li ferma".
- `status(text)`: la riga di stato del plugin sotto il prompt; `undefined` la toglie; primi 2.000 caratteri (10.000 remoto). Il web aggiunge che inizia con un glifo di avviso e il nome del mod. [doc ufficiale]
- `open(pane)`: `PaneOpenArgs = { id: string (1-64 tra lettere, cifre, _ e -); title?: string; focus?: true; closeOnEscape?: true; holdToasts?: true; rows?: number; columns?: number }`. Un riquadro per `id` (riaprire cambia il titolo). Esito `{ isPlaced: true }` o `{ isPlaced: false, reason: string }`. Se l'apertura risponde a un input dell'utente (comando digitato, pressione) è collocata a qualunque larghezza; se non richiesta, solo da 144 colonne (110 per un id che l'utente ha già aperto da questo plugin), altrimenti "waits undrawn"; con `-p` tutti collocati. `closeOnEscape` accetta solo `true` o assenza (`false` è rifiutato).
- `close({ id })`: chiude un riquadro del plugin; un id non aperto è ignorato; l'evento `ui.close` ha `origin.kind` `plugin` | `person` | `unload`.
- `panes()`: solo i riquadri propri, `UiPane = { id, title, isShown, isFocused, isPlaced }`, in ordine di apertura.
- `scroll` / `focus`: porta qualcosa in vista / sposta l'anello di focus in un sito del plugin. Risolvono `{}` o `{ deny }`.
- `copy({ text, surface })`: appunti della superficie nominata (una pressione passa `e.surface`); esito `{ isCopied: true }` o `{ isCopied: false, reason: 'no-surface' | 'no-clipboard' | 'refused' }`. Nel terminale usa lo strumento di appunti della macchina e OSC 52; OSC 52 non restituisce conferma, quindi `true` può essere ottimistico.
- `selection()`: l'ultima selezione col mouse nel terminale a schermo intero (o nella pagina dell'host per l'app desktop); `undefined` se non c'è selezione, a schermo intero spento, in `-p`.

Sicurezza: `notify` e `copy` scrivono fuori dal processo (notifica di sistema, appunti). `ui.log` con `to: 'debug'` tiene una riga fuori dallo schermo. Un mod con `ui.render{component=AskUserQuestion}` può ridisegnare il dialogo di domanda (vedi 08).

Windows vs POSIX: `copy` usa pbcopy, wl-copy, xclip, PowerShell, buffer tmux a seconda della piattaforma [doc ufficiale]. I canali di `notify` sono definiti per terminali specifici (iTerm2, kitty, Ghostty, campanello): su Windows controllare sempre `isSent`. [dedotto]

Esempio breve (comando che apre un riquadro, adattato dal d.ts; `immediate` e riquadri: vedi 05):

```ts
on('session.start', async ($, e, next) => {
  await $.command.register({ name: 'clock', description: 'Open the clock pane' })
  return next(e)
})
on('command.run', { command: 'clock' }, async $ => {
  const opened = await $.ui.open({ id: 'clock', title: 'Clock', focus: true, closeOnEscape: true })
  if (!opened.isPlaced) $.ui.toast(`clock: ${opened.reason}`)
  return {}
})
```

Esempio: conferma con ripiego non interattivo.

```ts
async function confirm($: EngineInterface, question: string): Promise<boolean> {
  try {
    return (await $.ui.ask(question, ['Yes', 'No'])) === 'Yes'
  } catch {
    return false // dialogo chiuso, oppure esecuzione -p senza nessuno che risponda
  }
}
```

<a id="n-model"></a>
### 2.3 `$.model`

```ts
model: {
  complete: (request: ModelCompleteRequest, options?: ModelCompleteOptions) => Promise<ModelCompleteResult>  // L2624
  fork:     (request: ModelForkRequest) => Promise<ModelForkResult>                                          // L2643
  classify: (text: string, labels: readonly string[], options?: ClassifyOptions) => Promise<string | undefined> // L2662
}
```

`ModelCompleteRequest` (L6178-6239) [verificato 2.1.296]:

| Campo | Tipo | Regole |
| :- | :- | :- |
| `model` | `string` (obbligatorio) | alias (`haiku`) o id completo; risolto e controllato contro l'allowlist come un valore di `--model`. Non esiste `'inherit'` qui (è valido solo in `AgentSpec`) [dedotto] |
| `prompt` | `string \| readonly { text: string; cache?: true }[]` | l'unico messaggio utente; i blocchi sono inviati in ordine |
| `system` | stessa forma, opzionale | segue il blocco di identità della CLI; predefinito nessuno |
| `maxTokens` | `number` | predefinito 1024; intero positivo fino al minimo tra il limite di output del modello e 64.000; oltre è rifiutato citando il limite |
| `effort` | `'low' \| 'medium' \| 'high' \| 'xhigh' \| 'max'` | predefinito quello del modello; inviato dove il modello lo prende, scartato altrove; un valore fuori dai cinque livelli è rifiutato |
| `timeoutMs` | `number` | intero positivo `<= 2147483647`; oltre il tempo la chiamata si risolve `aborted` e la richiesta è abbandonata; predefinito nessun limite |

`ModelCompleteOptions = { signal?: AbortSignal }`: l'abort risolve `reason: 'aborted'`.

`ModelCompleteResult` (L6252-6336):

| Ramo | Forma |
| :- | :- |
| Risposta | `{ isAnswered: true, text: string, usage: ModelUsage }` |
| Errore API | `{ isAnswered: false, reason: 'api-error', status: number \| null, error: ModelApiError, usage }` |
| Risposta vuota | `{ isAnswered: false, reason: 'empty-reply', usage }` |
| Interrotta | `{ isAnswered: false, reason: 'aborted', usage }` (`signal`, `timeoutMs`, dispatch abbandonato) |

`ModelUsage = { input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens }` (numeri). `ModelApiError` classifica l'errore (`authentication_failed`, `billing_error`, `invalid_request`, `model_not_found`, `rate_limit`, `overloaded`, `server_error`, `unknown`); il testo dell'errore non è mai esposto; `rate_limit`, `overloaded`, `server_error` possono risolversi da soli, gli altri no.

Comportamento:

- `complete`: un solo completamento di testo tramite il client e le credenziali della sessione. Niente tool, niente storia, nessun system prompt oltre il blocco di identità e `request.system`. La risposta torna intera, non in streaming (un provider chiude una simile richiesta a dieci minuti, da cui il tetto 64.000). Usa il piano o la chiave API dell'utente. Il tempo dentro la chiamata non pesa sul budget dell'hook: l'unico limite è `timeoutMs`.
- Cosa fallisce e cosa no: vedi tabella 1.6. In sintesi, gli errori del provider arrivano come `isAnswered: false`; rigetta solo una richiesta che il motore rifiuta di inviare (modello bloccato, tetto sbagliato, `timeoutMs` non valido, effort fuori scala) o un `{ deny }`.
- Cache: mettere per primo il testo ripetuto in ogni chiamata e marcare l'ultimo blocco con `cache: true`; ciò che segue l'ultimo segno si paga intero ogni volta. Leggere `usage.cache_creation_input_tokens` (chiamata che scrive) e `usage.cache_read_input_tokens` (chiamate entro cinque minuti). Un segno in più di quanti ne accetta l'API torna come `api-error` con `status` 400. Su Bedrock, Vertex, Foundry o dietro un gateway il testo fisso va all'inizio di `prompt`, senza segno in `system`. [verificato 2.1.296] (cache nei blocchi: dal 2.1.292 [doc ufficiale])
- `fork({ prompt })`: una domanda senza tool sul transcript della sessione "as the main thread last sent it" (stesso modello, system prompt, messaggi; tool negati), così che l'API serva il prefisso dalla cache. Rami in più: `{ isAnswered: false, reason: 'nothing-to-fork' }` (sessione nuova prima della prima risposta; subito dopo `/clear`; ripresa che riparte da zero). Il prefisso è fatturato di nuovo se la voce di cache è scaduta o dopo `/model`. `aborted` qui significa che il turno il cui hook ha fatto il fork è stato interrotto. Nessun parametro di annullamento. Misure di terzi (ctx-handoff, 2.1.292-295): un fork su 800k token ha richiesto circa 28 s; un'issue aperta riferisce che un fork lanciato da un plugin non riusa la cache del genitore (#100699). [dedotto]
- `classify(text, labels, { model? })`: un completamento con prompt fisso da classificatore; `text` è dato, non istruzione; risolve l'etichetta oppure `undefined` se la risposta non ne nomina nessuna; "A failed request, an abort or a reply with no text rejects"; modello predefinito: il piccolo modello veloce del motore.

Sicurezza e costi: ogni chiamata spende il piano o la chiave dell'utente; non esiste un tetto di spesa o di numero di chiamate per sessione nel d.ts (solo `maxTokens` e `timeoutMs` per chiamata). `fork` invia al provider il prefisso completo del transcript, come il thread principale. Un hook su `model.complete` vede `prompt`/`system` uniti e `promptBlocks`/`systemBlocks`: una policy può rifiutare per contenuto. [verificato 2.1.296]

Windows vs POSIX: nessuna differenza dichiarata.

Esempio (dalla pagina web `/triage`, firma ricontrollata sul d.ts):

```ts
const r = await $.model.complete({
  model: 'haiku',
  system: 'Reply with one word: bug, feature, or question.',
  prompt: e.args,
  maxTokens: 20,
  timeoutMs: 15000,
})
return { text: 'Label: ' + (r.isAnswered ? r.text.trim() : 'unknown') }
```

Modello "corsa con scadenza" per `fork`: ricetta 3 (sezione 5).

<a id="n-audio"></a>
### 2.4 `$.audio`

```ts
audio: {
  play:  (clip: AudioClip, options?: PlayOptions) => Promise<void>          // L2683
  speak: (text: string, options?: SpeakOptions) => Promise<SpeakResult>      // L2697
}
```

| Tipo | Forma |
| :- | :- |
| `AudioClip` | `{ asset: string }` (file del plugin, relativo alla sua cartella, niente `.` iniziale né `/` iniziale) \| `{ url: string }` (il motore lo scarica, rifiutato come `$.http.fetch` lo rifiuterebbe) \| `{ base64: string; mime: string }` |
| `PlayOptions` | `{ shouldLoop: true; gain?: number; signal: AbortSignal }` (il ciclo richiede il segnale che lo ferma) \| `{ shouldLoop?: false; gain?: number; signal?: AbortSignal }`; `gain` 0..4, predefinito 1 |
| `SpeakOptions` | `{ voice?: string }` (nome esatto della voce di sistema, es. `Samantha`) |
| `SpeakResult` | `{ via: 'system' }` |

- `play`: parte subito; le clip non sono accodate (due chiamate suonano insieme); risolve a riproduzione finita o saltata; rigetta, nominando la causa, se la clip non si può riprodurre. [verificato 2.1.296]
- `speak`: sintetizzatore della piattaforma, testo semplice, primi 4.096 caratteri, enunciati accodati tra loro; risolve a enunciato finito; rigetta se manca un sintetizzatore, la voce non è installata o l'enunciato è fallito. [verificato 2.1.296]
- Windows/POSIX: `afplay` e `say` su macOS; "a Linux or Windows terminal, having no player, plays nothing" (per `play`). Su Windows nessun suono. Per `speak` il sintetizzatore è "di sistema" ma solo macOS (`say`) è nominato: non contare su Windows. Non usare l'audio per segnalazioni indispensabili. [verificato 2.1.296] / [dedotto]
- Sicurezza: `{ url }` fa scaricare al motore da un indirizzo scelto dal mod; `{ asset }` resta nella cartella del plugin.

```ts
try { await $.audio.play({ asset: 'sounds/done.wav' }) } catch { /* nessun player: ignorare */ }
```

<a id="n-mcp"></a>
### 2.5 `$.mcp`

```ts
mcp: {
  call:    (server: string, tool: string, args?: Record<string, unknown>) => Promise<McpToolResult>  // L2724
  connect: (server: string) => Promise<McpConnectResult>                                              // L2739
}
type McpConnectResult = { isConnected: true; server: string }
  | { isConnected: false; reason: 'unlisted' | 'unapproved' | 'disabled' | 'policy' | 'auth' | 'failed'; message: string }
```

- `call`: usa "the engine's own connection and credentials"; un server `cached` viene collegato al primo uso. Nessun prompt di permesso: "the plugin's call, seen by the hooks above it, is the grant". Argomenti posizionali, non la forma `{ tool: 'mcp__server__tool' }` che vede un hook `tool.call`. `server` come lo elenca `/mcp` (`claude.ai Gmail`) o con la grafia del nome di tool (`claude_ai_Gmail`). `McpToolResult = { content: McpContentBlock[], isError: boolean, structuredContent? }`. [verificato 2.1.296]
- `connect`: collega uno dei server MCP elencati nel manifest del proprio plugin, se la sessione non l'ha già fatto (un server elencato entra comunque all'avvio: "listing a server defers nothing: to hold its tools back, refuse their calls at `tool.check`"); risolve il nome che `call` accetta (di solito `plugin:<plugin>:<server>`) oppure una ragione di rifiuto con frase. [verificato 2.1.296]
- Sicurezza: è uno dei punti più potenti, perché salta il prompt di permesso: un mod di policy deve guardare `mcp.call` (campi `server`, `tool`, `args`). Due issue aperte (#99214, #100575) riferiscono che in auto mode un `$.mcp.call`/`$.tool.call` annidato è rifiutato se nessuna regola `allow` lo copre. [dedotto: da elenco di issue]
- Windows: nessuna differenza dichiarata (i server MCP stdio sono processi dell'host: vedi 09 per i comandi `.cmd`).

```ts
const { content, isError } = await $.mcp.call('claude.ai Gmail', 'create_draft', { to, subject })
if (isError) $.ui.toast('draft failed')
```

<a id="n-session"></a>
### 2.6 `$.session`

```ts
session: {
  messages:  SessionMessagesCall                                        // L2778
  cwd:       () => Promise<string>                                      // L2782
  root:      () => Promise<string>                                      // L2790
  model:     () => Promise<string>                                      // L2794
  turns:     () => Promise<number>                                      // L2799
  id:        () => Promise<string>                                      // L2803
  repo:      () => Promise<SessionRepo | null>                          // L2811
  surfaces:  () => Promise<readonly RenderSurface[]>                    // L2823
  surface:   () => Promise<RenderSurface | null>                       // L2831  @deprecated
  usage:     (args?: SessionUsageArgs) => Promise<SessionUsage>         // L2853
  version:   () => Promise<SessionVersion>                              // L2870
  compact:   EventCalls['session']['compact']                           // L2882  (input?: SessionCompactArgs) => Promise<SessionCompactResult>
  send:      EventCalls['session']['send']                              // L2896  (input: SessionSendArgs) => Promise<SessionSendResult>
  append:    (args: SessionAppendArgs) => Promise<SessionAppendResult>  // L2908
  authorize: () => Promise<SessionAuthorization>                        // L2920
}
```

| Metodo | Significato e forma |
| :- | :- |
| `cwd()` / `root()` | cartella di lavoro della sessione / radice del progetto (assolute); `root` si sposta con `/cd`, cambio cartella dell'host o spostamento di worktree, non con un `cd` di shell |
| `model()` | modello del ciclo principale come lo mostra `/model` |
| `turns()` | prompt inviati dall'utente in questa sessione |
| `id()` | nome del file di transcript |
| `repo()` | `{ root, remote: string \| null, internal: boolean, name: string \| null } \| null` |
| `surfaces()` | `'terminal' \| 'desktop' \| 'mobile' \| 'vscode'`; vuota in un `-p` semplice. `surface()` è deprecata: usare `surfaces()` |
| `usage(args?)` | `{ startedAt, context: { tokens?, window, percent?, breakdown? }, rateLimits: SessionRateLimit[], cost?: { usd } }`; `args = { breakdown?: 'full' \| 'summary'; columns?: number }`; la chiamata semplice è gratuita; `'full'` fa una richiesta di conteggio token per ogni tool e file di memoria come `/context`, `'summary'` stima in locale; `rateLimits` vuoto fuori da un abbonamento; `kind` = `five_hour` \| `seven_day` \| `spend_limit` |
| `version()` | `{ version: string; base?: string; builtAt?: string }` |
| `messages(...)` | `()` -> righe `SessionMessage[]` `{ role, text, toolUses, toolResults?, handle? }`; `({ as: 'api' })` -> `ApiMessage[]` `{ role, content }`; `({ agentId })` -> righe o `{ deny: string }` (mai il principale); al massimo le 4.096 voci più recenti (la forma API apre su un messaggio utente) |
| `compact({ instructions? })` | la stessa chiamata di `/compact`, tra un turno e l'altro, trigger `plugin`, attraversa tutti gli hook tranne il chiamante; risolve `SessionCompacted` (`{ messages, tokensBefore?, tokensAfter?, usage?, skip?: undefined }`) oppure `{ skip: string }` se vietata; rigetta mentre un turno gira |
| `send({ to, text })` | `to`: stringa (nome / id agente / indirizzo `from` ricevuto) \| `{ sessionId }` (una sessione dell'utente in esecuzione, o id Remote Control/cloud `session_...`) \| `{ agentId }` (subagente o compagno; un subagente finito è ripreso dal transcript); risolve `{ isDelivered: true }` quando accodato o `{ isDelivered: false, reason }`; al ricevente appare come messaggio di un pari, con `origin.plugin` il tuo plugin |
| `append({ message, agentId? })` | scrive DAVVERO una riga: `message: { type: 'user' \| 'system', content: ApiContentBlock[] }`; solo blocchi di testo in questa versione; riga utente meta che il modello legge, oppure avviso che il modello non legge; origine `{ kind: 'plugin', name }`, porta `note`; risolve `{ message, uuid }` oppure `{ deny }`; rigetta per altre righe/blocchi, `agentId` senza loop in corso, run non modellabile; un hook sopra può rifiutare con `{ deny }` (allora non scrive nulla) |
| `authorize()` | `{ handle: string; kind: 'bearer' \| 'api-key' } \| null`; maniglia opaca per la credenziale Anthropic (`null` senza credenziale first-party: provider 3P, gateway, nessun login); "the secret never reaches the plugin"; si spende solo con `$.http.fetch(url, { auth: handle })` verso un host first-party in https |

[verificato 2.1.296]

Note:

- `messages` esporta tutto il transcript: l'esempio ufficiale del d.ts invia la forma API a un URL di audit con `$.http.fetch`. Chi legge il codice di un mod terzo deve trattare `session.messages` + `http.fetch` insieme come potenziale esfiltrazione. [verificato 2.1.296]
- `append` è l'unico modo per mettere nel contesto una riga che il modello leggerà senza avviare un turno (per un turno: `$.prompt.submit`).
- Dal 2.1.296 i metodi `$` serviti da un plugin girano nella cartella di lavoro dell'agente chiamante, non in quella della sessione principale. [doc ufficiale: changelog]
- Windows: `cwd`/`root` restituiscono percorsi di piattaforma; non assumere `/`.

```ts
const { context } = await $.session.usage()
if ((context.percent ?? 0) >= 85) {
  const r = await $.session.compact({ instructions: 'Keep the open TODOs' })
  if (r.skip !== undefined) $.ui.toast('compact skipped: ' + r.skip)
}
```

<a id="n-turn"></a>
### 2.7 `$.turn`

```ts
turn: { abort: (input: OpEventOf['turn.abort']) => Promise<void> }   // L2938, input = { turnId: string }
```

- Annulla il turno del modello in corso il cui id `turn.start` ha consegnato al plugin; i tool in corso sono fermati; nessun marcatore di interruzione. Rigetta, nominando entrambi gli id, se `turnId` non è quello del turno in corso. [verificato 2.1.296]
- Uso tipico: `on('turn.start', ($, e, next) => { held = e.turnId; return next(e) })`, poi `await $.turn.abort({ turnId: held })` da un timer o da un comando. Se `held` è scaduto, rigetta: avvolgere in `try`.

<a id="n-prompt"></a>
### 2.8 `$.prompt`

```ts
prompt: {
  submit:  EventCalls['prompt']['submit']                                 // L2956  (input: PromptSubmitArgs) => Promise<PromptSubmitResult>
  read:    () => Promise<PromptBox>                                       // L2967
  fill:    (input: PromptFillArgs) => Promise<PromptFilled>               // L2981
  suggest: EventCalls['prompt']['suggest']                                // L2993
  compose: EventCalls['prompt']['compose']                                // L3005
}
```

| Metodo | Forma e regole |
| :- | :- |
| `submit({ text, asUser?, attachments? })` | accoda un prompt che avvia un turno proprio "once the session is idle" (mai incorporato in un turno in corso; la chiamata si risolve quando il turno parte, non quando finisce). Risultato `{ text, context?, origin? }` oppure `{ drop: string }`. Attraversa tutti gli hook tranne il chiamante, `origin = { kind: 'plugin', name }`. Il modello lo legge dopo l'introduzione "The <plugin> plugin sent a message"; con `asUser: true` la cornice manca (origine `{ kind: 'plugin', name, asUser: true }`) e `@file`/immagini incollate non sono espansi |
| `read()` | `{ text: string; cursor: number }` (offset UTF-16); non rigetta; `{ text: '', cursor: 0 }` dove non c'è un riquadro (`-p`, SDK) |
| `fill({ text, mode?, decorations? })` | `mode`: `'replace'` (predefinito) \| `'append'` \| `'insert'` (al cursore). Esito `{ isFilled, refusal?: 'no_composer' \| 'dialog', text, cursor }`; `isFilled: false` sotto un dialogo o in modalità headless. Per dare testo al modello CON il prossimo prompt usare il `context` di un hook `prompt.submit`, non `fill` |
| `suggest({ text })` | propone `text` come suggerimento attenuato (Tab per accettarlo); risolve `{ isShown: boolean }`; `{ isShown: false }` se il box ha testo, un turno gira o si è headless |
| `compose(facts?)` | le sezioni del system prompt per i fatti dati, composte per nessun destinatario (non scrive nulla). `facts` è un `Partial` di `{ model: string; promptModel: string; surfaces: readonly RenderSurface[]; tools: readonly string[]; outputStyle: { name, isKeepingCodingInstructions } \| null; traits: readonly PromptComposeTrait[] }`; risolve `{ sections: readonly PromptComposeSection[] }` |

[verificato 2.1.296]

Regole pratiche:

- Non fare `await $.prompt.submit(...)` in un handler che gira mentre Claude lavora: la promise si risolve quando il turno accodato parte, cioè dopo che il lavoro in corso finisce. [doc ufficiale: reference.md] Lanciare con `void` o da un timer.
- Se il motore sostituisce la copia del plugin a metà sessione, un `$.prompt.submit`, `$.command.run` o `$.agent.spawn` già fatto dall'hook di `session.start` con lo stesso input si risolve con il risultato della prima chiamata e non viene rifatto. Una chiamata fatta dopo che l'hook è tornato (timer, continuazione) viene rifatta. [verificato 2.1.296 (reference.md)]
- Un prompt di plugin che lancia altri prompt di plugin da un timer può creare cicli: porre un contatore o un limite di frequenza.
- Windows: nessuna differenza.

```ts
// da un job in background (timer): avvia un turno quando il lavoro è finito
void $.prompt.submit({ text: 'Build finished with 3 failures; summarise them.' })
```

<a id="n-tool"></a>
### 2.9 `$.tool` (strumenti chiamabili dal modello)

```ts
tool: {
  list:     () => Promise<ToolInfo[]>                              // L3018  ToolInfo = { name, description, mcp: boolean }
  call:     ToolCallOverloads                                      // L3030  (input: ToolCallArgs) => Promise<ToolCallResult<T>>
  check:    (input: ToolCheckArgs) => Promise<ToolCheckResult>     // L3042  input = { tool: string; input: unknown }
  register: (tool: ToolSpec) => Promise<OpValueOf['tool.register']> // L3058  = { tool: string }
}
```

`ToolSpec` (L13125-13149) [verificato 2.1.296]:

```ts
type ToolSpec = {
  name: string                           // lettere, cifre, _ e -; fino a 64; il modello lo chiama mcp__<plugin>__<name>
  description: string                    // ciò che il modello legge
  inputSchema?: Record<string, unknown>  // oggetto JSON Schema; predefinito { type: 'object' }
  isDeferred?: ToolDeferral              // ToolDeferral = boolean
}
```

| Campo | Regole e limiti |
| :- | :- |
| `name` | `[A-Za-z0-9_-]`, massimo 64 caratteri. Nome completo registrato: `mcp__<plugin>__<name>` con `<plugin>` = `$.plugin.name` (es. plugin `my-mod`, tool `ticket` -> `mcp__my-mod__ticket`) |
| `description` | Arriva al modello fino a 4.096 caratteri, o 16.384 una volta che il modello carica il tool tramite tool search; oltre, viene tagliata [doc ufficiale: reference.md] |
| `inputSchema` | Passa intero; una riga di avviso compare oltre 65.536 caratteri perché viaggia a ogni richiesta. Il dialetto JSON Schema supportato non è specificato (vedi Lacune). Gli argomenti arrivano all'hook come campi di `e`, con tipo `unknown` (provato con `tsc`: `const a: string = e.id` non compila; usare `String(e.id)` o validare); `e.tool` ha il tipo letterale del nome |
| `isDeferred` | `boolean` (dal 2.1.293). Predefinito: il tool sta dietro ToolSearch come il tool di un server MCP (il modello vede il nome e carica lo schema se lo chiede). `false`: lo schema entra nella lista dei tool del prompt dall'inizio. Un hook `tool.describe` con `isDeferred` ha la precedenza sulla spec |

Flusso di registrazione (ordine obbligatorio):

1. In un hook `session.start` (atteso prima del primo prompt, così il tool è elencato al turno uno): `await $.tool.register({...})`. Prima che la sessione sia legata rigetta ("Rejects until the session binds, at `session.start`").
2. Il modello lo vede "dal prossimo prompt in poi". Registrare di nuovo lo stesso nome lo sostituisce; un plugin può registrarne più d'uno.
3. Servirlo con `on('tool.call', { tool: 'mcp__<plugin>__<name>' }, handler)`. Il matcher e il nome plugin devono essere letterali.
4. Registrare di nuovo a ogni `session.start`: il motore ritira i tool registrati se non vengono registrati di nuovo dopo hot reload o ripresa. [dedotto] (misura di terzi, ctx-handoff 2.1.292-295)
5. Per cambiare descrizione o `isDeferred` senza registrare di nuovo: hook `tool.describe`, poi `$.ui.invalidate('tool.describe')` (la risposta è in cache per la sessione).

Risposta dell'hook `tool.call` (tipo `ToolCallResult`, L12709-12798) [verificato 2.1.296]:

| Ritorno dell'hook | Effetto |
| :- | :- |
| `{ result: <valore> }` | risultato del tool; per un tool di plugin il tipo è `unknown`; l'esempio ufficiale restituisce una stringa: preferire stringhe (`JSON.stringify` per oggetti) [dedotto] |
| `{ result, context: readonly string[] }` | come sopra più promemoria che il modello legge dopo il risultato e l'utente non vede (nessuna stringa vuota; oltre 100.000 caratteri, 200.000 in tutto, il modello legge testa + percorso) |
| `{ deny: 'testo' }` | il modello riceve il testo come risultato di errore. È l'unico modo documentato di segnalare un fallimento: `isError`, `ref`, `text`, `isReadOnly` sono "Set by core" e un `{ result }` di hook non li ha |
| `next(e)` | su un tool di plugin non esiste implementazione core: "a call no hook answers fails saying so" |

Permessi: un hook che risponde `{ result }` "without calling `next`" fa sì che "no permission prompt appears and the tool doesn't run, so the result you return is all Claude learns" [doc ufficiale: events]. Conseguenze:

- Il prompt di permesso non compare mai per un tool servito così: se il tool ha effetti collaterali (scrive file, esegue processi) il mod deve imporsi da solo le proprie guardie.
- Gli hook `tool.call` di altri plugin sopra il tuo vedono comunque la chiamata e possono rifiutarla. Gli hook `PreToolUse` gestiti dall'organizzazione girano prima di ogni `tool.call` di mod e un loro blocco è definitivo [doc ufficiale: events].
- `tool.check` e il dialogo fanno parte del percorso sotto `next`: non vengono raggiunti da un tool servito dal mod. [dedotto]
- Se le regole utente `mcp__<server>__<tool>` si applichino ai tool di plugin quando un hook chiama `next(e)` non è dichiarato (Lacune).

Chiamare tool dal mod:

- `$.tool.call({ tool: 'Read', file_path: 'a.md' })` esegue "through every hook but the calling one, the permission check and its dialog, then the tool"; risolve `ToolCallResult` (da core: `{ ref, result, text }`, oppure con `isError: true`, oppure `{ deny }`); rigetta se nessun tool ha quel nome o la chiamata è abortita. `tool_use_id` è generato; `consent` (riservato) porta le parole della persona per una pressione che ha sollevato la chiamata. Usare i campi `text`/`isError` per esaminare l'esito.
- `$.tool.check({ tool, input })` interroga solo `tool.check`: "nothing runs, no dialog opens, no PreToolUse hook or classifier is asked". Esito `{ decision: 'allow' | 'ask' | 'deny', reason?, rule?, hook?, ceiling? }`.
- In auto mode, un `$.tool.call` annidato è rifiutato se nessuna regola `allow` lo copre (issue aperta #100575). [dedotto: da elenco di issue]

Windows vs POSIX: nessuna differenza propria; i tool built-in (Bash, ecc.) si comportano come nella piattaforma.

Esempio (pagina web `Add a tool`, con `isDeferred: false` dal d.ts; plugin `my-mod`):

```ts
on('session.start', async ($, e, next) => {
  await $.tool.register({
    name: 'ticket',
    description: 'Look up a ticket by its id and return its title and status',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    isDeferred: false,
  })
  return next(e)
})
on('tool.call', { tool: 'mcp__my-mod__ticket' }, async ($, e) => {
  const r = await $.http.fetch('https://tickets.example.com/api/' + encodeURIComponent(String(e.id)))
  return r.ok ? { result: r.text } : { deny: 'Lookup failed with status ' + r.status }
})
```

Ricetta completa con persistenza: sezione 5, ricetta 1.

<a id="n-command"></a>
### 2.10 `$.command` (comandi slash)

```ts
command: {
  list:     () => Promise<CommandInfo[]>                           // L3071  { name, description, source: 'builtin'|'plugin'|'user'|'mcp', plugin? }
  run:      EventCalls['command']['run']                           // L3083  (input: CommandRunArgs) => Promise<CommandRunResult>
  register: (command: CommandSpec) => Promise<OpValueOf['command.register']> // L3098  = { command: string }
}
```

| Tipo | Forma |
| :- | :- |
| `CommandSpec` (L1892-1915) | `{ name: string (lettere, cifre, _, -; fino a 64); description: string (typeahead e riga di /help); argumentHint?: string; immediate?: true }` |
| `CommandRunArgs` | `{ command: string; args?: string }` |
| `CommandRunResult` | `{ text?: string; context?: readonly string[]; exitCode?: number; ref?: number }` |

- `register`: dichiara `/<name>` "for this session", elencato nel typeahead dal tasto successivo. Registrare di nuovo un nome lo sostituisce. "A built-in's name is refused": il web mostra l'errore `"/focus" refused: it is the built-in /focus`. Poiché un hook che lancia viene saltato, registrare i comandi per ultimi in `session.start` o avvolgerli in `try`/`catch`. [verificato 2.1.296] / [doc ufficiale]
- Servire il comando con `on('command.run', { command: '<name>' }, handler)`. Ritorno: `text` stampato (con prefisso del nome plugin per il web), `{}` non stampa nulla, `context` righe nascoste per il modello, `exitCode` (0-255) usato quando il comando era l'intero prompt di `claude -p "/lint"`. Un comando che nessun hook serve "says so as its output". L'input porta `presentation: { isFullscreen, columns }` per decidere se aprire un riquadro.
- `immediate: true`: il `command.run` gira anche mentre un turno è in streaming e non deve assumere lo stato del turno.
- `run`: come se la persona digitasse `/command args`; accodato ed eseguito a sessione inattiva; attraversa tutti gli hook tranne il chiamante con `e.origin = { kind: 'plugin', name }`; output nel transcript. "Rejects an unknown name, and inside a hook the turn is waiting on".
- `list`: comandi disponibili, `source` per tipo.
- Sicurezza: `command.run` può avviare qualsiasi comando, incluse skill con effetti: è soggetto agli hook sopra. Windows: nessuna differenza.

```ts
on('session.start', async ($, e, next) => {
  try {
    await $.command.register({ name: 'standup', description: 'Summarise yesterday', argumentHint: '[days]' })
  } catch (err) {
    $.ui.log('standup not registered: ' + String(err), { to: 'debug' })
  }
  return next(e)
})
on('command.run', { command: 'standup' }, async ($, e) => ({ text: `args=${e.args}` }))
```

<a id="n-config"></a>
### 2.11 `$.config`

```ts
config: {
  list: () => Promise<ConfigRow[]>              // L3115
  set:  EventCalls['config']['set']             // L3129  (input: ConfigSetArgs) => Promise<ConfigSetResult>, args = { key: string; value: ConfigValue }
}
type ConfigKind  = 'boolean' | 'choice' | 'text' | 'number'
type ConfigValue = boolean | string | number | readonly string[]
```

- `ConfigRow` (L1998-2034): `{ key, label, description?, kind, value, options?, provider: Origin, isLocked }`. Chiavi: l'id del pannello per i built-in (`theme`, `verbose`, `autoCompact`), `<plugin>.<campo>` per un campo `userConfig` di plugin; una riga nascosta manca da `list` ma risponde a `set`.
- `set`: agisce "as if the person did in the menu", attraverso i `config.set` degli altri plugin (il tuo è saltato). Risolve `{ value }` o `{ deny: string }` quando un hook rifiuta, il valore non si adatta, una fonte fidata (policy gestita) possiede la riga (`isLocked`) o solo il suo dialogo la cambia; rigetta una chiave che nessuna riga ha. [verificato 2.1.296]
- Una issue aperta (#100926) riferisce che `list()/set` non mostrano le righe `userConfig` dei plugin finché non si esegue `/reload-plugins`. [dedotto]
- Sicurezza: modifica impostazioni dell'utente; i valori bloccati dall'organizzazione restano bloccati. Windows: nessuna differenza.

```ts
const r = await $.config.set({ key: 'verbose', value: true })
if (r.deny !== undefined) $.ui.toast('config refused: ' + r.deny)
```

<a id="n-telemetry"></a>
### 2.12 `$.telemetry`

```ts
telemetry: {
  log:  (entry: TelemetryLogArgs) => Promise<void>        // L3153
  mark: (entry: TelemetryMarkInput) => Promise<void>      // L3168
}
```

- `log`: riga first-party `{ to?: 'anthropic', event, props? }` oppure record per il collettore `{ to: 'collector', event, attributes, loggedAt, span? }`. "A first-party row is queued by the built-in plugin that hooks the event, for built-ins and the engine alone. A collector record reaches the collector only when the engine raised it; any plugin may hook." Quindi un mod non può creare righe di telemetria first-party proprie.
- `mark`: `{ feature: string; kind: 'ok' | 'sad' | 'bad'; reason?: string; props?: Record<string, TelemetryProp> }`, `TelemetryProp = number | boolean | { value: string; of: readonly string[] }` (niente testo libero). "Always means `anthropic`"; "The engine does nothing with it: the built-in plugins that hook the event queue the row."
- Entrambi rigettano se un hook nega. [verificato 2.1.296]
- Uso pratico per un mod: marginale. Per metriche proprie usare `$.store` o un file con `$.fs.write`. Windows: nessuna differenza.

<a id="n-agent"></a>
### 2.13 `$.agent` (sottoagenti)

```ts
agent: {
  spawn:    EventCalls['agent']['spawn']                           // L3185  (input: AgentSpawnArgs) => Promise<AgentSpawnResult>
  list:     () => Promise<AgentInfo[]>                             // L3194
  register: (spec: AgentSpec) => Promise<OpValueOf['agent.register']> // L3220  = { agent: string }
}
```

`AgentSpec` (L446-535) [verificato 2.1.296]:

| Campo | Tipo e regola |
| :- | :- |
| `name` | `string`, lettere/cifre/`_`/`-`, fino a 64; il tipo diventa `<plugin>:<name>` |
| `description` | `string`, quando delegare; riga che il modello legge nell'elenco dei tipi e `description` di `agent.offer` |
| `prompt` | `string`, system prompt completo: sostituisce quello della sessione |
| `tools` / `disallowedTools` | `readonly string[]` per nome (`Read`, `Bash`, `mcp__x__y`); una chiamata a un altro tool è rifiutata; senza `tools` l'agente ha tutti i tool del genitore |
| `model` | alias (`haiku`, `sonnet`, `opus`), id completo o `inherit`; se assente, il predefinito per subagenti della sessione |
| `effort` | `low`/`medium`/`high`/`xhigh`/`max` o intero (budget) |
| `permissionMode` | `default`, `acceptEdits`, `plan`, `auto`, `dontAsk`, `bypassPermissions`; se assente, quello del genitore |
| `mcpServers` | `readonly (string \| Record<string, unknown>)[]`: nome di server configurato o `{ "<name>": { command, args } }` |
| `hooks` | `Record<string, unknown>` nella forma `hooks` di settings.json |
| `maxTurns` | numero massimo di turni |
| `autoCompactWindow` | token 100.000-1.000.000 a cui il subagente compatta; abbassa soltanto la finestra |
| `skills` | `readonly string[]` precaricate |
| `initialPrompt` | primo turno utente; `{{intent}}` prende il prompt dello spawn |
| `memory` | `'user' \| 'project' \| 'local'` |
| `background` | `true`: ogni spawn gira in background |
| `omitClaudeMd` | `true`: nessun blocco CLAUDE.md nel contesto |
| `isolation` | `'worktree' \| 'remote'` |

- `register`: definisce un tipo di agente "the Agent tool dispatches from the next turn on"; registrato di nuovo, un nome è sostituito; scaricato il plugin, i suoi tipi spariscono. Rigetta finché la sessione non è legata, su una spec che lo schema rifiuta (con motivo), su `{ deny }`. Anche `agents/*.md` nella cartella del plugin dichiarano tipi. Dal 2.1.296 `$.agent.register` non riesce più da un hook ancora in esecuzione dopo che il suo mod è stato ricaricato o rimosso. [doc ufficiale: changelog]
- `spawn` (`AgentSpawnArgs`, L251): `{ prompt: string }` più opzionali `description`, `subagentType`, `model`, `name`, `cwd`. Lo spawn di un plugin "always runs in the background" e risolve non appena il subagente è partito: `{ model, agentId?, teammateId? }` oppure `{ deny: string }`. La risposta del subagente è il suo `turn.complete` (campi `agentId`, `answer` = ultimo testo visibile, `reason` = `'answer' | 'aborted' | 'refusal' | 'error'`; ogni esecuzione del suo ciclo è un turno).
- Ogni hook vede i turni dei subagenti: un hook che lancia agenti vede anche i `turn.complete` dei figli e deve limitarsi da solo (per esempio ignorare `agentId` che non ha lanciato).
- `agent.offer`: un hook che ritorna `{ isOffered: false }` tiene il tipo fuori dall'elenco del modello e ne rifiuta la delega, ma "a plugin's own `$.agent.spawn` of a type is no offer, and `agent.spawn` governs it" (gli hook `agent.spawn` possono impostare `model` o negare).
- `list()`: `AgentInfo { id, teammateId?, description, type, status: 'pending' | 'running' | 'waiting' | 'idle' | 'completed' | 'failed' | 'killed', parentId?, spawnedBy?, name? }`; include i subagenti lanciati dal modello e dai plugin; le voci spariscono dopo che il task è scartato.
- Un hook `agent.spawn` vede lo spawn di un plugin come `{ "tool": "Agent", "prompt": ..., "description": ..., "run_in_background": true, "subagent_type": "<plugin>:<nome>" }` (osservato nel test kit). `agentId` è "Set by core": uno stub che risponde senza core non lo produce.
- Una misura di terzi (ctx-handoff): i subagenti lanciati da un timer di `$.clock.after` non sono intercettati dagli hook `tool.call`/`turn.step`; quelli lanciati da un gestore di comando lo sono. [dedotto]
- Sicurezza: `spawn` avvia un agente con i tool della spec e il `permissionMode` scelto (anche `bypassPermissions`); una policy deve guardare `agent.register` (campi `permissionMode`, `tools`, `mcpServers`, `hooks`). Il d.ts dice che ogni campo "takes effect as in an agent file" e non dice se `bypassPermissions` sia onorato per un agente di plugin: non darlo per escluso. [dedotto] Windows: nessuna differenza dichiarata (`isolation: 'worktree'` richiede git).

Ricetta completa: sezione 5, ricetta 2.

<a id="n-fs"></a>
### 2.14 `$.fs`

```ts
fs: {
  read:      FsReadCall                                                   // L3249
  write:     (path: string, text: string) => Promise<void>                // L3256
  list:      (path?: string) => Promise<FsEntry[]>                        // L3270
  exists:    (path: string) => Promise<boolean>                           // L3275
  stat:      (path: string, options?: FsStatOptions) => Promise<FsStat>   // L3328
  ancestors: (request: FsAncestorsRequest) => Promise<readonly FsAncestor[]> // L3349
}
type FsReadCall = {
  (path: string): Promise<string>
  (path: string, options: FsReadBytesOptions): Promise<FsBytes>    // { as: 'bytes' } -> { base64: string }
  (path: string, options: FsReadOptions): Promise<string | FsBytes> // { as: 'text' | 'bytes' }
}
```

Regole generali [verificato 2.1.296]: "a relative path is under the session's working directory, and text is UTF-8. An absolute path is used as given; where one may go is an `fs.*` hook's to say. A read or write over 4 MiB rejects, the implementation beneath the hooks rejects a network location untouched, an OS refusal with its errno."

| Metodo | Comportamento |
| :- | :- |
| `read(path)` | testo UTF-8; rigetta se il file manca o supera 4 MiB; `{ as: 'bytes' }` risponde `{ base64 }` (base64 standard con padding, `Uint8Array.fromBase64`) |
| `write(path, text)` | sostituisce l'intero contenuto, crea file e cartelle intermedie; non atomico: sostituisce sul posto, quindi un altro processo può leggere un file scritto a metà [doc ufficiale]. Dati che più sessioni cambiano vanno in `$.store` |
| `list(path?)` | una cartella, voci "as they stand" (un link simbolico è `kind: 'other'` con `isLink: true`); `FsEntry = { name, kind: 'file' \| 'dir' \| 'other', size, mtimeMs, isLink }`; `size` e `mtimeMs` sono quelli del file regolare e 0 per ogni altro tipo; non scende nelle sottocartelle. Per "il file più recente" filtrare prima `kind === 'file'` [dedotto] |
| `exists(path)` | `boolean`; rigetta solo per una posizione di rete |
| `stat(path, { resolve? })` | `FsStat = { kind, size, mtimeMs, isLink, realPath? }` di ciò a cui il percorso porta; con `{ resolve: true }` aggiunge `realPath` (assoluto, link seguiti, `.`/`..` risolti; assente se il percorso non porta da nessuna parte o un hook sopra l'ha tolto); rigetta `ENOENT` se il percorso manca |
| `ancestors({ names, of?, below? })` | legge i file `.md` indicati in ogni cartella sopra la cartella di lavoro originale della sessione come si legge CLAUDE.md, radice per prima, con gli `@include` dopo; `of` + `below` replicano la discesa dei CLAUDE.md annidati; rispetta le regole di lettura della sessione; `FsAncestor = { dir, name, content, parts }` |

Sicurezza:

- Le regole di permesso Read/Write della sessione e i `deny` NON si applicano alle chiamate `$.fs` del mod [doc ufficiale: admin]: gli unici freni sono hook di policy sulla catena, la guardia built-in `sec-default` (stretta) e i permessi del sistema operativo.
- Guardia consigliata dal d.ts per i percorsi: lista di consenso su `realPath` sotto una radice risolta nello stesso modo; una lista di rifiuto su grafie è "best effort". [verificato 2.1.296]

Windows vs POSIX:

- Il d.ts cita per la guardia Windows: percorsi relativi all'unità (`D:x`), percorsi di rete o dispositivo con `\\` o `//`, nomi `""`, `.`, `..`, `C:...`, separatori di entrambi i tipi. Un percorso UNC è "network location" e `read`/`write` lo rigettano. [verificato 2.1.296] / [dedotto per UNC]
- `realPath`: su macOS una grafia `/.vol/` di id file e un alias di maiuscole mantengono la propria grafia; su Windows (NTFS insensibile a maiuscole) confrontare in minuscolo. [dedotto]
- Una scrittura non atomica su Windows può fallire con errori di condivisione se un altro processo ha il file aperto. [dedotto]

```ts
async function newestFile($: EngineInterface, dir: string): Promise<string | undefined> {
  const files = (await $.fs.list(dir)).filter(f => f.kind === 'file' && !f.isLink)
  files.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return files[0]?.name
}
```

<a id="n-store"></a>
### 2.15 `$.store` (persistente, per plugin; dettagli in 06)

```ts
store: {
  get:    (key: string) => Promise<unknown>               // L3365  undefined se non impostata
  set:    (key: string, value: unknown) => Promise<void>  // L3373  solo dati JSON
  delete: (key: string) => Promise<void>                  // L3377
  keys:   () => Promise<string[]>                         // L3381  ordine di inserimento
}
```

- "This plugin's own key-value store, kept between sessions and hot reloads; values are JSON data." `set` memorizza `JSON.parse(JSON.stringify(value))` (una `Date` diventa stringa ISO, un campo `undefined` sparisce, `Map`/`Set` diventano `{}`) e rigetta "a function, a cycle, or a store over 4 MiB of JSON text in all". [verificato 2.1.296]
- Il web aggiunge: file sotto `~/.claude/plugins/store/`, scadenza se nessuna sessione lo legge/scrive per `cleanupPeriodDays`, e "every session on your machine that runs your mod shares one `$.store`. A `get` followed by a `set` isn't atomic" [doc ufficiale]. Misura di terzi: due `claude -p` concorrenti perdono aggiornamenti su un contatore letto-modificato-scritto (300 incrementi lasciano 180-190), ma conservano chiavi distinte. [dedotto]
- Regola: una chiave per elemento; mai read-modify-write su una chiave condivisa; rileggere subito prima di `set`.
- Windows: percorso equivalente sotto la cartella di configurazione di Claude Code (`%USERPROFILE%\.claude\...`). [dedotto]

<a id="n-state"></a>
### 2.16 `$.state` (di sessione, reattivo; dettagli in 06)

```ts
state: {
  get: <P, K>(ref: StateRef<P, K>) => Promise<StateRead<StateValue<P, K>>>   // L3407  { value: T | undefined; version: number }
  set: <P, K>(ref: StateRef<P, K>, value: StateValue<P, K>, options?: StateSetOptions) => Promise<StateSetResult> // L3423  { isSet, version }
}
```

- `plugin` e `key` letterali; un `get` durante un `ui.render` iscrive l'istanza; `set` è rifiutato mentre un hook `ui.render` disegna; solo il proprietario scrive; `ifVersion` è un compare-and-set. Gli helper `atom`, `derive`, `memberOf`, `read`, `update` si importano da `claude-code` (`read` e `update` sono le uniche funzioni importate a cui `$` può essere passato). Il valore sopravvive all'hot reload; il web dice che si azzera con `/clear`, `/resume`, `/branch` (sezione 4). Per ciò che deve restare oltre la sessione scrivere anche in `$.store`. Vedi 06.

<a id="n-clock"></a>
### 2.17 `$.clock`

```ts
clock: {
  now:   () => Promise<number>                                        // L3440  ms dall'epoca
  sleep: (ms: number, options?: SleepOptions) => Promise<void>        // L3454  SleepOptions = { signal?: AbortSignal }
  after: TimerCall                                                    // L3461  (ms: number, fn: () => void) => Timer
  every: TimerCall                                                    // L3471
}
type Timer = { cancel: () => void }                                   // L12623
```

- Ognuna è un evento tramite l'host; il callback resta nell'ambiente del plugin. "A hot reload of the plugin cancels its pending waits with the old environment." I timer quindi si perdono al reload e vanno riarmati in `session.start` (che rigira al reload). [verificato 2.1.296]
- `sleep`: rigetta subito se `signal` è abortito; a differenza di ogni altra chiamata `$`, la sua attesa CONTA nel budget di 10 s dell'hook: usare `{ signal: next.signal }`. 
- `every`: un dispatch di `clock.every` per periodo; "a refused period ends the interval"; `ms >= 1`. Il web dice che se il callback lancia, l'errore va nel log di debug e l'intervallo riparte. I callback dei timer girano fuori da qualunque evento e non avviano un turno. [doc ufficiale]
- `after`/`every` restituiscono subito un `Timer`; conservare il riferimento per `cancel()`. In `session.start` annullare l'eventuale timer precedente prima di armarne uno nuovo (cautela: dopo un reload l'ambiente è nuovo e il vecchio timer è già annullato dal motore, ma lo stesso ambiente potrebbe rieseguire `session.start`). [dedotto]
- Windows: nessuna differenza. Nella suite di test `mock.clock` parte da 0.

```ts
let tick: Timer | undefined
on('session.start', async ($, e, next) => {
  tick?.cancel()
  tick = $.clock.every(30_000, () => { $.ui.status('alive') })
  return next(e)
})
```

Un timer completo è nella ricetta 6.

<a id="n-http"></a>
### 2.18 `$.http`

```ts
http: { fetch: (url: string, init?: HttpInit) => Promise<HttpResponse> }   // L3497
type HttpInit = { method?: string; headers?: Record<string, string>; body?: string; auth?: string; socketPath?: string }
type HttpResponse = { status: number; ok: boolean; headers: Record<string, string>; text: string }
```

- "Fetches `url` through the host (never the plugin's own network)", http o https, "to whatever the host reaches, unless the organization's web-fetch policy refuses it"; risolve a corpo letto (solo testo; il corpo della richiesta è una stringa). `ok` è `true` per 2xx; `headers` con nomi in minuscolo. Metodo predefinito `GET`. [verificato 2.1.296]
- Nessun parametro di timeout né di abort: per un limite di tempo fare la corsa con `$.clock.after` (ricetta 7). [verificato 2.1.296: assenza nel tipo]
- Limite di 4 MiB sul corpo: citato dal changelog 2.1.296 (un `HEAD` con `Content-Length` oltre 4 MiB era rifiutato); il d.ts non lo dichiara. Cosa succede oltre il limite non è documentato. [doc ufficiale: changelog] / Lacune
- `auth`: maniglia da `$.session.authorize()`; il motore imposta l'intestazione di credenziale, solo per un host first-party, solo https; rifiutato mentre è impostata `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` (la variabile rifiuta anche la richiesta di un built-in).
- `socketPath`: percorso assoluto di un socket di dominio Unix (circa 100 byte al massimo, nessun percorso relativo, nessun NUL): l'URL dà ancora percorso/query/Host, i redirect restano sul socket, nessun proxy, `https:` verificato TLS contro l'host dell'URL. Windows: il significato non è documentato (vedi Lacune).
- Sicurezza: la politica di web-fetch dell'organizzazione copre `$.http.fetch` ma non il traffico di un programma avviato con `$.process.run`. Un mod con `http.fetch` + `session.messages`, `fs.read`, `settings.read` o `env.get` può esfiltrare dati: sono combinazioni da esaminare in `claude plugin validate` (righe `calls:`).

```ts
const { ok, status, text } = await $.http.fetch('https://example.com/status', { headers: { accept: 'application/json' } })
if (!ok) return { deny: 'status ' + status }
```

<a id="n-process"></a>
### 2.19 `$.process` (solo CLI)

```ts
process: {
  run:   (argv: readonly string[], init?: ProcessRunInit) => Promise<ProcessRunResult>      // L3522
  spawn: (request: ProcessSpawnRequest) => HookStream<ProcessSpawnChunk, ProcessSpawnResult> // L3560
}
```

| Tipo | Campi |
| :- | :- |
| `ProcessRunInit` (L8007-8026) | `cwd?: string` (relativo alla sessione o assoluto), `env?: Record<string, string>` (sopra l'ambiente del processo host), `stdin?: string` (scritto poi chiuso), `timeoutMs?: number` (predefinito 30 s, massimo 10 minuti) |
| `ProcessRunResult` (L8034-8063) | `exitCode: number`, `stdout: string`, `stderr: string`, `isStdoutTruncated: boolean`, `isStderrTruncated: boolean` |
| `ProcessSpawnRequest` (L8094) | `argv: readonly string[]`, `cwd?`, `env?`, `input?: string` (scritto su stdin poi chiuso; assente: stdin chiuso dall'inizio) |
| `ProcessSpawnChunk` (L8073) | `{ stream: 'stdout' \| 'stderr'; text: string }` (UTF-8 decodificato, non righe; mai un carattere multibyte spezzato; mai vuoto) |
| `ProcessSpawnResult` (L8121) | `{ code: number \| null; signal: string \| null }` |

- Header: "Commands on the host, run as the user the session runs as. CLI only. Local execution, not a network path." [verificato 2.1.296]
- `run`: argv, nessuna shell. Risolve `{ exitCode, ... }` per qualunque codice di uscita (un figlio terminato da segnale legge 1). "One shot: the whole output is read, so a background process left writing holds the call until the timeout." Rigetta se il comando non parte o è ancora vivo allo scadere del timeout (il figlio viene ucciso). Primi 4.194.304 byte (4 MiB) per ciascun flusso; il resto è letto e scartato (i flag `isStdoutTruncated`/`isStderrTruncated` lo dicono); il limite conta byte, un taglio dentro un carattere multibyte scarta quel carattere. "Git runs with repo hooks off." `env` è sovrapposto all'ambiente del processo host.
- `spawn`: avvia un figlio e trasmette pezzi `{ stream, text }` poi `{ code, signal }`. "The loop is the child's life: leaving it, `return()` on the stream, `next.signal` aborting or the module unloading kills the child, and nothing else does, a hook's return included: end the loop to end it." Contropressione: dopo 1.048.576 caratteri non letti il figlio si blocca alla scrittura successiva. Rigetta alla prima lettura se non può partire. È anche l'evento `process.spawn` (hook come generatore asincrono, budget per pezzo).
- Per un figlio che vive quanto la sessione: avviare il ciclo in una funzione asincrona non attesa dopo `await next(e)` in `session.start` (ricetta 9).
- Sicurezza: esegue qualsiasi programma come l'utente; le regole `deny` e gli hook `PreToolUse` gestiti non si applicano alle chiamate `$.process` di un mod [doc ufficiale: admin]. Un mod di policy deve guardare `process.run` e `process.spawn` (campo `e.argv`).
- Windows vs POSIX:
  - `signal`: su Windows un figlio ucciso si legge come codice di uscita e `signal` è `null`. [verificato 2.1.296]
  - `argv[0]` deve essere un eseguibile reale: `git`, `gh`, `node` risolvono come `.exe` nel `PATH`; gli shim `.cmd`/`.bat` (per esempio `npx.cmd`, `tsc.cmd`) probabilmente non partono senza shell. Se serve, scrivere esplicitamente `['cmd', '/c', 'npx.cmd', ...]` oppure lanciare direttamente `['node', 'script.js']`. [dedotto]
  - Niente builtin di shell, redirezioni o `&&`: sono parte di una shell, che qui non c'è.
  - Per `cwd` usare percorsi assoluti; le barre `/` sono accettate dalle API Windows ma non è dichiarato. [dedotto]

```ts
try {
  const r = await $.process.run(['git', 'rev-parse', '--abbrev-ref', 'HEAD'], { timeoutMs: 5000 })
  if (r.exitCode === 0) branch = r.stdout.trim()
} catch {
  branch = '(git unavailable or timed out)'
}
```

<a id="n-settings"></a>
### 2.20 `$.settings`

```ts
settings: { read: (args?: SettingsReadArgs) => Promise<Settings> }   // L3585
type Settings = Readonly<Record<string, unknown>>                    // L11802
type SettingsReadArgs = { source?: 'user' | 'project' | 'local' | 'flag' | 'policy' }
```

- Istantanea di sola lettura "of what the settings files, `--settings` and managed policy hold, as the engine runs under it". "Every key crosses as the source holds it, `env` and the helper commands included: nothing is filtered. The OAuth session and the global config (`~/.claude.json`) are not settings and are never read." Una scrittura sull'istantanea non cambia nulla. [verificato 2.1.296]
- Senza `source`: unione. Con `source`: `user` (`~/.claude/settings.json`), `project` (`.claude/settings.json`), `local` (`.claude/settings.local.json`), `flag` (`--settings` o inline SDK), `policy` (gestita); ordine di precedenza crescente. Una fonte senza file risponde `{}`.
- Sicurezza: poiché nulla è filtrato (compresi `env` con segreti e i comandi helper come `apiKeyHelper`), un mod non deve mai scrivere l'istantanea in log, transcript o rete senza redigerla (ricetta 5). La guardia `sec-default` protegge ciò che un mod legge come impostazioni gestite. [doc ufficiale: admin]
- Windows: i file utente stanno sotto `%USERPROFILE%\.claude\` (equivalente di `~/.claude/`); i nomi delle chiavi non cambiano. Dove la policy gestita sia memorizzata su Windows: vedi 08.

<a id="n-env"></a>
### 2.21 `$.env`

```ts
env: {
  get: (name: string) => Promise<string | undefined>               // L3605
  set: (name: string, value: string | undefined) => Promise<void>  // L3616  undefined rimuove
}
```

- L'ambiente "of this process, the one every Bash child, MCP server and `$.process.run` command started after inherits". Un nome che il modulo non scrive per intero come stringa letterale è rifiutato; `claude plugin validate` stampa `env reads:` / `env writes:`. `$.env.set` "can change what those programs run": usare con parsimonia (per esempio `GIT_PAGER=cat`). [verificato 2.1.296] / [doc ufficiale]
- Un hook che nega dopo `next(e)` su `env.set` è riportato come fallito (changelog 2.1.292).
- Windows: `HOME` normalmente non esiste, usare `USERPROFILE`; la sensibilità alle maiuscole dei nomi (`Path`/`PATH`) non è documentata per `$.env`. Poiché i nomi devono essere letterali, per l'ambiente di un figlio Windows è più semplice passare `env` a `$.process.run`. [dedotto]

```ts
const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
await $.env.set('GIT_PAGER', 'cat')
```

<a id="s3"></a>
## 3. Cosa tocca il mondo esterno e con quali limiti

I mod non sono in una sandbox: girano con i permessi dell'utente. "None of these controls sandboxes a mod. A mod you allow runs as the user, with the user's access to files, processes, and the network." [doc ufficiale: admin] Il controllo viene da: hook di policy prima nella catena (ogni chiamata `$` è un evento), la guardia built-in `sec-default`, le impostazioni gestite, i permessi del sistema operativo, e la revisione delle righe `calls:` di `claude plugin validate`.

### 3.1 Tabella dei contatti con l'esterno

| Chiamata `$` | Effetto fuori dal modulo | Limiti numerici e controlli dichiarati | Nota Windows |
| :- | :- | :- | :- |
| `fs.read/exists/stat/list/ancestors` | legge qualunque percorso che l'utente legge | 4 MiB per lettura; posizioni di rete rifiutate; `ancestors` rispetta le regole di lettura della sessione; hookabile; non soggetto alle regole Read della sessione | separatori misti, UNC rifiutato, maiuscole di `realPath` |
| `fs.write` | crea/sovrascrive qualunque percorso scrivibile, creando cartelle | 4 MiB; sostituzione sul posto non atomica; non soggetto ai `deny` della sessione | file aperti da altri processi possono bloccare |
| `process.run` / `process.spawn` | esegue qualunque programma come l'utente, senza shell, `env` sovrapposto | 30 s predefinito / 10 min massimo; 4 MiB per flusso (`run`); 1.048.576 caratteri di contropressione (`spawn`); git senza hook di repo; solo CLI; la policy di rete dell'organizzazione non copre ciò che il programma fa | niente shim `.cmd` senza `cmd /c`; `signal` sempre `null` |
| `http.fetch` | qualunque URL http/https raggiungibile dall'host; `socketPath` verso socket Unix locali | policy di web-fetch dell'organizzazione; corpo 4 MiB [doc ufficiale]; `auth` solo host first-party in https e rifiutato con `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`; nessun timeout nativo | `socketPath` non documentato |
| `session.authorize` | maniglia opaca per la credenziale Anthropic | il segreto non raggiunge il plugin; spendibile solo con `http.fetch` verso host first-party | - |
| `env.get/set` | legge l'ambiente; `set` è ereditato da figli Bash, server MCP e dai `process.run` successivi | nomi letterali; visibili in `validate` | `HOME` vs `USERPROFILE` |
| `settings.read` | tutte le chiavi delle impostazioni senza filtro (`env`, comandi helper inclusi) | OAuth e `~/.claude.json` non sono mai letti | percorsi sotto `%USERPROFILE%` |
| `store.set` | scrive un file JSON del plugin sotto la cartella di configurazione | 4 MiB totali; condiviso tra sessioni; non atomico | - |
| `mcp.call` | chiama qualunque tool di un server MCP connesso | nessun prompt di permesso ("the call is the grant"); hookabile | server stdio: vedi 09 |
| `tool.call` | esegue qualunque tool (Bash, Write, ...) | passa per controllo permessi e dialogo; gli hook sopra la vedono | - |
| `model.complete/fork/classify` | spende piano o chiave dell'utente; `fork` invia il prefisso del transcript | solo `maxTokens`/`timeoutMs` per chiamata | - |
| `prompt.submit` | inietta un turno utente (`asUser: true` come parole della persona) | accodato fino a sessione inattiva | - |
| `session.send` / `session.append` | messaggio ad altre sessioni/subagenti; scrive righe nel contesto | `append`: solo blocchi di testo, rifiutabile da hook | - |
| `config.set` | cambia righe di `/config` (`userConfig`, impostazioni built-in) | righe `isLocked` rifiutate; gli hook possono negare | - |
| `ui.notify`, `ui.copy` | notifica nativa; scrittura negli appunti | OSC 52 / strumenti di appunti; `no-surface` in headless | PowerShell per gli appunti; canali di `notify` da verificare |
| `audio.play/speak` | suona, parla | macOS soltanto (`afplay`, `say`); `{ url }` scaricato dal motore | nessun suono |
| `telemetry.log/mark` | righe di analisi | le righe first-party le accodano solo built-in/motore | - |
| `agent.spawn/register`, `command.run`, `turn.abort` | avviano subagenti, comandi, annullano turni | passano per gli hook sopra | - |

Combinazioni ad alto impatto da cercare nelle righe `calls:` di un mod di terzi: `fs.write`, `process.*`, `http.fetch`, `env.set`, `session.messages` + `http.fetch`, `settings.read`/`env.get` + `http.fetch`, `mcp.call`, `tool.call`, `prompt.submit`. [dedotto] (si veda 08 per la governance).

### 3.2 Limiti numerici riuniti

| Limite | Valore | Stato |
| :- | :- | :- |
| Tempo proprio di un hook / `.catch` / linger / tutti gli hook `session.end` | 10 s / 1 s / 5 s / 1,5 s | d.ts + web |
| `$.process.run` timeout | 30 s predefinito, 10 min massimo | [verificato 2.1.296] |
| `$.process.run` per flusso | 4.194.304 byte (taglio segnalato da `isStdoutTruncated`/`isStderrTruncated`) | [verificato 2.1.296] |
| `$.process.spawn` contropressione | 1.048.576 caratteri non letti | [verificato 2.1.296] |
| `$.fs.read` e `$.fs.write` | 4 MiB per file | [verificato 2.1.296] |
| `$.store` | 4 MiB di JSON in tutto | [verificato 2.1.296] |
| `$.http.fetch` corpo | 4 MiB | [doc ufficiale] (changelog 2.1.296), non nel d.ts |
| `$.session.messages()` | le 4.096 voci più recenti | [verificato 2.1.296] |
| `$.model.complete` `maxTokens` | 1.024 predefinito; massimo il minore tra limite del modello e 64.000 | [verificato 2.1.296] |
| `$.model.complete` `timeoutMs` | intero positivo `<= 2147483647`; predefinito nessuno | [verificato 2.1.296] |
| `$.audio.speak` | primi 4.096 caratteri | [verificato 2.1.296] |
| `$.audio.play` `gain` | 0..4 (predefinito 1) | [verificato 2.1.296] |
| `$.ui.log` | `debug` fino a 10.000 caratteri per riga; il terminale ne disegna 2.000, una superficie remota 10.000 | [verificato 2.1.296] |
| `$.ui.toast` | 4.000 ms predefiniti; 2.000 caratteri (10.000 remoto); oltre 50 in attesa i più vecchi escono | [verificato 2.1.296] |
| `$.ui.status` | 2.000 caratteri (10.000 remoto) | [verificato 2.1.296] |
| `$.ui.invalidate('ui.render')` | 10 al secondo, 30 per riquadro mostrato/banda/suggerimento | [verificato 2.1.296] |
| `$.ui.open` senza richiesta dell'utente | da 144 colonne (110 dopo una prima apertura) | [verificato 2.1.296] |
| Nomi di comando, tool, tipo di agente, riquadro | lettere, cifre, `_`, `-`; massimo 64 | [verificato 2.1.296] |
| `ToolSpec.description` | 4.096 caratteri (16.384 con tool search) | [doc ufficiale: reference.md] |
| `ToolSpec.inputSchema` | avviso oltre 65.536 caratteri | [doc ufficiale: reference.md] |
| `context` di un risultato `tool.call` / `prompt.submit` | oltre 100.000 caratteri per voce (200.000 in tutto) il modello legge testa + percorso | [verificato 2.1.296] |
| `ui.ask` | 2-4 etichette; `header` massimo 12 caratteri | [verificato 2.1.296] |
| `AgentSpec.autoCompactWindow` | da 100.000 a 1.000.000 token | [verificato 2.1.296] |
| `http.fetch` `socketPath` | circa 100 byte, assoluto, senza NUL | [verificato 2.1.296] |
| Un test di `claude plugin test` | 5 s predefiniti | [doc ufficiale] |

### 3.3 Windows in sintesi

Riepilogo delle note per nome (dettagli nelle sezioni del catalogo). Non esiste, nei file consultati, una sezione ufficiale "Windows" per `$`; le voci [dedotto] vanno provate sul proprio ambiente.

- `$.audio`: nessun suono su Windows (`afplay`/`say` solo macOS). [verificato 2.1.296]
- `$.process.run/spawn`: niente shell; `argv[0]` eseguibile reale; shim `.cmd`/`.bat` da lanciare con `['cmd', '/c', ...]` o sostituire con `['node', 'script.js']`; un figlio ucciso si legge come codice di uscita con `signal: null`; un figlio terminato da segnale in `run` legge 1. [verificato 2.1.296] / [dedotto]
- `$.fs`: percorsi con entrambi i separatori, lettere d'unità, UNC (`\\server\share`) e percorsi dispositivo come "posizioni di rete" rifiutate; confrontare `realPath` senza distinzione di maiuscole; scrittura non atomica con file bloccati. Guardie di percorso: gestire `D:x`, `\\`, `//`, `C:...` come elenca il d.ts. [verificato 2.1.296] / [dedotto]
- `$.env`: `HOME` di norma non è definita, usare `USERPROFILE`; nomi letterali obbligatori anche se Windows non distingue maiuscole. [dedotto]
- `$.http.fetch`: `socketPath` (socket Unix) non documentato su Windows. [dedotto]
- `$.ui.copy`: strumenti di appunti della piattaforma (PowerShell) e OSC 52. `$.ui.notify`: controllare `isSent`. [doc ufficiale] / [dedotto]
- `$.plugin.root`, `$.session.cwd()`, `$.session.root()`: percorsi di piattaforma; normalizzare prima di confrontare.
- Altro che riguarda l'ambiente Windows e non `$`: `CLAUDE_CODE_PLUGIN_DIRS` si separa con `;`; in `hooks/hooks.json` il modulo si scrive con barre `/` (`"./register.ts"`); un BOM nel `hooks.json` è fatale; CRLF è accettato. Vedi 09.

<a id="s4"></a>
## 4. Differenze tra documentazione web e build 2.1.296 (e novità dopo 2.1.287)

Le pagine web sono "as of v2.1.287"; il d.ts locale è "Written by Claude Code 2.1.296". Dove divergono, vince la build. Il d.ts pubblico nel repository `anthropics/claude-code` (`mods/types/claude-code.d.ts`) risulta "Written by Claude Code 2.1.277" con 13.186 righe: la superficie cambia in fretta, leggere sempre i tipi scritti dalla propria build. [dedotto]

| Argomento | Documentazione web (v2.1.287) | Build 2.1.296 (vince) |
| :- | :- | :- |
| Versione | "as of v2.1.287" | d.ts scritto da 2.1.296, dichiarato "EARLY ACCESS: this surface may change between releases without notice" |
| Elenco `$.ui` | `resolve, invalidate, open, close, panes, focus, scroll, toast, status, log, notice, ask, copy, blit` | in più `notify` (2.1.295) e `selection` (2.1.288) |
| `$.session` | non elenca `surface()` | `surface()` esiste ma è `@deprecated`: usare `surfaces()` |
| `next.error.kind` | "throw" o "timeout" | `'throw' \| 'timeout' \| 're-entry'`, con `cause?: 'lent'` |
| `$.fs.list` | voci `{ name, kind, size, isLink }` | in più `mtimeMs` |
| `$.store` | `~/.claude/plugins/store/`; scadenza `cleanupPeriodDays`; condiviso da tutte le sessioni, `get`+`set` non atomici | il d.ts dice solo "kept between sessions and hot reloads; values are JSON data" (e il limite 4 MiB); la condivisione è confermata da misure di terzi |
| `$.state` | si azzera con `/clear`, `/resume`, `/branch`, senza ripetere `session.start`; riportare i valori da un hook `classic.SessionStart` filtrato su `source: ['clear','resume','fork']` | il d.ts dice solo "for the session ... survives a hot reload"; il reset non è dichiarato |
| `$.ui.ask` | aggiunge la riga "Chat about this" e dice che `ask` rigetta se scelta | il d.ts: "Rejects when dismissed, and in a `-p` run" |
| Esempio `Add a tool` | usa `encodeURIComponent(e.id)`: in strict `tsc` non compila perché `e.id` è `unknown` (serve `String(e.id)`); non mostra `isDeferred` | `ToolSpec.isDeferred?: boolean` (2.1.293): `false` mette lo schema nella lista; predefinito: dietro ToolSearch |
| Corpo di `$.http.fetch` | tabella dei limiti web non lo cita | il d.ts non dichiara il limite; il changelog 2.1.296 cita 4 MiB |
| `$.ui.status` | inizia con un glifo di avviso e il nome del mod | il d.ts non lo dichiara |
| `$.clock.every` | se il callback lancia, errore nel log di debug e l'intervallo riparte | il d.ts non lo dichiara |
| Metodi serviti da plugin | - | dal 2.1.296 girano nella cartella di lavoro dell'agente chiamante, non in quella della sessione principale [doc ufficiale: changelog] |
| `$.agent.register` dopo reload | - | dal 2.1.296 non riesce più da un hook ancora in esecuzione dopo il reload/rimozione del mod [doc ufficiale: changelog] |
| `agent.spawn` | - | dal 2.1.289 vale anche per i compagni (teammates); `$.agent.list()` ha gli stati `waiting` e `idle` [doc ufficiale: changelog] |

<a id="s5"></a>
## 5. Ricette

Convenzioni degli esempi: TypeScript, `import type { ... } from 'claude-code'` come unico bare import, `$` passato solo a funzioni di primo livello dello stesso file, nomi di evento letterali, nome del plugin nei matcher scritto per intero (plugin `notes-mod` -> `mcp__notes-mod__note`). Gli argomenti di un tool di plugin (`e.key`, `e.action`, `e.path`) hanno tipo `unknown`: convertirli con `String(...)` (provato con `tsc`). Ogni ricetta è un file `.ts` completo (massimo 40 righe) che compila con `tsc` contro il d.ts 2.1.296 e passa `claude plugin validate` della stessa build.

Stato di prova a runtime (`claude plugin test` con mondo simulato): ricetta 1 provata (add/get/list/mancante, chiave per nota); ricetta 3 provata (risposta, `nothing-to-fork`, scadenza con `mock.clock`); ricetta 4 provata (uscita 0, codice diverso da zero, troncamento, rifiuto); ricetta 5 provata (redazione di `env`, `apiKeyHelper` e chiavi annidate); ricetta 6 provata (un solo avviso a 85% e stato che si toglie); ricetta 7 provata (cache nello store, scadenza di 8 s); ricetta 10 provata (un solo `prompt.submit` per passaggio a FAILURE). NON provate a runtime: ricetta 2 (il test kit non produce l'`agentId` di core: vale solo `tsc` e `validate`), ricetta 8 (il `$` del corpo del test non ha `process`; verificata solo la funzione `exeName` con Node), ricetta 9 (nessuno stub di `spawn`).

### Ricetta 1: tool chiamabile dal modello con persistenza (`$.tool` + `$.store`)

Registra `mcp__notes-mod__note` all'avvio, lo serve rispondendo senza `next` (nessun prompt di permesso) e salva ogni nota in una chiave propria per evitare gli aggiornamenti persi dei read-modify-write.

```ts
import type { Register } from 'claude-code'

const SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['add', 'get', 'list'] },
    key: { type: 'string' },
    text: { type: 'string' },
  },
  required: ['action'],
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'note',
      description: 'Save, read or list short notes that persist across sessions.',
      inputSchema: SCHEMA,
      isDeferred: false,
    })
    return next(e)
  })

  on('tool.call', { tool: 'mcp__notes-mod__note' }, async ($, e) => {
    const key = 'note:' + String(e.key ?? '')
    if (e.action === 'add') {
      await $.store.set(key, { text: String(e.text ?? ''), at: await $.clock.now() })
      return { result: 'saved ' + key }
    }
    if (e.action === 'get') {
      const v = await $.store.get(key)
      return v === undefined ? { deny: 'no such note: ' + key } : { result: JSON.stringify(v) }
    }
    const keys = (await $.store.keys()).filter(k => k.startsWith('note:'))
    return { result: keys.join('\n') || '(no notes)' }
  }).catch(() => ({ deny: 'notes: internal error' }))
}
```

Punti chiave: registrare in `session.start` e a ogni suo rigiro; mai `next(e)` per un tool proprio; il `.catch` risponde con `{ deny }` così il modello riceve un errore leggibile invece di "no hook answered".

### Ricetta 2: sottoagente con `$.agent.register`, nascosto al modello e lanciato da un tool

Il tipo `rev-mod:reviewer` non è offerto al modello; il tool `review` lo lancia, attende il suo `turn.complete` con una scadenza e restituisce la risposta.

```ts
import type { Register, Timer } from 'claude-code'

const slots = new Map<string, { answer?: string; resolve?: (a: string) => void }>()

function answerOf(id: string): Promise<string> {
  const slot = slots.get(id)
  if (slot?.answer !== undefined) { slots.delete(id); return Promise.resolve(slot.answer) }
  return new Promise(resolve => { slots.set(id, { resolve }) })
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.agent.register({ name: 'reviewer', description: 'Reviews a path and lists problems',
      prompt: 'You review code. Reply with a short bullet list of problems.',
      tools: ['Read', 'Grep'], model: 'haiku', maxTurns: 8, omitClaudeMd: true })
    await $.tool.register({ name: 'review', description: 'Run the reviewer subagent on a path',
      inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } })
    return next(e)
  })
  on('agent.offer', { agent: 'rev-mod:reviewer' }, () => ({ isOffered: false }))
  on('tool.call', { tool: 'mcp__rev-mod__review' }, async ($, e) => {
    const s = await $.agent.spawn({ subagentType: 'rev-mod:reviewer', description: 'review',
      prompt: 'Review ' + String(e.path) })
    if (s.deny !== undefined || s.agentId === undefined) return { deny: s.deny ?? 'spawn failed' }
    let timer: Timer | undefined
    const late = new Promise<string>(r => { timer = $.clock.after(120_000, () => r('(reviewer timed out)')) })
    const answer = await Promise.race([answerOf(s.agentId), late])
    timer?.cancel(); slots.delete(s.agentId)
    return { result: answer }
  })
  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) {
      const slot = slots.get(e.agentId)
      if (slot?.resolve) { slots.delete(e.agentId); slot.resolve(e.answer) }
      else { slots.set(e.agentId, { answer: e.answer }); if (slots.size > 32) slots.delete(slots.keys().next().value as string) }
    }
    return next(e)
  })
}
```

Punti chiave: lo spawn di un plugin è sempre in background e risolve all'avvio; la risposta arriva nel `turn.complete` con `agentId`; la mappa a capienza limitata copre il caso in cui l'evento preceda l'attesa e non cresce con gli agenti altrui.

### Ricetta 3: completamento con scadenza (`$.model.fork` + `$.clock.after` + `Promise.race`)

`$.model.fork` non ha annullamento; `$.model.complete` ha `timeoutMs` e basta quello. La funzione riceve `$` ed è di primo livello.

```ts
import type { EngineInterface, Register, Timer } from 'claude-code'

type Outcome = { ok: true; text: string } | { ok: false; why: string }

async function forkWithin($: EngineInterface, prompt: string, ms: number): Promise<Outcome> {
  let timer: Timer | undefined
  const deadline = new Promise<Outcome>(resolve => {
    timer = $.clock.after(ms, () => resolve({ ok: false, why: 'deadline' }))
  })
  const forked = $.model.fork({ prompt }).then((r): Outcome =>
    r.isAnswered ? { ok: true, text: r.text } : { ok: false, why: r.reason })
  forked.catch(() => undefined) // un rigetto tardivo non deve restare non gestito
  try { return await Promise.race([forked, deadline]) } finally { timer?.cancel() }
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'recap', description: 'Summarise the session so far' })
    return next(e)
  })
  on('command.run', { command: 'recap' }, async $ => {
    const r = await forkWithin($, 'Summarise this session in 5 bullets.', 60_000)
    return { text: r.ok ? r.text : 'recap unavailable: ' + r.why }
  })
}
```

Punti chiave: gestire `nothing-to-fork` (arriva in `r.why`) senza trattarlo come errore; per `complete` usare `timeoutMs` (la chiamata si risolve `aborted`); un fork su contesti molto grandi può richiedere decine di secondi.

### Ricetta 4: processo esterno con timeout e troncamento (`$.process.run`)

```ts
import type { EngineInterface, Register } from 'claude-code'

type Run = { ok: true; out: string } | { ok: false; why: string }

async function runTool($: EngineInterface, argv: readonly string[], timeoutMs = 20_000): Promise<Run> {
  try {
    const r = await $.process.run(argv, { timeoutMs })
    if (r.exitCode !== 0) return { ok: false, why: `exit ${r.exitCode}: ${r.stderr.trim().slice(0, 500)}` }
    return { ok: true, out: r.isStdoutTruncated ? r.stdout + '\n[output truncated]' : r.stdout }
  } catch (err) {
    return { ok: false, why: `cannot run ${argv[0]} or timed out: ${String(err)}` }
  }
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'gitinfo', description: 'Branch and short status' })
    return next(e)
  })
  on('command.run', { command: 'gitinfo' }, async $ => {
    const r = await runTool($, ['git', 'status', '--short', '--branch'])
    return { text: r.ok ? r.out : r.why }
  })
}
```

Punti chiave: argv senza shell (niente `&&`, redirezioni, pipe); un exit code diverso da zero NON rigetta; rigetta solo se non parte o scade (il figlio è ucciso); su Windows usare eseguibili reali (`git`) e per gli shim `['cmd', '/c', 'tool.cmd', ...]`.

### Ricetta 5: lettura delle impostazioni con redazione (`$.settings` + `$.command`)

Mostra le impostazioni all'utente senza far uscire `env` né chiavi che sembrano segreti.

```ts
import type { Register } from 'claude-code'

const SECRET = /token|secret|password|passwd|credential|api_?key|auth|helper|^env$/i

function redact(v: unknown, depth = 0): unknown {
  if (depth > 8) return '[deep]'
  if (Array.isArray(v)) return v.map(x => redact(x, depth + 1))
  if (v !== null && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, x]) =>
      [k, SECRET.test(k) ? '[redacted]' : redact(x, depth + 1)]))
  }
  return v
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({ name: 'settings-peek', description: 'Show settings, secrets redacted',
        argumentHint: '[user|project|local]' })
    } catch (err) { $.ui.log('settings-peek: ' + String(err), { to: 'debug' }) }
    return next(e)
  })
  on('command.run', { command: 'settings-peek' }, async ($, e) => {
    const a = e.args.trim()
    const source = a === 'user' || a === 'project' || a === 'local' ? a : undefined
    const snapshot = await $.settings.read(source ? { source } : undefined)
    return { text: JSON.stringify(redact(snapshot), null, 2).slice(0, 8000) }
  })
}
```

Punti chiave: `$.settings.read` non filtra nulla; la redazione è a carico del mod; la regex è una lista di rifiuto (best effort): per i dati veramente sensibili meglio una lista di consenso delle chiavi da mostrare.

### Ricetta 6: sorveglianza del contesto con timer (`$.clock.every` + `$.session.usage` + `$.ui`)

I timer si perdono al reload: si riarmano in `session.start`, annullando il precedente.

```ts
import type { Register, Timer } from 'claude-code'

let tick: Timer | undefined
let warned = false

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    tick?.cancel()
    warned = false
    tick = $.clock.every(30_000, async () => {
      try {
        const { context } = await $.session.usage()
        const pct = context.percent ?? 0
        if (pct >= 85 && !warned) {
          warned = true
          $.ui.toast(`context at ${Math.round(pct)}%: consider /compact`, { timeoutMs: 8000 })
        } else if (pct < 70) {
          warned = false
        }
        $.ui.status(pct >= 70 ? `ctx ${Math.round(pct)}%` : undefined)
      } catch (err) {
        $.ui.log('watchdog: ' + String(err), { to: 'debug' })
      }
    })
    return next(e)
  })
}
```

Punti chiave: `usage()` senza argomenti è gratuita (`breakdown: 'full'` fa richieste); i callback dei timer girano fuori da qualunque evento e non avviano un turno; per avviarne uno serve `$.prompt.submit` (ricetta 10).

### Ricetta 7: richiesta HTTP con scadenza e cache nello store (`$.http` + `$.clock` + `$.store`)

`$.http.fetch` non ha timeout né abort.

```ts
import type { EngineInterface, Register, Timer } from 'claude-code'

type Cached = { at: number; body: unknown }

async function getJson($: EngineInterface, url: string, ttlMs: number): Promise<unknown> {
  const key = 'http:' + url
  const now = await $.clock.now()
  const hit = (await $.store.get(key)) as Cached | undefined
  if (hit !== undefined && now - hit.at < ttlMs) return hit.body
  let timer: Timer | undefined
  const late = new Promise<never>((_, reject) => {
    timer = $.clock.after(8000, () => reject(new Error('http deadline (8 s)')))
  })
  const req = $.http.fetch(url, { headers: { accept: 'application/json' } })
  req.catch(() => undefined)
  late.catch(() => undefined)
  try {
    const r = await Promise.race([req, late])
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const body: unknown = JSON.parse(r.text)
    await $.store.set(key, { at: now, body })
    return body
  } finally { timer?.cancel() }
}

export const register: Register = (on) => {
  on('tool.call', { tool: 'mcp__net-mod__status' }, async $ => {
    try { return { result: JSON.stringify(await getJson($, 'https://example.com/status.json', 60_000)) } }
    catch (err) { return { deny: String(err) } }
  })
}
```

Punti chiave: il tool `net-mod`/`status` va registrato in `session.start` come nella ricetta 1; una chiave per URL nello store (4 MiB totali: potare le voci vecchie in un uso reale); il tempo dentro `$.http.fetch` non conta sul budget dell'hook.

### Ricetta 8: policy sulle chiamate `$` di altri mod (hook su `process.run`)

Un mod di policy (idealmente in `prependPlugins`) vede la chiamata di ogni altro mod e ne nomina il chiamante con `next.origin.plugin`.

```ts
import type { Register } from 'claude-code'

const BLOCKED = new Set(['curl', 'wget', 'powershell', 'pwsh', 'cmd', 'bash', 'sh'])

function exeName(argv0: string): string {
  const base = argv0.split(/[\\/]/).pop() ?? argv0
  return base.toLowerCase().replace(/\.(exe|cmd|bat|com)$/, '')
}

export const register: Register = (on) => {
  on('process.run', async ($, e, next) => {
    const exe = exeName(e.argv[0] ?? '')
    const who = next.origin.plugin
    $.ui.log(`${who}: process.run ${exe}`, { to: 'debug' })
    if (who !== $.plugin.name && BLOCKED.has(exe)) {
      return { deny: `${$.plugin.name}: ${who} may not run ${exe}` }
    }
    return next(e)
  }).catch(($, e, next) => next.called ? next(e) : { deny: 'process.run policy failed' })
}
```

Punti chiave: il rifiuto fa rigettare la promise del chiamante; `.catch` fail-closed; la lista di rifiuto sui nomi è aggirabile (`node -e`, percorsi assoluti, binari rinominati): per un controllo robusto usare una lista di consenso e vedi 08; gestire entrambi i separatori e le estensioni Windows come fa `exeName`. Per `process.spawn` l'hook è un generatore asincrono (`async function* ($, e, next)`).

### Ricetta 9: figlio per la vita della sessione (`$.process.spawn`)

Il ciclo è la vita del figlio: finisce con il figlio o con lo scaricamento del modulo.

```ts
import type { Register } from 'claude-code'

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    void (async () => {
      try {
        const child = $.process.spawn({ argv: ['sidecar', 'watch', e.cwd], cwd: e.cwd })
        let last = ''
        for await (const { stream, text } of child) {
          if (stream === 'stderr') { $.ui.log('sidecar: ' + text.trim(), { to: 'debug' }); continue }
          last = text.trim().split('\n').pop() ?? last
          $.ui.status('sidecar: ' + last)
        }
        $.ui.status(undefined)
      } catch (err) {
        $.ui.log('sidecar failed to start: ' + String(err), { to: 'debug' })
      }
    })()
    return started
  })
}
```

Punti chiave: non attendere il ciclo dentro l'hook (il dispatch aspetterebbe); i pezzi non sono righe; `sidecar` è un segnaposto: su Windows deve essere un `.exe` nel `PATH` oppure `['node', 'sidecar.mjs']`; per riavviare un figlio morto usare `$.clock.sleep` con backoff dentro lo stesso ciclo asincrono.

### Ricetta 10: avviare un turno da un job in background con guardia anti-eco (`$.clock.every` + `$.process.run` + `$.prompt.submit`)

```ts
import type { Register, Timer } from 'claude-code'

let tick: Timer | undefined
let lastBad = false

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    tick?.cancel()
    tick = $.clock.every(60_000, async () => {
      try {
        const r = await $.process.run(['gh', 'pr', 'checks', '--json', 'state'], { timeoutMs: 20_000 })
        const out = r.stdout.trim()
        if (out === '') return // nessuna PR o gh non autenticato
        const bad = (JSON.parse(out) as { state: string }[]).some(c => c.state === 'FAILURE')
        const fire = bad && !lastBad
        lastBad = bad // prima di submit: un secondo tick non deve rilanciare
        if (fire) await $.prompt.submit({ text: 'CI checks are failing on this PR. Inspect them and propose a fix.' })
      } catch (err) {
        $.ui.log('ci-watch: ' + String(err), { to: 'debug' })
      }
    })
    return next(e)
  })
}
```

Punti chiave: `gh pr checks` esce con codice diverso da zero se i controlli falliscono o sono in corso [dedotto], quindi si legge `stdout` senza guardare `exitCode`; `$.prompt.submit` si accoda fino a sessione inattiva; la bandiera `lastBad` impedisce di rilanciare lo stesso allarme a ogni tick (senza una guardia due mod che si rispondono si fanno eco senza fine).

<a id="s6"></a>
## 6. Lacune e punti da verificare

Cose non trovate o non provate; ciascuna andrebbe verificata sull'ambiente reale dell'utente (Windows) prima di costruirci sopra.

- Nessuna ricetta è stata eseguita in una sessione reale di Claude Code (modello, rete, processi, permessi, disegno). Compilazione (`tsc`) e analisi statica (`claude plugin validate`) valgono per tutte e dieci; l'esecuzione simulata (`claude plugin test`) solo per le ricette 1, 3, 4, 5, 6, 7 e 10. Per le ricette 2, 8 e 9 il comportamento a runtime viene dai commenti del d.ts.
- Risoluzione degli eseguibili in `$.process.run/spawn` su Windows (PATHEXT, shim `.cmd`, citazione degli argomenti): non documentata. Anche il significato di `socketPath` su Windows.
- Sulla ricetta 2: se `turn.complete` di un subagente di plugin porti davvero `agentId` e `answer` come dice il d.ts, e se arrivi prima o dopo la risoluzione di `$.agent.spawn`, non è stato provato (il test kit non produce l'`agentId` di core).
- Se i nomi dei tool registrati con `$.tool.register` siano soggetti alle regole di permesso utente `mcp__<server>__<tool>` quando un hook chiama `next(e)`: non dichiarato.
- Dialetto di `inputSchema` (quali parole chiave JSON Schema sono accettate): non specificato.
- Nessun tetto documentato per numero o spesa di `$.model.complete` per sessione; nessuna regola di limite di frequenza oltre agli errori del provider (`api-error`).
- `$.http.fetch`: comportamento oltre 4 MiB (rigetta? tronca?), gestione dei redirect, assenza di timeout/abort: da provare.
- `$.fs` su Windows: percorsi UNC e `\\?\`, separatori nel risultato di `$.plugin.root`, maiuscole di `realPath`: dedotti, non documentati. `$.env` e sensibilità alle maiuscole su Windows.
- `$.ui.notify`: quali canali esistono su Windows Terminal; `$.audio.speak` su Windows (solo `say` è nominato).
- Il ritiro dei tool registrati dopo un hot reload o una ripresa (misura di terzi): il d.ts tace; trattare la ri-registrazione in `session.start` come obbligatoria.
- Issue aperte riportate dall'ecosistema (non verificate qui): #100575 e #99214 (`$.tool.call`/`$.mcp.call` annidati rifiutati in auto mode senza regola `allow`), #100926 (`$.config.list/set` senza righe `userConfig` fino a `/reload-plugins`), #100699 (fork di plugin che non riusa la cache del genitore), #100929 (`claude plugin test` senza implementazione di `$.ui.focus`).
- Due plugin che aggiungono lo stesso nome a `$` in `engine.create`: il d.ts dice che fallisce chi "sostituisce" un nome altrui; comportamento non provato (vedi 06).
- `UiScrollTarget` e alcuni rami minori di `SessionCompactResult` non sono stati letti per intero; i risultati di `scroll`/`focus` sono `{}` o `{ deny }` secondo i commenti del d.ts.
- La superficie è "EARLY ACCESS" e cambia da una release all'altra: ricontrollare la sezione 4 a ogni aggiornamento (vedi 10).

<a id="s7"></a>
## 7. Riferimenti incrociati

- [01_panoramica_architettura.md](./01_panoramica_architettura.md): cos'è un mod, catena di middleware, versioni.
- [02_struttura_plugin_manifest_userconfig.md](./02_struttura_plugin_manifest_userconfig.md): `plugin.json`, `hooks/hooks.json`, `userConfig`, `types`, `dependencies`.
- [03_eventi_e_catena_middleware.md](./03_eventi_e_catena_middleware.md): eventi `tool.call`, `tool.check`, `tool.describe`, `command.run`, `agent.offer`, `agent.spawn`, `session.*`, `turn.*`, `prompt.*`; `next`, tier, `.catch`.
- [05_ui_rendering.md](./05_ui_rendering.md): `$.ui.resolve`, `$.ui.blit`, `ui.render`, elementi, riquadri, bande, `$.ui.invalidate`.
- [06_stato_store_contratti_noun.md](./06_stato_store_contratti_noun.md): `$.state`, `$.store`, contratti `.d.ts`, nomi personalizzati con `engine.create`.
- [07_test_validazione_debug.md](./07_test_validazione_debug.md): `claude plugin validate`/`test`, `mock.*`, log di debug, messaggi di errore.
- [08_sicurezza_e_governance.md](./08_sicurezza_e_governance.md): `sec-default`, mod di policy, `prependPlugins`, `allowManagedModsOnly`, rischi delle chiamate `$`.
- [09_packaging_distribuzione_windows.md](./09_packaging_distribuzione_windows.md): percorsi, `CLAUDE_CODE_PLUGIN_DIRS`, `.cmd`, BOM, distribuzione su Windows.
- [10_changelog_e_compatibilita.md](./10_changelog_e_compatibilita.md): cronologia 2.1.287-2.1.296 delle API citate qui.
- [11_pattern_avanzati_e_pitfall.md](./11_pattern_avanzati_e_pitfall.md): pattern con timer, corse con scadenza, adattatore `$`-free, trappole misurate.
- [12_repository_e_mod_di_riferimento.md](./12_repository_e_mod_di_riferimento.md): mod della community che usano queste API.
- [13_idee_per_mod_complesse.md](./13_idee_per_mod_complesse.md): idee che combinano più nomi.
- [14_fonti_e_bibliografia.md](./14_fonti_e_bibliografia.md): elenco completo delle fonti.
- Esempi: [../esempi/01-policy-guard](../esempi/01-policy-guard) (ricetta 8), [../esempi/02-flightdeck](../esempi/02-flightdeck) (timer e stato), [../esempi/03-tools-agents-broker](../esempi/03-tools-agents-broker) (ricette 1 e 2), [../esempi/04-prompt-orchestrator](../esempi/04-prompt-orchestrator) (ricetta 10), [../esempi/05-noun-platform](../esempi/05-noun-platform) (nomi aggiunti), [../esempi/base](../esempi/base) (scheletro).
