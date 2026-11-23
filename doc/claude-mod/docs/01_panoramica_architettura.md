# 01 - Panoramica e architettura dei Claude Code mods

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: `appendice_note_ricerca_EN/01_official_docs.md`, `02_events_and_hooks.md`, `03_dollar_api_namespaces.md`, `04_ui_rendering.md`, `05_announcements_changelog_ecosystem.md`, `06_community_examples.md`, `07_practices_testing_security_windows.md`; skill `plugin-authoring` inclusa nella build 2.1.296 (`reference.md`, `types/claude-code.d.ts`); prove eseguite sulla build 2.1.296 con `claude plugin validate`, `claude plugin test` e `claude -p`.

**Leggimi prima**

- A cosa serve: dice che cos'è una mod (hooks module TypeScript dentro un plugin), come è fatta la catena middleware, quali sono le superfici, i budget e i limiti.
- Quando leggerlo: per primo, prima di qualunque altro file, e ogni volta che serve un numero (budget, limiti, versioni minime) o la mappa della KB.
- Prerequisiti: nessuno. Poi: 02 per la struttura del plugin, 03 per gli eventi, 16 per la scheda operativa, 15 per i termini.

Legenda dell'affidabilità, usata in fondo a righe e paragrafi:

| Etichetta | Significato |
| :- | :- |
| [verificato 2.1.296] | Eseguito sulla build 2.1.296, oppure dichiarato nel `claude-code.d.ts` / `reference.md` distribuiti con la build 2.1.296 |
| [doc ufficiale] | Documentazione web code.claude.com (stampata "as of v2.1.287"), CHANGELOG, articolo di lancio |
| [dedotto] | Inferenza non provata: da trattare come ipotesi |

Regola di precedenza: quando la documentazione web ("as of v2.1.287") e la build 2.1.296 divergono, vince la build, e il documento lo dice esplicitamente. L'elenco completo delle divergenze è in `10_changelog_e_compatibilita.md`.

## Indice

1. [In breve](#1-in-breve)
2. [Che cosa è un mod](#2-che-cosa-è-un-mod)
3. [Ambiente di esecuzione](#3-ambiente-di-esecuzione)
4. [Il modello a catena (middleware)](#4-il-modello-a-catena-middleware)
5. [Confronto con gli altri meccanismi e guida alla scelta](#5-confronto-con-gli-altri-meccanismi-e-guida-alla-scelta)
6. [Superfici, dove disegnano e requisiti di versione](#6-superfici-dove-disegnano-e-requisiti-di-versione)
7. [Quando i mod sono disattivati](#7-quando-i-mod-sono-disattivati)
8. [Mod integrati (built-in)](#8-mod-integrati-built-in)
9. [Limiti numerici](#9-limiti-numerici)
10. [Modello mentale per mod complessi](#10-modello-mentale-per-mod-complessi)
11. [Errori tipici con messaggio esatto](#11-errori-tipici-con-messaggio-esatto)
12. [Lacune e punti da verificare](#12-lacune-e-punti-da-verificare)
13. [Riferimenti incrociati](#13-riferimenti-incrociati)

---

## 1. In breve

- Un mod è un plugin il cui `hooks/hooks.json` contiene `"modules": ["./register.ts"]`: una sola voce, un file ES module che esporta `register(on, options)`. [verificato 2.1.296]
- Il codice gira dentro il processo di Claude Code, in un ambiente isolato: nessun DOM, nessun Node, nessun `require`, nessun `fetch`. Tutto ciò che esce dall'isolamento passa da `$` (le API dei mod). [verificato 2.1.296]
- Ogni hook ha la forma `($, e, next)`. `e` è congelato in profondità. `next(e)` esegue gli hook successivi e poi il comportamento di Claude Code. Un hook può osservare (`return next(e)`), riscrivere (`next({ ...e, campo })`) o rispondere (restituire un risultato senza chiamare `next`). [doc ufficiale] [verificato 2.1.296]
- Tutti i mod installati condividono un solo worker thread; i mod integrati girano `native`. [verificato 2.1.296]
- Gli hook sono fail-open: se un hook lancia, scade o restituisce la forma sbagliata, viene saltato. Un guard di sicurezza deve avere `.catch(...)` per fallire chiuso. [doc ufficiale] [verificato 2.1.296]
- Un mod non è in sandbox: ha i permessi dell'utente. Le regole di sicurezza e di governance sono in `08_sicurezza_e_governance.md`.
- I mod sono stati introdotti il 2026-10-01 con la versione 2.1.287 e sono attivi di default. L'API è ancora in movimento: dieci rilasci tra il 1 e il 9 ottobre, otto con voci sui mod. [doc ufficiale]
- Il d.ts generato dalla build vince su qualsiasi pagina web e su questa documentazione: l'intestazione dice "EARLY ACCESS: this surface may change between releases without notice". [verificato 2.1.296]

---

## 2. Che cosa è un mod

### 2.1 Definizione

Un mod è una funzione TypeScript/JavaScript, distribuita dentro un plugin ordinario, che si aggancia a eventi di Claude Code (chiamate a tool, richieste di permesso, invio del prompt, step del modello, disegno dell'interfaccia) e può agire prima, dopo, al posto di o attorno all'evento. [doc ufficiale]

Ciò che rende un plugin un mod è la sola presenza della chiave `modules` in `hooks/hooks.json`. Se `claude plugin validate` passa ma non stampa nessuna riga `hooks:`, la chiave manca o è scritta male. [doc ufficiale]

### 2.2 Struttura minima

```text
hello-mod/
|-- .claude-plugin/
|   `-- plugin.json        (manifest ordinario, nessun campo obbligatorio in più)
`-- hooks/
    |-- hooks.json         ("modules": una sola voce)
    `-- register.ts        (esporta register)
```

| File | Obbligatorio | Contenuto | Affidabilità |
| :- | :- | :- | :- |
| `.claude-plugin/plugin.json` | sì | Manifest. "Mods add no required fields." Il nome non può iniziare per `claude-`, `anthropic-`, `anthropics-`, `cc-plugin-` | [verificato 2.1.296] |
| `hooks/hooks.json` | sì | `modules`: array con un solo percorso relativo a questo file. Può contenere anche i settings hook sotto `hooks` | [verificato 2.1.296] |
| modulo hooks (`register.ts`) | sì | Esporta `register(on, options)`. Estensioni: `.js .mjs .cjs .jsx .ts .mts .cts .tsx` | [doc ufficiale] |
| `types/index.d.ts` (campo `types` del manifest) | solo se il mod usa `$.state` o aggiunge un nome a `$` | Dichiara `PluginState` e i nomi aggiunti | [doc ufficiale] |
| `*.test.ts` / `*.test.tsx` | no | Test eseguiti da `claude plugin test` | [doc ufficiale] |

Una sola voce in `modules`. Una seconda è rifiutata da `validate` con il messaggio esatto: [verificato 2.1.296]

```text
modules: hooks.json `modules` names one hooks module per plugin; a second entry is refused
```

Per distribuire il codice su più file si usano gli `import` relativi a partire da quell'unico ingresso (sezione 10).

### 2.3 La firma

```ts
import type { Register } from 'claude-code'

export const register: Register = (on, options) => {
  // on(evento, matcher?, hook) registra un hook e restituisce una registrazione
  // con un solo metodo: .catch(gestore)
}
```

Per `.js`: `/** @type {import('claude-code').Register} */`. [verificato 2.1.296]

Nota per chi impacchetta con un bundler: `export const register: Register = ...` funziona da sorgente `.ts`, ma un bundle a file singolo è stato rifiutato con `register is exported as "register" [or "i"], which is not a function declared at the top of this file`. Con `export function register(on) { ... }` come dichiarazione `function` di primo livello il bundle passa. [verificato 2.1.296]

Forma di un hook:

| Parte | Significato |
| :- | :- |
| `$` | Le API dei mod: 21 nomi principali (plugin, ui, model, audio, mcp, session, turn, prompt, tool, command, config, telemetry, agent, fs, store, state, clock, http, process, settings, env) più quelli aggiunti da altri plugin. Dettaglio in `04_api_dollar_namespaces.md` |
| `e` | Input dell'evento, congelato a ogni profondità: assegnare lancia un errore |
| `next` | Funzione e oggetto: `next(e)` prosegue la catena e risolve al risultato dell'evento |

I matcher (secondo argomento di `on`) accettano uno scalare, una RegExp, un array (any-of) o un oggetto parziale annidato: `{ tool: 'Bash' }`, `{ tool: ['Edit', 'Write'] }`, `{ tool: /^mcp__github__/ }`. [doc ufficiale] [verificato 2.1.296]

### 2.4 I tre verbi: osservare, riscrivere, rispondere

```ts
// hooks/register.ts di hello-mod: validate e test passano su 2.1.296
import type { Register } from 'claude-code'

export const register: Register = (on) => {
  // 1. OSSERVA: guarda l'evento e lo lascia passare invariato
  on('tool.call', { tool: 'Bash' }, ($, e, next) => {
    $.ui.log('Bash: ' + e.command, { to: 'debug' })
    return next(e)
  })

  // 2. RISCRIVE: passa a next() una copia modificata (e è congelato)
  on('prompt.submit', ($, e, next) => next({ ...e, text: e.text.trim() }))

  // 3. RISPONDE: restituisce un risultato senza chiamare next
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'ping', description: 'Risponde pong' })
    return next(e)
  })
  on('command.run', { command: 'ping' }, () => ({ text: 'pong' }))
}
```

Con `hooks.json` = `{ "description": "hello-mod hooks module", "modules": ["./register.ts"] }` si ottiene: [verificato 2.1.296]

```text
> ./register.ts hooks: tool.call{tool=Bash}, prompt.submit, session.start, command.run{command=ping}
> ./register.ts answers its own command: command.run{command=ping}
> ./register.ts gating hook without .catch: tool.call{tool=Bash}
> ./register.ts gating hook without .catch: prompt.submit
> ./register.ts calls: $.command.register, $.ui.log
√ Validation passed
```

E `claude -p "/ping" --plugin-dir ./hello-mod` stampa `hello-mod: pong` (Claude Code antepone il nome del plugin al testo di un comando). [verificato 2.1.296]

Per agire dopo l'evento: `const r = await next(e); /* ... */ return r`. Per gli eventi in streaming (`turn.step`, `process.spawn`) l'hook è un generatore asincrono: `async function* ($, e, next) { const r = yield* next(e); return r }`. [doc ufficiale] [verificato 2.1.296]

---

## 3. Ambiente di esecuzione

### 3.1 Che cosa esiste e che cosa no

| Elemento | Stato nella build 2.1.296 | Affidabilità |
| :- | :- | :- |
| `console`, `setTimeout`, `setInterval`, `clearTimeout`, `TextEncoder`/`TextDecoder`, `URL`, `URLSearchParams`, `AbortController`, `crypto` (oggetto, `crypto.subtle`), `structuredClone`, `performance`, `Intl`, `globalThis`, `atob`/`btoa` | Presenti | [verificato 2.1.296] (sonda `/globals`) |
| `process`, `Buffer`, `require`, `module`, `fetch`, `queueMicrotask`, `window`, `document`, `navigator`, `Bun`, `Deno`, `WebAssembly`, `__dirname`, `__filename` | `undefined` | [verificato 2.1.296] |
| `eval` e `new Function` su stringa | Non ammessi (lanciano) | [verificato 2.1.296] (dichiarato nel d.ts) |
| `h` e `Fragment` (JSX classico) e namespace `JSX` | Globali forniti dal motore; il motore antepone il pragma `@jsx h`; non vanno dichiarati né importati | [verificato 2.1.296] |
| Elementi UI (`Box`, `Text`, ...) | Non sono globali: si ottengono da `$.ui.resolve(e)` | [verificato 2.1.296] |

Discrepanza documentazione/build sui timer: la documentazione web e il d.ts dicono "nessun timer" (l'attesa passa da `$.clock`), mentre sulla build 2.1.296 `setTimeout`, `setInterval` e `clearTimeout` esistono e funzionano. Vince la build, ma la raccomandazione operativa resta `$.clock.after`/`$.clock.every`: i timer di `$.clock` si fermano al reload del modulo, mentre l'attesa su una propria promise (stile `setTimeout`) conta nel budget di 10 secondi dell'hook e non sopravvive a un reload. [verificato 2.1.296] [dedotto per la raccomandazione]

Dove vada l'output di `console` non è stato verificato: per le tracce usare `$.ui.log(testo, { to: 'debug' })`, che scrive nel log di debug. [doc ufficiale]

### 3.2 Moduli e import

- Solo ES module, qualunque sia il suffisso. Niente `require`. [verificato 2.1.296]
- Import ammessi: file relativi dentro la cartella del plugin (con o senza estensione: `'../src/core.ts'`, `'./util'`) e l'unico import "bare" `claude-code` (tipi e helper `atom`, `read`, `update`, `derive`, `memberOf`). I test importano anche `claude-code/testing`. [verificato 2.1.296]
- Niente npm. Un pacchetto di terze parti è utilizzabile solo copiandone il codice dentro il plugin o impacchettandolo in un file. [dedotto]
- Niente `import()` dinamico: `a dynamic import(); a hooks module imports its own files with an import declaration, as in import { name } from "./file.js"`. [verificato 2.1.296]
- Importare un pacchetto esterno: `cannot import "lodash" (from hooks/register.ts): a hooks module imports its own files by relative path and "claude-code", nothing else`. [verificato 2.1.296]

### 3.3 Un solo worker

- `hooks worker spawned (one for every plugin)` compare una volta per processo. I mod installati girano nel worker (`worker`), i built-in `native`. [verificato 2.1.296]
- Un hook che non cede mai il controllo (un ciclo senza `await`) blocca il worker per tutti i mod: può far scaricare quel mod (`<mod> was unloaded: it crashed the hooks worker`). Tre arresti non attribuibili scaricano tutti i mod non built-in (sezione 7). [doc ufficiale]
- Costo misurato: un passaggio nella catena `tool.call` aggiunge qualche millisecondo (media 4.39 ms con un mod, 5.22 ms con altri due hook; misura su un ciclo di 200 `$.tool.call` annidate, ordine di grandezza e non benchmark). [verificato 2.1.296]

### 3.4 Analisi statica

Prima del caricamento `claude plugin validate` e il loader leggono il sorgente senza eseguirlo. Un mod che usa `$` in modo non leggibile non viene caricato. Regole principali (dettaglio in `07_test_validazione_debug.md`):

| Regola | Messaggio di errore esatto (parte iniziale) | Affidabilità |
| :- | :- | :- |
| Ogni chiamata si scrive per intero `$.noun.method(...)` | `$.ui is used as a value (a noun of $ bound, passed or read)` per `const ui = $.ui` | [verificato 2.1.296] |
| Il nome dell'evento in `on()` è un letterale | `the event name passed to on() is not a string literal` | [verificato 2.1.296] |
| L'evento esiste | `"tool.calls" is not an event` | [verificato 2.1.296] |
| `$` passato a una funzione solo se dichiarata al primo livello dello stesso file | `$ is passed to "readIt", imported from "../src/bad.ts": $ is followed only into a function declared in this same file, never across an import` | [verificato 2.1.296] |
| L'hook è un letterale di funzione o il nome di una funzione | `the hook is not a function literal or the name of one` (rifiuta `on('tool.call', makeGuard(cfg))`) | [verificato 2.1.296] |
| Stesso evento senza matcher registrato due volte | `on("session.start") is registered twice without a matcher` | [doc ufficiale] |

---

## 4. Il modello a catena (middleware)

### 4.1 Tier e ordine

Il d.ts dichiara cinque tier, dal più esterno al più interno: [verificato 2.1.296]

```ts
const TIERS: readonly ["prepend", "user", "append", "builtin", "core"];
```

| Tier | Chi ci sta |
| :- | :- |
| `prepend` | Plugin gestiti che un amministratore antepone (`prependPlugins`) |
| `user` | Tutto ciò che una persona installa o carica con `--plugin-dir` |
| `append` | Plugin gestiti accodati (`appendPlugins`) |
| `builtin` | Plugin inclusi nel binario |
| `core` | L'anello più interno: il motore di Claude Code |

Il primo mod è il più esterno: vede l'evento per primo e il risultato per ultimo, e decide se gli altri girano. Un mod successivo non può impedire a uno precedente di vedere un evento. Dentro uno stesso modulo gli hook girano nell'ordine delle chiamate a `on`. [doc ufficiale] [verificato 2.1.296]

Ordine descritto dalla documentazione web (quattro gruppi): 1) `sec-default@builtin`, i mod in `prependPlugins` e gli altri mod dell'organizzazione non in `appendPlugins`; 2) i mod installati dall'utente (un mod gira prima dei mod che elenca in `dependencies`); 3) i mod in `appendPlugins`; 4) gli altri built-in. La posizione esatta di `sec-default` rispetto ai cinque tier del d.ts non è risolta: la documentazione web la mette per prima (davanti ai mod utente), mentre `TIERS` (`prepend`, `user`, `append`, `builtin`, `core`) elenca `builtin` al quarto posto. Ipotesi di conciliazione non provata: la guardia è nella lista `prependPlugins`, il cui default la contiene. Non dipendere da nessuna delle due letture; sondare con `next.origin.tier` e `next.trace`. Vedi Lacune. [doc ufficiale] [dedotto]

Rapporto con i settings hook `PreToolUse` e con `tool.check`: [doc ufficiale]

1. Gli hook `PreToolUse` delle managed settings girano prima del `tool.call` del primo mod; il loro blocco è definitivo. Se un mod riscrive la chiamata, girano di nuovo sulla chiamata riscritta.
2. Gli altri `PreToolUse` (file di settings, `hooks/hooks.json` dei plugin) girano dopo l'ultimo mod che chiama `next`, come parte del comportamento di Claude Code. Un mod che risponde a `tool.call` senza `next` impedisce loro di girare.
3. `tool.check` scatta dopo `tool.call`, i `PreToolUse` e le regole di permesso: `next(e)` risolve alla loro decisione. Un hook può rispondere `{ decision: 'allow' | 'ask' | 'deny' }`, quindi un mod utente può approvare una chiamata che un `PreToolUse` non gestito aveva bloccato.

### 4.2 Che cos'è `next`

| Membro | Significato | Affidabilità |
| :- | :- | :- |
| `next(e)` | Esegue gli hook successivi poi il motore; risolve al risultato dell'evento | [doc ufficiale] |
| `next.signal` | `AbortSignal` che scatta quando l'evento è abbandonato (per esempio interruzione dell'utente) | [doc ufficiale] |
| `next.origin` | `{ plugin, tier }` di chi ha sollevato l'evento; il motore è `{ plugin: 'engine', tier: 'core' }` | [doc ufficiale] |
| `next.budget` | `{ ms, remainingMs }` del limite di tempo dell'hook | [doc ufficiale] |
| `next.trace` | Elenco dei collegamenti della catena già eseguiti sotto il chiamante: per ciascuno `index`, `plugin`, `tier`, `event`, `outcome` (`caught`, `expired`, `kept`, `passed`, `rejected`, `returned`, `skipped`), `ms`, `received`, `returned` | [verificato 2.1.296] |
| `next.to(e, tier)` | Salta a un tier successivo senza passare per quelli intermedi. Solo per hook gestiti: `prepend` può nominare `append`, `builtin` o `core`; `append` solo `core`; nessun hook utente salta i tier dell'organizzazione | [verificato 2.1.296] |
| `next.error`, `next.called` | Solo dentro un gestore `.catch` | [doc ufficiale] |

`HookBudget` nel d.ts: `ms: 10_000` (per dispatch), `catchMs: 1_000`, `lingerMs: 5_000` (quanto un hook può continuare dopo l'abort di `next.signal`). Il budget conta solo il tempo proprio dell'hook: l'orologio si ferma mentre una `next(e)` o una qualunque chiamata `$` è in corso (fa eccezione l'attesa di `$.clock`). [verificato 2.1.296]

### 4.3 Famiglie di eventi e pattern

`on()` accetta quattro famiglie di nomi: [verificato 2.1.296]

| Famiglia | Quanti | Esempi |
| :- | :- | :- |
| Eventi del motore | 46 | `tool.call`, `tool.check`, `prompt.submit`, `turn.step`, `session.start`, `plugin.register` |
| Eventi `classic.<Evento>` (uno per ogni settings hook) | 33 | `classic.Stop`, `classic.PreToolUse`, `classic.SessionStart` |
| Eventi "op": ogni metodo `$` che non è già un evento del motore | 62 | `fs.read`, `fs.write`, `ui.toast`, `process.run` |
| Eventi dei nomi aggiunti dai plugin | aperto | `<noun>.<metodo>` |

I 141 nomi fissi sono un insieme chiuso in 2.1.296 (conteggio calcolato per script sul d.ts, non letto in una frase). Pattern ammessi: un nome, `*`, `ns.*`, `!nome`; `*` non seleziona gli eventi `telemetry.*` per un plugin installato. [verificato 2.1.296]

Ogni chiamata `$` è anche un evento con lo stesso nome senza `$.`: un hook su `fs.write` vede le scritture di tutti i mod che stanno dopo di lui e può passarle (`next(e)`), rifiutarle (`{ deny }`) o rispondere (`{ value }`). L'hook chiamante viene saltato per la propria chiamata e `next.origin` nomina il chiamante. [verificato 2.1.296]

Vocabolario di rifiuto per evento (dettaglio in `03_eventi_e_catena_middleware.md`): [verificato 2.1.296]

| Evento | Come si rifiuta o si risponde |
| :- | :- |
| `tool.call` | `{ deny: motivo }` oppure `{ result }` |
| `tool.check` | `{ decision: 'deny' }` (anche `allow`, `ask`) |
| `prompt.submit` | `{ drop: motivo }` |
| `plugin.register` | `{ refuse: motivo }` |
| `config.set`, `agent.spawn`, chiamate `$` | `{ deny: motivo }`; per le chiamate `$` anche `{ value }` |
| `session.compact` | `{ skip: motivo }` |
| `session.receive` | `{ consumed: motivo }` |
| `session.send` | `{ isDelivered: false, reason }` |
| `agent.offer` | `{ isOffered: false }` |
| `prompt.section`, `prompt.attachment` | `{ text: null }` |
| `telemetry.log`, `telemetry.mark` | `{ deny: motivo }` |

### 4.4 Fallimento: fail-open di default

Un hook senza `.catch` che lancia, scade o restituisce la forma sbagliata viene saltato se ha fallito prima di chiamare `next` (gira al suo posto il gestore successivo); se ha fallito dopo che `next` si era risolto, quel risultato resta e nulla gira due volte. La sessione continua e una riga nomina mod, evento e motivo (`my-mod: tool.call hook skipped: threw Error: boom`), una volta per evento e tipo di fallimento fino al reload. [doc ufficiale] [verificato 2.1.296]

Idioma canonico per un guard (fail-closed): [verificato 2.1.296]

```ts
on('tool.call', { tool: 'Bash' }, guard)
  .catch(($, e, next) => (next.called ? next(e) : { deny: 'guard failed: ' + next.error.kind }))
```

- Il gestore ha 1 secondo e, se a sua volta lancia, l'hook resta saltato.
- `next.error.kind` vale `throw`, `timeout` oppure `re-entry` (con `cause: 'lent'`). La documentazione web elenca solo i primi due: divergenza, vince la build. [verificato 2.1.296]
- Su `tool.check` il gestore risponde `{ decision: 'deny' }` in entrambi i casi.
- Un hook "non gira mai sotto il proprio frame": una chiamata fatta da un altro hook sotto una `$` di questo hook rientra e il gestore `.catch` risponde al suo posto (`re-entry`); dentro quel gestore una chiamata `$` si rifiuta. [verificato 2.1.296]

Il tema completo (fail-closed con snapshot, fail-open per hook cosmetici) è in `08_sicurezza_e_governance.md` e `11_pattern_avanzati_e_pitfall.md`.

---

## 5. Confronto con gli altri meccanismi e guida alla scelta

### 5.1 La tabella di Anthropic (quattro meccanismi)

| | Mod | Settings hook | Skill | MCP server |
| :- | :- | :- | :- | :- |
| Che cos'è | Funzioni in un plugin, in-process | Comando shell, richiesta HTTP o prompt su un evento del ciclo di vita | Istruzioni `SKILL.md` | Processo esterno che dà tool a Claude |
| Che cosa cambia | Tool call, prompt, comandi, turni, UI | Via libera/blocco, argomenti e risultati dei tool, contesto aggiunto | Ciò che Claude sa e fa | I tool disponibili |
| Disegna UI | Sì | No | No | No |
| Che cosa si scrive | JS/TS | Script o configurazione | Markdown | Server in qualunque linguaggio |
| Si sceglie quando | Serve un pannello, una banda sopra il prompt, un comando custom o la riscrittura di eventi | Esiste già uno script per bloccare, consentire o loggare | Si incollano sempre le stesse istruzioni | Claude deve raggiungere un sistema esterno |

Fonte: pagina "Mods overview" [doc ufficiale].

### 5.2 Matrice estesa

Anthropic non pubblica una matrice a nove vie: questa è una sintesi delle pagine su mod, sub-agent, output style, status line, Agent SDK e plugin. [dedotto per la sintesi; le singole celle sono [doc ufficiale]]

| Meccanismo | Dove gira / forma | Disegna UI | Riscrive o risponde a eventi | Superfici | Si sceglie quando |
| :- | :- | :- | :- | :- | :- |
| Mod | In-process (worker condiviso); `register(on, options)` | Sì: pane, banda sopra il prompt, righe ridisegnate, spinner, dialog (non il prompt di permesso) | Sì: `tool.call`, `tool.check`, `prompt.submit`, `turn.step`, `session.append`, `config.set`, `agent.spawn`, anche le chiamate `$` degli altri mod | Disegna in terminale e Desktop (tab Code); gira anche in VS Code, `-p`, SDK, Remote Control, cloud (senza disegno) | Pannello, banda, comando senza turno del modello, riscrittura di eventi, stato in-process |
| Settings hook | Processo esterno (comando, HTTP, prompt, agent) in settings o `hooks/hooks.json` | No | Sì, per evento: blocca/consente, cambia argomenti e risultati, aggiunge contesto | Tutte | Script esistente per bloccare, consentire o loggare; dal 2.1.295 `onFailure: "block"` per fallire chiuso |
| Regola di permesso | Configurazione (`Bash(npm test)`, ...) | No | Consente/nega comandi e percorsi fissi | Tutte | Decisione nota in anticipo e senza stato |
| Skill | `SKILL.md` caricato quando serve; può girare come comando | No | No | Tutte | Procedura o conoscenza ripetuta (`CLAUDE.md` per i fatti sempre attivi) |
| Sub-agent | Markdown con YAML; prompt di sistema, tool e contesto propri; restituisce un riassunto | No | No; un mod può nasconderlo (`agent.offer`), rifiutarlo o cambiarne il modello (`agent.spawn`), registrarne di nuovi (`$.agent.register`) | Tutte | Compito delegato con contesto isolato |
| Slash command | Le skill ora fungono da comandi; un mod registra un `/comando` con `$.command.register` che risponde subito, anche a turno in corso | Il comando di un mod può rispondere con testo o aprire un pane | Il comando di un mod risponde da solo | Comandi dei mod rifiutati su Remote Control nella versione 2.1.270 (non verificato oggi) | Prompt riusabile (skill) contro codice immediato (mod) |
| MCP server | Processo esterno; un mod può chiamare i server collegati (`$.mcp.call`) o connettere quelli del proprio manifest (`$.mcp.connect`) | No | No | Tutte | Claude deve raggiungere un sistema esterno; per un tool in-process basta `$.tool.register` |
| Output style | Istruzioni inviate a ogni richiesta (file Markdown) | No | No: è un'istruzione, nulla la fa rispettare | Tutte (menu e `/output-style`) | Voce, ruolo o formato di ogni risposta |
| Status line | Script che riceve il JSON di sessione su stdin e stampa una riga | Solo una riga di barra | No | Terminale | Informazione di contesto, costo o git sempre visibile |
| Agent SDK | Libreria Python/TypeScript che incorpora il loop dell'agente | Non applicabile (la tua app); il disegno dei mod non compare | Tramite hook SDK; gli hook dei mod girano comunque | Programmatica | Incorporare l'agente nel proprio prodotto |
| Plugin | Contenitore: skill, agent, hook, server MCP e, se ha un modulo hooks, un mod | Solo tramite il modulo hooks | Solo tramite il modulo hooks | CLI, VS Code, Desktop; il cloud ne carica un sottoinsieme | Impacchettare e distribuire |

### 5.3 Regole di scelta (da applicare nell'ordine)

1. La decisione è nota in anticipo, riguarda un comando o un percorso fisso e non dipende dallo stato: regola di permesso, nessun codice. Usare `tool.check` solo se la decisione dipende da stato vivo. I controlli a pattern sul testo del comando sono un promemoria per Claude, non un confine di sicurezza. [doc ufficiale]
2. Servono conoscenza o procedura per Claude: skill (o `CLAUDE.md` per fatti sempre attivi).
3. Claude deve raggiungere un sistema esterno o servono tool nuovi: server MCP; per un tool in-process senza processo esterno, `$.tool.register` (dal 2.1.293 `isDeferred: false` lo elenca fin dall'inizio invece di tenerlo dietro la ricerca dei tool).
4. Esiste già uno script per bloccare, consentire o loggare, e deve funzionare anche in VS Code: settings hook. Se il blocco deve essere definitivo, hook gestito (`PreToolUse` nelle managed settings).
5. Serve un lavoratore isolato con prompt e tool propri: sub-agent.
6. Serve un tono o un formato diverso: output style.
7. Serve una semplice lettura sempre visibile dal JSON di sessione: status line (un mod se deve essere interattiva).
8. Serve incorporare l'agente in un'applicazione: Agent SDK (gli hook dei mod girano, il disegno no).
9. In tutti gli altri casi, e solo se serve almeno una di queste cose, un mod: UI (pane, banda, righe ridisegnate, dialog), stato in-process condiviso fra gestori, riscrittura o risposta a prompt, tool, turni e permessi, un comando slash che risponde senza un turno del modello.

Esempi di applicazione: [dedotto]

| Esigenza | Scelta | Motivo |
| :- | :- | :- |
| Vietare `git push --force` | Regola `deny` di permesso (o `PreToolUse` gestito) | Decisione fissa, nessun codice |
| Pannello con consumo di token e costo | Mod | Serve UI e stato |
| Comando `/stato` che risponde subito, anche a turno in corso | Mod (`$.command.register` con `immediate`) | Nessun turno del modello |
| Insegnare la convenzione dei commit | Skill o `CLAUDE.md` | È conoscenza |
| Tool che interroga un servizio esterno | Server MCP | Sistema esterno |
| Revisione in contesto isolato | Sub-agent | Contesto separato |
| Redigere segreti dall'output dei tool | Mod (`tool.call` con `const r = await next(e)`) oppure settings hook se lo script esiste già | Dipende dallo stato che serve conservare |
| Audit di ogni `$.fs.write` fatta dagli altri mod | Mod di policy (`fs.write`, `plugin.register`) | Solo un mod vede le chiamate `$` |

### 5.4 Combinazioni e avvertenze

- Un plugin può contenere insieme skill, settings hook, server MCP e un modulo hooks. Le skill e i settings hook restano supportati e nulla è deprecato. [doc ufficiale]
- Gli hook dei mod e i settings hook sono livelli, non sostituti: l'ordine di sicurezza è hook gestito, poi mod, poi altri hook. [dedotto dalle regole di ordinamento]
- I mod non devono essere l'unico strato di enforcement di una policy di sicurezza: c'è un interruttore remoto, il default è fail-open e tre arresti del worker scaricano tutti i mod. Regole di permesso, managed settings e hook gestiti sono i controlli più forti. [doc ufficiale] [dedotto per la conclusione]
- Un hook su `classic.<Evento>` è solo un ponte: il bug aperto #100869 segnala che `classic.*` non raggiunge il modulo sulla 2.1.295. Se serve osservare `Stop` o `Notification` in modo affidabile, tenere un settings hook come rete di sicurezza. [doc ufficiale]

---

## 6. Superfici, dove disegnano e requisiti di versione

### 6.1 Dove girano e dove disegnano

| Dove si usa Claude Code | Gli hook girano | Il disegno compare | Affidabilità |
| :- | :- | :- | :- |
| `claude` in un terminale (anche terminale integrato di un editor e plugin JetBrains) | Sì | Sì | [doc ufficiale] |
| Tab Code dell'app Desktop (non WSL) | Sì | Sì, tranne gli elementi solo-terminale (`Raster`, `Image`) | [doc ufficiale] |
| Sessione WSL nell'app Desktop | No: i plugin non sono disponibili in WSL | No | [doc ufficiale] |
| Pannello chat dell'estensione VS Code | Sì | No | [doc ufficiale] |
| `claude -p` e Agent SDK | Sì | No | [doc ufficiale] |
| Remote Control (claude.ai o app mobile) | Sì, nella sessione sulla macchina | Nel terminale della macchina | [doc ufficiale] |
| Sessione cloud | Sì, per i plugin che arrivano nella sessione cloud | No | [doc ufficiale] |

Il prompt di permesso non è un sito di rendering: un mod non può cambiarlo. [doc ufficiale]

Divergenza documentazione/build sulle superfici: il d.ts dichiara quattro superfici di rendering (`RenderSurface = 'terminal' | 'desktop' | 'mobile' | 'vscode'`), mentre la documentazione web ne descrive due (`e.surface` è `terminal` o `desktop`). Nel d.ts `Pane`, `AskUserQuestion` e i siti del transcript sono "raised on every surface", `Svg` vale per desktop/vscode/mobile, `Input`/`Select` anche per vscode, `Client` solo per terminale e desktop. Questo non significa che VS Code e mobile disegnino oggi: la documentazione dice di no e la issue aperta #99401 riporta che nel pannello chat di VS Code `$.session.surfaces()` restituisce `[]` e `$.ui.open` dichiara "placed" senza mostrare nulla (versione 2.1.288). [verificato 2.1.296 per il d.ts] [doc ufficiale per il comportamento]

### 6.2 Siti di rendering ed elementi (sintesi)

- Siti (`e.component` in un hook `ui.render`): `Pane`, `AbovePrompt`, `UserMessage`, `AssistantMessage`, `ToolUse`/`ToolResult`/`ToolGroup`, `CommandOutput`, `AskUserQuestion`, `ToolProgress` (solo terminale), `Spinner`, `TurnDuration` (solo terminale), `InfoNotice` (solo terminale), `SessionMode`, `PromptHint`. [doc ufficiale]
- Elementi da `$.ui.resolve(e)`: `Box`, `Text`, `Button`, `Link`, `Code`, `Markdown`, `Input`, `Select`, `Client`, `Svg` (desktop), `Raster` e `Image` (terminale). [doc ufficiale]
- Un mod che disegna può controllare in quale app gira e ripiegare su una riga di transcript (`$.ui.log`) o sul testo di risposta di un comando. [doc ufficiale]
- Dettagli completi in `05_ui_rendering.md`.

### 6.3 Requisiti di versione e piano

| Requisito | Valore | Affidabilità |
| :- | :- | :- |
| Terminale | Claude Code 2.1.287 o successivo (`claude --version`) | [doc ufficiale] |
| App Desktop | Include il proprio Claude Code: i mod funzionano dalla 2.1.286 (`/status` nella tab Code) | [doc ufficiale] |
| Stato di default | Attivi di default | [doc ufficiale] |
| `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS` | Ignorata dalla 2.1.287 a qualsiasi valore; `0` NON disattiva i mod | [doc ufficiale] |
| Piano | Nessuna restrizione sui mod stessi. Dipende dal piano solo se si carica `sec-default` | [doc ufficiale] |
| Utenti gateway (`ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN`) senza account Anthropic | I mod restavano spenti fino alla 2.1.290 | [doc ufficiale] |
| `cc-plugin-you-should-know` | Spento di default; solo sessioni first-party con telemetria attiva | [doc ufficiale] |

### 6.4 Nota Windows (dettaglio in `09_packaging_distribuzione_windows.md`)

- `CLAUDE_CODE_PLUGIN_DIRS` usa `;` come separatore su Windows. [doc ufficiale]
- Nel JSON e in `modules` usare sempre barre dritte: `".\\register.ts"` passa `validate` ma `claude plugin test` lo rifiuta con `(path-traversal)`. [verificato 2.1.296]
- Un BOM UTF-8 all'inizio di `hooks/hooks.json` è fatale (`json: Invalid JSON syntax: JSON Parse error: Unrecognized token ''. At runtime this breaks the entire plugin load.`); CRLF è invece accettato. [verificato 2.1.296]
- `$.process.run` prende un argv senza shell: gli shim `.cmd` di Windows probabilmente non partono (da provare). [dedotto]
- Il sandbox del tool Bash non copre i processi avviati da un mod. [doc ufficiale]

---

## 7. Quando i mod sono disattivati

### 7.1 Tabella delle cause

| Causa | Effetto | Messaggio o riga esatta | Come si ripristina | Affidabilità |
| :- | :- | :- | :- | :- |
| `"disableAllHooks": true` in `~/.claude/settings.json` | Nessun mod installato, nessun settings hook utente, niente status line personalizzata; ciò che gestisce l'organizzazione continua | motivo: `only managed plugins and built-in plugins run` | Rimuovere la chiave | [doc ufficiale] |
| `disableAllHooks` nelle managed settings | Ferma i mod installati (anche dell'organizzazione) e gli hook gestiti | motivo: `disableAllHooks in managed settings` | Solo l'amministratore | [doc ufficiale] |
| `allowManagedHooksOnly` | Girano solo plugin gestiti e built-in; blocca anche gli hook nei file di settings utente | motivo: `only managed plugins and built-in plugins run` | Solo l'amministratore | [doc ufficiale] |
| `allowManagedModsOnly` (opzione di `sec-default`) | Girano solo i mod dell'organizzazione e i built-in; i settings hook, la status line e `/goal` continuano | `mods are limited to your organization's by policy (allowManagedModsOnly)` | Solo l'amministratore | [doc ufficiale] |
| `--safe-mode` | Disattiva tutti i mod installati (anche dell'organizzazione); i built-in girano | nessuna riga dedicata documentata | Riavviare senza il flag | [doc ufficiale] |
| `--bare` | Nessun hooks module per i plugin installati non gestiti | `installed plugins that are not managed load no hooks module in this mode (--bare)` | Riavviare senza il flag | [doc ufficiale] |
| Cartella non fidata (sessione interattiva) | Nessun mod carica finché non si risponde al prompt di fiducia | nessuna riga | Avviare `claude` nella cartella e accettare | [doc ufficiale] |
| Interruttore remoto di Anthropic | I mod installati sono spenti e nessuna impostazione locale lo annulla | motivo nel debug: `hooks modules are turned off for installed plugins in this process`; in `plugin test`: `hooks modules are turned off in this process` | Nessun rimedio locale | [doc ufficiale] |
| Tre arresti del worker non attribuibili | Tutti i mod non built-in (dell'organizzazione inclusi) scaricati; la riga arriva al transcript in ogni sessione interattiva | `hooks: mods that run in the hooks worker are off for this session: it crashed 3 times` | `/reload-plugins` | [doc ufficiale] |
| Un solo mod blocca il worker | Quel mod viene scaricato | `<mod> was unloaded: it crashed the hooks worker` | Correggere il codice, `/reload-plugins` | [doc ufficiale] |
| `disableSideloadFlags` | Rifiuta `--plugin-dir` e `--plugin-url`, impedisce il caricamento dei mod scritti da Claude, rifiuta anche `--agents` e `--mcp-config` | nessuna riga documentata | Solo l'amministratore | [doc ufficiale] |
| Mod scritto da Claude in `claude -p` o in modo `dontAsk` | Non carica: nessuno può approvare | nessuna | Sessione interattiva | [doc ufficiale] |
| Sessione WSL dell'app Desktop | Nessun plugin, quindi nessun mod | nessuna | Usare una sessione nativa o il terminale WSL | [doc ufficiale] |
| Due plugin con lo stesso nome | Vince quello gestito o caricato per primo; dalla 2.1.296 `/plugin` mostra una nota per il plugin escluso | motivo: `another plugin of that name loads first` | Rinominare uno dei due | [doc ufficiale] |
| Versione precedente alla 2.1.287 | I mod non esistono | - | Aggiornare | [doc ufficiale] |
| `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS=0` | Nessun effetto (ignorata) | - | Usare `disableAllHooks` o `allowManagedModsOnly` | [doc ufficiale] |

Formato del motivo nel log di debug: `hooks module <id> not loaded: <motivo>` (esempio: `hooks module first-mod@inline not loaded: disableAllHooks in managed settings`). Un modulo rifiutato ha comunque eseguito una volta il suo codice di primo livello in un contesto chiuso, senza `$`, prima del rifiuto. [doc ufficiale]

I messaggi sono nel transcript (riga attenuata) solo in una sessione che ricarica a caldo una cartella di plugin; altrove sono solo nel log di debug (`claude --debug` o `--debug-file <percorso>`); con `claude -p --plugin-dir` vanno su stderr. [doc ufficiale]

### 7.2 Procedura di diagnosi

1. `claude --version`: almeno 2.1.287.
2. In una cartella senza alcun mod, eseguire `claude plugin test`. Il messaggio dice se i mod possono caricare: [doc ufficiale]

| Il messaggio contiene | Significato |
| :- | :- |
| `no hooks module to load` | I mod possono caricare; in questa cartella non c'è nessun mod |
| `hooks modules are turned off here` | `disableAllHooks` nelle tue settings o policy dell'organizzazione |
| `hooks modules are turned off in this process` | Interruttore remoto di Anthropic |

`allowManagedModsOnly` non viene riportato da questo comando. Dalla 2.1.288 il comando non segnala più "spento da remoto" per un'impostazione salvata vecchia.

3. `/plugin`: sotto le schede compare una riga attenuata come `1 mod active · first-mod` (omette i built-in).
4. `claude --debug-file <file> --plugin-dir <cartella>` e cercare il nome del mod (`<nome>@inline`, `hook failed`, `did not load`).
5. `claude --safe-mode` per verificare se il problema è causato da un mod installato.

---

## 8. Mod integrati (built-in)

Visibili in `/plugin` sotto "Built-in"; non si aggiornano né si disinstallano; girano `native` e non nel worker. [doc ufficiale] [verificato 2.1.296]

| Nome in `/plugin` | Che cosa fa | Come si spegne |
| :- | :- | :- |
| `cc-plugin-agents-md` | Carica `AGENTS.md` come istruzioni di progetto (opzione `userConfig`: `claude-md-or-agents-md` di default, `claude-md-and-agents-md`, `managed-only`) | Disabilitarlo in `/plugin` o scegliere quali file di istruzioni caricare |
| `cc-plugin-diff` | Prende in carico `/diff` e ne disegna il pane (sessioni interattive in terminale) | Disabilitarlo in `/plugin` (`/diff` torna alla versione interna) |
| `cc-plugin-plugin-authoring` | Fornisce a Claude la skill `plugin-authoring`; nessun codice mod | Disabilitarlo in `/plugin` |
| `cc-plugin-sec-default` | Il guard di sicurezza (vedi `08_sicurezza_e_governance.md`) | Non può essere spento dall'utente |
| `cc-plugin-telemetry` | Invia record analitici di Claude Code e dei built-in; aggiunge metodi che altri mod possono chiamare | Disabilitarlo in `/plugin` o `DISABLE_TELEMETRY` |
| `cc-plugin-you-should-know` | Agente laterale che mostra note sopra il prompt nelle attività lunghe; spento di default | `/plugin enable cc-plugin-you-should-know@builtin` per accenderlo |

- `--bare`, `--safe-mode` e `disableAllHooks` (nei propri file) non fermano i built-in; l'interruttore remoto riguarda anche `plugin-authoring`. [doc ufficiale]
- Codice sorgente pubblico di quattro di essi (`diff`, `agents-md`, `sec-default`, `telemetry`) nella cartella `mods/` del repository `anthropics/claude-code`: ciascuno è un plugin completo con modulo hooks e test, e il modo migliore di vedere stile e struttura reali di Anthropic. [doc ufficiale]
- Anthropic dichiara l'intenzione di spostare altre funzioni interne verso i mod nel tempo, senza nominare funzioni o date. [doc ufficiale]
- Issue aperta #100843: `you-should-know` non esegue i suoi controlli nella tab Code di Desktop su Windows (2.1.295). [doc ufficiale]
- Esempi di riferimento e repository della community: `12_repository_e_mod_di_riferimento.md`.

---

## 9. Limiti numerici

| Limite | Valore | Note | Affidabilità |
| :- | :- | :- | :- |
| Tempo proprio di un hook per evento | 10 s | Esclude il tempo dentro `next` e dentro una chiamata `$` diversa da `$.clock.sleep`. Misurato: `ran past its 10s budget`, `settled in 10013.1ms` | [verificato 2.1.296] |
| Gestore `.catch` | 1 s | Dentro una chiamata `$` si rifiuta in caso di re-entry | [verificato 2.1.296] |
| Tutti gli hook `session.end` insieme | 1.5 s | | [doc ufficiale] |
| `lingerMs` | 5 s | Quanto un hook può continuare dopo l'abort di `next.signal`. Assente dalla documentazione web | [verificato 2.1.296] |
| `$.process.run` | 30 s di default, 10 min al massimo; 4 MiB per stream | Nessuna shell: argv come array | [doc ufficiale] [verificato 2.1.296] |
| `$.model.complete` `maxTokens` | 1024 di default, fino a 64000 (o limite del modello) | Usa il piano o la chiave dell'utente | [doc ufficiale] |
| `$.fs.read` / `$.fs.write` | 4 MiB per file | `write` non è atomica | [doc ufficiale] |
| `$.store` | 4 MiB di JSON in totale | Condiviso da tutte le sessioni, `get`+`set` non atomico | [doc ufficiale] |
| `$.http.fetch` | Corpo fino a 4 MiB | `HEAD` con `Content-Length` oltre il limite corretto in 2.1.296 | [doc ufficiale] |
| `$.session.messages()` | Le 4096 voci più recenti | | [doc ufficiale] |
| Ridisegno (`$.ui.invalidate('ui.render')`) | 10 al secondo; 30 per pane e banda visibili | Le chiamate più rapide si fondono | [doc ufficiale] |
| Toast | 4 s | Salvo `{ timeoutMs }` | [doc ufficiale] |
| Pane aperto senza richiesta dell'utente | Posizionato da 144 colonne (110 dopo la prima apertura manuale) | `isPlaced` in `$.ui.open` | [doc ufficiale] |
| Nomi di comandi, tool, tipi di sub-agent, pane | Lettere, cifre, `_`, `-`; fino a 64 caratteri | Nomi agent limitati a 256 caratteri (2.1.292) | [doc ufficiale] |
| Un test di `claude plugin test` | 5 s | `timeoutMs` per cambiarlo | [verificato 2.1.296] |
| Testo disegnato da un albero UI | 100000 caratteri in totale | La documentazione web dice 10000 per `Text`/`Code`/`Markdown`: vince la build | [verificato 2.1.296] |
| `Svg` | 131072 caratteri | Solo Desktop | [verificato 2.1.296] |
| `Raster` | Fino a 512 x 256 | Solo terminale | [verificato 2.1.296] |
| `Image` | 2 MiB | Solo terminale | [verificato 2.1.296] |
| Profondità di un albero UI | 32 | `deeper than 32` | [verificato 2.1.296] |
| `Client` | 20000 nodi | | [verificato 2.1.296] |
| Testo lungo negli hook | Troncato e registrato nel log, non rifiutato (dal 2.1.290) | | [doc ufficiale] |
| `cleanupPeriodDays` | Default 30, minimo 1 | Elimina anche `~/.claude/dev-mods/<id>/` e lo store inattivo | [doc ufficiale] |

---

## 10. Modello mentale per mod complessi

### 10.1 Nucleo puro e adattatore sottile

Regola verificata: `$` non può attraversare un import. Riceve `$` solo (a) un hook passato a `on()` come letterale o come nome di funzione, anche importata da un altro file, e (b) una funzione dichiarata al primo livello dello stesso file in cui `$` è in uso. [verificato 2.1.296]

Conseguenze progettuali [dedotto, a partire dalle regole verificate]:

- Tenere in file separati, senza `$`, la logica pura (parsing, decisioni, formattazione, macchine a stati) che riceve e restituisce dati semplici. È testabile con test ordinari perché i file di test importano i file fratelli.
- Tenere in file "adattatore" gli hook `($, e, next)`: leggono `e` e `$`, chiamano il nucleo e agiscono sul risultato. Ogni file adattatore esporta funzioni con nome (non fabbriche).
- Il nucleo restituisce descrizioni di effetti (per esempio `{ kind: 'deny', reason }`) che l'adattatore esegue: questo evita di passare `$` al nucleo.
- Le opzioni (`options` di `register`) si passano al nucleo con un normale setter di modulo, perché `options` non è `$`.

Struttura consigliata: [dedotto]

```text
mio-mod/
|-- .claude-plugin/plugin.json
|-- hooks/
|   |-- hooks.json            ("modules": ["./register.ts"])
|   `-- register.ts           (solo registrazioni on(...), nomi di hook importati)
|-- src/
|   |-- core/                 (puro: nessun $, nessun import di claude-code a runtime)
|   |-- adapters/             (hook ($, e, next) con nome: guard.ts, render.tsx, commands.ts)
|   `-- config.ts             (setConfig/getConfig per le opzioni)
|-- types/index.d.ts          (PluginState, se usi $.state)
`-- tests/                    (*.test.ts: puri e con il kit di claude-code/testing)
```

### 10.2 Fan-out con import relativi: che cosa passa e che cosa no

Prove eseguite su 2.1.296 (`claude plugin validate` e `claude plugin test`): [verificato 2.1.296]

| Costruzione | Esito |
| :- | :- |
| `import { normalize } from '../src/core.ts'` (funzione pura) | Accettato |
| `on('tool.call', { tool: 'Bash' }, guard)` con `guard` importato da `../src/handlers.ts` che usa `$.fs.exists` | Accettato; `calls: $.fs.exists` |
| Funzione importata che passa `$` a un'altra funzione di primo livello dello stesso file | Accettato; `calls: $.fs.exists (via exists)` |
| `await readIt($, 'x.txt')` con `readIt` importata | Rifiutato (`$ is passed to "readIt", imported from ...`) |
| `on('tool.call', makeGuard(cfg))` (fabbrica che restituisce l'hook) | Rifiutato (`the hook is not a function literal or the name of one`) |
| `"modules": ["./a.ts", "./b.ts"]` | Rifiutato (una sola voce) |
| Opzioni passate a un hook importato tramite `setConfig(options)` e `getConfig()` in un modulo di configurazione | Accettato |

Per un hook parametrizzato (limiti, liste, soglie) si legge la configurazione da un modulo di stato con setter: `register` gira di nuovo a ogni reload, quindi la configurazione si riallinea da sola.

### 10.3 Niente npm: come portare dipendenze

- Copiare il codice necessario nel plugin oppure impacchettare il sorgente in un solo file (`bun build src/main.ts --outfile mod/hooks/register.js --format esm --target browser`). Nel bundle `register` deve restare una dichiarazione `function` di primo livello esportata. [verificato 2.1.296]
- Non esiste un percorso documentato per risolvere import bare da `node_modules`. [dedotto]
- Il bundle degrada l'analisi statica solo se nasconde chiamate `$`: tenere gli adattatori leggibili e controllare `validate` sul risultato finale.

### 10.4 Postura per ogni hook

Un guard e un osservatore non devono avere la stessa politica di fallimento: [dedotto, a partire dalla semantica verificata]

| Tipo di hook | Politica | Realizzazione |
| :- | :- | :- |
| Guard di sicurezza (`tool.call`, `tool.check`, `prompt.submit`, `plugin.register`, `config.set`) | Fail-closed | `.catch(($, e, next) => (next.called ? next(e) : { deny: '...' }))` |
| Guard che consulta stato esterno lento | Fail-closed anche sul timeout | Snapshot dello stato tenuto in `$.state` o in una variabile di modulo; il gestore decide dallo snapshot |
| Hook cosmetici (colore, suffisso dello spinner) | Fail-open | Nessun `.catch`; restituire sempre la forma esatta |
| Osservatori (log, telemetria) | Puri e fail-open | Nessun effetto collaterale di cui serva l'esito |
| Verifica con doppio effetto (`check` rigido, `watch` morbido) | `check` chiuso, `watch` aperto | Due registrazioni con matcher diversi |

`validate` stampa `gating hook with .catch:` o `gating hook without .catch:` per ogni hook su un sito che può rifiutare qualcosa: è un fatto, non un avviso. Un hook solo di audit su una chiamata `$` (per esempio `fs.write`) compare comunque come "gating hook without .catch", ed è voluto che resti fail-open. [verificato 2.1.296]

### 10.5 Dove tenere lo stato

| Dove | Dura fino a | Usarlo per | Affidabilità |
| :- | :- | :- | :- |
| Variabile di modulo | Reload del modulo (a ogni salvataggio in sviluppo) | Valori che si possono perdere (cache, configurazione ricaricata da `register`) | [doc ufficiale] |
| `$.state` | Fine sessione, oppure `/clear`, `/resume`, `/branch`; sopravvive al reload | Valori da cui dipende un disegno (i lettori si ridisegnano da soli) | [doc ufficiale] |
| `$.store` | Cancellazione o inattività oltre `cleanupPeriodDays`; JSON per plugin sotto `~/.claude/plugins/store/` | Impostazioni, storico | [doc ufficiale] |

`$.store` è condiviso da tutte le sessioni della macchina e `get`+`set` non è atomico (una chiave per elemento, rileggere prima di scrivere). Dopo `/clear`, `/resume`, `/branch` si copia dallo store allo state in un hook `classic.SessionStart` con `{ source: ['clear', 'resume', 'fork'] }`, perché `session.start` non scatta di nuovo. Dettaglio in `06_stato_store_contratti_noun.md`.

### 10.6 Ciclo di sviluppo

1. Scrivere o generare con Claude (skill `plugin-authoring`, cartella `~/.claude/dev-mods/<session id>/<nome>/`).
2. Caricare con `claude --plugin-dir <cartella>` o `CLAUDE_CODE_PLUGIN_DIRS`; ricarica a caldo al salvataggio; `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` per sessioni non interattive lunghe; `/reload-plugins` per ricaricare a mano.
3. `claude plugin validate --strict <cartella>`, poi `claude plugin test <cartella>`, poi `tsc -p <cartella>`.
4. Una copia installata da un marketplace è in cache per versione: le modifiche non la raggiungono finché non si cambia versione. Sviluppare sempre contro `--plugin-dir`.

Dettaglio in `07_test_validazione_debug.md` e `09_packaging_distribuzione_windows.md`.

---

## 11. Errori tipici con messaggio esatto

| Messaggio | Causa | Rimedio |
| :- | :- | :- |
| `on("session.start") is registered twice without a matcher` | Stesso evento due volte senza matcher | Riunire in un solo hook o distinguere con matcher |
| ``modules: hooks.json `modules` names one hooks module per plugin; a second entry is refused`` | Più di una voce in `modules` | Una sola voce; distribuire su più file con `import` |
| `"tool.calls" is not an event` | Evento scritto male | Correggere il nome; vedere `03_eventi_e_catena_middleware.md` |
| `$.ui is used as a value (a noun of $ bound, passed or read)` | `const ui = $.ui` o destrutturazione | Scrivere `$.ui.metodo(...)` per esteso |
| `the event name passed to on() is not a string literal` | Nome evento in una variabile | Usare un letterale |
| `the hook is not a function literal or the name of one` | Hook prodotto da una fabbrica | Passare un letterale o il nome di una funzione; configurazione via setter di modulo |
| `$ is passed to "<f>", imported from "<file>": $ is followed only into a function declared in this same file, never across an import` | `$` passato a una funzione importata | Far restituire dati dal nucleo e agire nell'adattatore |
| `cannot import "lodash" (from hooks/register.ts): ...` | Import bare | Copiare o impacchettare il codice |
| `a dynamic import(); a hooks module imports its own files with an import declaration ...` | `import()` | `import` statico in testa |
| `hooks module did not load: ReferenceError: require is not defined` | `require` nel modulo (validate non lo vede) | Solo ES module |
| `register is exported as "register" [or "i"], which is not a function declared at the top of this file` | Bundle con `register` esportato come costante rinominata | `export function register(on) { ... }` al primo livello |
| `hooks module did not load: options do not fit plugin.json userConfig:` | Opzione fuori dai limiti di `userConfig` | Correggere il valore nella voce `pluginConfigs` nominata in fondo alla riga |
| `<mod>: <evento> hook skipped: threw Error: boom` | Hook che lancia, scade o restituisce la forma sbagliata | Correggere; per un guard aggiungere `.catch` |
| `reload failed, the previous version stays loaded:` | Un salvataggio ha rotto il modulo | Correggere; resta attiva l'ultima versione funzionante |
| `"/focus" refused: it is the built-in /focus` | `$.command.register` su un nome occupato; il throw salta il resto di `session.start` | Registrare i comandi per ultimi o avvolgerli in `try`/`catch` |
| `a hook changed this call's input after the model wrote it` | In auto mode un hook ha riscritto un input dopo la revisione del classificatore | Non riscrivere dopo la revisione; spegnere quel mod o uscire da auto mode |
| `json: Invalid JSON syntax: JSON Parse error: Unrecognized token ''. At runtime this breaks the entire plugin load.` | BOM UTF-8 in `hooks.json` | Salvare senza BOM |
| `claude plugin test: <dir>: no hooks module to load; ... (path-traversal)` | Percorso con barra rovesciata in `modules` | `"./register.ts"` con barre dritte |
| `Plugin name "claude-probe" is reserved: ...` | Nome che inizia per un prefisso riservato | Scegliere un altro nome |
| `no implementation for <nome>` (test) | Manca lo stub per una chiamata `$` del modulo | Registrare lo stub prima della prima chiamata su `$` |

---

## 12. Lacune e punti da verificare

- Posizione di `sec-default` tra i cinque tier: la documentazione web la pone per prima (davanti ai mod utente), il d.ts elenca `builtin` al quarto posto; non risolto dalle fonti (ipotesi: sta in `prependPlugins`, non provata; sondare con `next.origin.tier`/`next.trace`). [dedotto]
- Superfici `vscode` e `mobile`: dichiarate nel d.ts ma senza disegno nella pratica documentata (issue #99401, nessuna risposta visibile). Non esiste una dichiarazione di Anthropic su una roadmap. [doc ufficiale]
- Destinazione dell'output di `console` nel worker: non verificata.
- Se `session.start` scatti di nuovo dopo `/resume` o `/branch` nello stesso processo: la pagina web dice di no, il d.ts dice solo "never `/clear`".
- Comportamento di più voci in `modules`: rifiutato da `validate`; non provato a runtime in caricamento da cache. Il limite di 512 file collegati da un modulo riportato nella issue #91870 (versioni 2.1.270-2.1.282) non è confermato sulla build attuale.
- Origine del conteggio degli eventi (46/33/62): calcolato per script sul d.ts nella nota 02, non letto in una frase ufficiale.
- Windows: nessuna esecuzione nativa su Windows nell'ambiente di ricerca; caricamento da `--plugin-dir` con lettera di unità, shim `.cmd` e BOM in `register.ts` non provati.
- Latenza degli hook che chiamano `$.http.fetch` o `$.model.complete`, memoria e CPU del worker: non misurate; il worker potrebbe avere un watchdog più fine del solo "smette di rispondere", non documentato.
- La matrice di confronto del paragrafo 5.2 è una sintesi: la riga "Slash command" per Remote Control deriva da una segnalazione pre-lancio (2.1.270).

## 13. Riferimenti incrociati

- [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md): manifest, `hooks.json`, `userConfig`, `dependencies`, `types`.
- [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md): tutti gli eventi, tier, `next`, streaming, reload.
- [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md): i 21 nomi di `$` e i loro metodi.
- [05_ui_rendering.md](05_ui_rendering.md): siti, elementi, pane, banda, JSX, superfici.
- [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md): `$.state`, `$.store`, `PluginState`, nomi aggiunti a `$`.
- [07_test_validazione_debug.md](07_test_validazione_debug.md): `claude plugin validate`, `claude plugin test`, debug, `tsc -p`.
- [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md): modello di sicurezza, `sec-default`, controlli amministrativi, checklist.
- [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md): marketplace, versioni, installazione, Windows.
- [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md): cronologia 2.1.287-2.1.296, divergenze web/build, issue aperte.
- [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md): pattern per mod complessi e trappole.
- [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md): repository e mod da studiare.
- [13_idee_per_mod_complesse.md](13_idee_per_mod_complesse.md): idee di mod.
- [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md): fonti.
- [15_glossario.md](15_glossario.md): glossario italiano/inglese.
- [16_cheatsheet.md](16_cheatsheet.md): scheda operativa (scheletro, 25 regole, comandi, errori).
- Esempi eseguibili: `../esempi/`.
