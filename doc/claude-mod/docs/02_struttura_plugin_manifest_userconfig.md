# 02 - Struttura del plugin-mod: manifest, hooks.json, modulo, userConfig e dependencies

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: `appendice_note_ricerca_EN/01_official_docs.md` (layout, `userConfig`, `dependencies`, tipi generati, caricamento, limiti, catalogo errori), `02_events_and_hooks.md`, `03_dollar_api_namespaces.md`, `04_ui_rendering.md`, `05_announcements_changelog_ecosystem.md`, `06_community_examples.md`, `07_practices_testing_security_windows.md`; skill `plugin-authoring` inclusa nella build 2.1.296 (`reference.md`, `types/claude-code.d.ts`); prove eseguite il 2026-10-10 sulla build 2.1.296 (Linux) con `claude plugin validate`, `claude plugin test`, `claude -p`, `claude plugin install/update/list` e `tsc -p`, in cartelle di prova e in directory di configurazione isolate (`CLAUDE_CONFIG_DIR`), senza toccare `~/.claude` reale.

**Leggimi prima**

- A cosa serve: descrive i file di un plugin-mod (`plugin.json`, `hooks.json`, modulo `register`), `userConfig`, `dependencies` e gli errori di caricamento.
- Quando leggerlo: prima di creare o modificare la cartella di una mod, e quando `validate` o il caricamento rifiutano il manifest.
- Prerequisiti: 01. Attenzione: `modules` ha un solo percorso, relativo a `hooks.json`.

Legenda dell'affidabilità, usata in fondo a righe e paragrafi:

| Etichetta | Significato |
| :- | :- |
| [verificato 2.1.296] | Eseguito sulla build 2.1.296, oppure dichiarato nel `claude-code.d.ts` / `reference.md` distribuiti con la build 2.1.296 |
| [doc ufficiale] | Documentazione web code.claude.com (stampata "as of v2.1.287"), CHANGELOG, articolo di lancio |
| [dedotto] | Inferenza non provata: da trattare come ipotesi |

Regola di precedenza: quando la documentazione web e la build 2.1.296 divergono, vince la build, e il documento lo dice. Le divergenze incontrate in questo file sono raccolte nel paragrafo 16.3; l'elenco completo è in [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md).

## Indice

1. [In breve](#1-in-breve)
2. [Layout esatto di un plugin-mod](#2-layout-esatto-di-un-plugin-mod)
3. [Il manifest `.claude-plugin/plugin.json`](#3-il-manifest-claude-pluginpluginjson)
4. [`hooks/hooks.json` e il campo `modules`](#4-hooksjson-e-il-campo-modules)
5. [Il modulo: estensioni, `register`, `on`, import e ambiente](#5-il-modulo-estensioni-register-on-import-e-ambiente)
6. [Vincoli del loader e dell'analisi statica](#6-vincoli-del-loader-e-dellanalisi-statica)
7. [Fan-out in più file](#7-fan-out-in-più-file)
8. [Tipi generati e tsconfig](#8-tipi-generati-e-tsconfig)
9. [`userConfig`](#9-userconfig)
10. [`dependencies`](#10-dependencies)
11. [Nomi, identificatori, caricamento e conflitti](#11-nomi-identificatori-caricamento-e-conflitti)
12. [Plugin in `~/.claude/skills` (skills-dir)](#12-plugin-in-claudeskills-skills-dir)
13. [Esempio completo verificato: `tool-budget`](#13-esempio-completo-verificato-tool-budget)
14. [Esempio minimo verificato: `hello-mod`](#14-esempio-minimo-verificato-hello-mod)
15. [Checklist di struttura](#15-checklist-di-struttura)
16. [Errori tipici con messaggio esatto](#16-errori-tipici-con-messaggio-esatto)
17. [Lacune e punti da verificare](#17-lacune-e-punti-da-verificare)
18. [Riferimenti incrociati](#18-riferimenti-incrociati)

---

## 1. In breve

- Una mod è un plugin il cui `hooks/hooks.json` contiene `modules`: un array con esattamente un percorso, relativo a quel file, verso un modulo TypeScript o JavaScript che esporta `register(on, options)`. La presenza di `modules` è ciò che rende il plugin una mod. [verificato 2.1.296]
- Il manifest `.claude-plugin/plugin.json` non ha campi obbligatori specifici delle mod. Il solo obbligatorio è `name`. Il campo opzionale `types` punta al file `.d.ts` del contratto (`PluginState`, nomi aggiunti a `$`) ed è obbligatorio di fatto se il modulo usa `$.state`. [verificato 2.1.296]
- Il modulo e ogni file che importa hanno estensione di codice (`.ts .tsx .jsx .js .mjs .cjs .mts .cts`) e sono sempre ES module. Si importano solo file relativi dentro il plugin e il pacchetto virtuale `claude-code`. Nessun npm, nessun `require`, nessun `import()`, nessun `.json`. [verificato 2.1.296]
- `$` non attraversa mai un `import`: lo si passa solo a funzioni dichiarate al primo livello dello stesso file. Per questo l'architettura sana è "nucleo puro in `hooks/lib/` + adattatore sottile in `hooks/register.ts`". [verificato 2.1.296]
- Un campo opzionale di `userConfig` senza default arriva al modulo come stringa vuota `""`, anche se è di tipo `number` o `boolean`. Convertire con funzioni difensive, mai con `Number(options.x)` alla cieca. [verificato 2.1.296]
- I campi `string` con `options` sono un selettore; un valore memorizzato fuori dalle opzioni conta come non impostato. Un valore non valido o un campo `required` mancante impedisce il caricamento del modulo. [verificato 2.1.296]
- `dependencies` è sempre un array. Una mod gira prima delle mod da cui dipende; il motore posa i contratti delle dipendenze in `.claude-plugin/types/<plugin>/index.d.ts`. [doc ufficiale] [verificato 2.1.296]
- Ordine di lavoro: scrivere il manifest e `hooks.json`, eseguire `claude plugin validate`, poi `claude plugin test`, poi `tsc -p .`. Ognuno dei tre prende errori che gli altri non vedono (vedere [07_test_validazione_debug.md](07_test_validazione_debug.md)).

---

## 2. Layout esatto di un plugin-mod

### 2.1 Albero consigliato

```text
tool-budget/
├── .claude-plugin/
│   ├── plugin.json            # manifest: a mano. Solo questo file va scritto qui dentro
│   └── types/                 # generata dal motore (vedere paragrafo 8); ignorata da git
├── hooks/
│   ├── hooks.json             # "modules": ["./register.ts"]
│   ├── register.ts            # adattatore: export const register: Register = ...
│   └── lib/
│       └── core.ts            # nucleo puro, senza `$` (facoltativo ma consigliato)
├── types/
│   └── index.d.ts             # contratto (PluginState, nomi aggiunti a $); nominato da "types"
├── tests/
│   ├── core.test.ts           # test unitari del nucleo
│   └── register.test.ts       # test dell'adattatore con il kit claude-code/testing
├── tsconfig.json              # { "extends": "./.claude-plugin/types/tsconfig.json" }
└── README.md                  # riga di installazione (vedere 09_packaging_distribuzione_windows.md)
```

[verificato 2.1.296] (la struttura è quella dell'esempio completo del paragrafo 13, che passa `validate`, `test` e `tsc`).

### 2.2 Tabella dei file

| File | Obbligatorio | Contenuto | Chi lo scrive |
| :- | :- | :- | :- |
| `.claude-plugin/plugin.json` | Sì | Manifest del plugin. "Mods add no required fields." | A mano |
| `hooks/hooks.json` | Sì | `modules` con un solo percorso; facoltativi `description` e `hooks` (hook classici) | A mano |
| Modulo (per esempio `hooks/register.ts`) | Sì | Entry point che esporta `register` | A mano |
| File importati dal modulo | No | Nucleo puro, tabelle, costanti: tutti con estensione di codice, tutti dentro la cartella del plugin | A mano |
| `types/index.d.ts` (nome libero, indicato da `types`) | Se il modulo usa `$.state` o aggiunge un nome a `$` | `interface PluginState` e/o `interface EngineInterface` | A mano |
| `*.test.ts`, `*.test.tsx` ovunque nel plugin | No | Test eseguiti da `claude plugin test` | A mano |
| `.claude-plugin/types/**` | No | Dichiarazioni della versione in uso e `tsconfig.json` | Il motore |
| `tsconfig.json` alla radice | No | Il motore ne crea uno che estende `./.claude-plugin/types/tsconfig.json` se manca | Il motore (o a mano) |

[doc ufficiale] [verificato 2.1.296]

### 2.3 Regole di collocazione

1. In `.claude-plugin/` va solo `plugin.json` (più la cartella `types/` scritta dal motore). Le altre cartelle di componenti (`hooks/`, `skills/`, `agents/`, `commands/`, `bin/`) stanno alla radice del plugin. [doc ufficiale]
2. Una mod è un plugin normale: può portare anche skill, agenti, comandi e server MCP accanto al modulo. [doc ufficiale]
3. Il modulo non può leggere file arbitrari del plugin con `import`: un `.json` è rifiutato (`cannot import "./lib/data.json" (from hooks/lib/j.ts): no such file under <cartella del plugin>`, il messaggio è fuorviante perché il file esiste). Dati statici e testi di prompt vanno in costanti esportate da file `.ts`. [verificato 2.1.296]
4. Un file importato può stare fuori da `hooks/` purché dentro la radice del plugin (`../shared/s.js` da `hooks/register.ts` passa). Un file fuori dalla radice è rifiutato con `cannot import "../../outside.ts" (from hooks/register.ts): it is outside the plugin's folder (<cartella>)`. [verificato 2.1.296]
5. I test possono importare i file del plugin (`../hooks/lib/core.js`) e i helper accanto a loro; ogni file di test deve contenere almeno un `test()`. [verificato 2.1.296]
6. Hook di comando classici (script esterni) e hook a funzione convivono nello stesso `hooks.json`: vedere il paragrafo 4.4.

---

## 3. Il manifest `.claude-plugin/plugin.json`

### 3.1 Esempio con tutti i campi usati da una mod

```json
{
  "name": "tool-budget",
  "version": "0.1.0",
  "description": "Limits how many Bash calls a session may make",
  "author": { "name": "Example Author" },
  "types": "./types/index.d.ts",
  "userConfig": {
    "mode": {
      "type": "string", "title": "Mode",
      "description": "block refuses the call, warn only counts it",
      "options": ["block", "warn"], "default": "block"
    },
    "maxBash": {
      "type": "number", "title": "Max Bash calls",
      "description": "Bash calls allowed per session",
      "default": 20, "min": 1, "max": 1000
    }
  },
  "dependencies": []
}
```

[verificato 2.1.296] (senza `dependencies`; il campo è mostrato per completezza, vedere paragrafo 10).

### 3.2 Campi

| Campo | Stato | Tipo | Note |
| :- | :- | :- | :- |
| `name` | Obbligatorio | stringa | Regole al paragrafo 3.3. Assente: `name: Invalid input: expected string, received undefined` |
| `version` | Consigliato | stringa | Assente: warning `version: No version specified. Consider adding a version following semver (e.g., "1.0.0")`. `validate` non controlla che sia semver (`"one"` passa). Decide quando un'installazione si aggiorna: vedere [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md) |
| `description` | Consigliato | stringa | Assente: warning `description: No description provided. Adding a description helps users understand what your plugin does` |
| `author` | Consigliato | oggetto `{ name, email?, url? }` | Assente: warning `author: No author information provided. Consider adding author details for plugin attribution` |
| `types` | Condizionale | stringa, percorso relativo con `./` | Contratto `.d.ts`; vedere 3.4 |
| `userConfig` | No | oggetto | Paragrafo 9 |
| `dependencies` | No | array | Paragrafo 10 |
| `displayName`, `homepage`, `repository`, `license`, `keywords`, `metadata`, `defaultEnabled` | No | vari | Campi generali dei plugin. `homepage` deve essere un URL: altrimenti errore `homepage: Invalid URL`. [verificato 2.1.296] per `homepage`; il resto [doc ufficiale] |
| `skills`, `commands`, `agents`, `hooks`, `mcpServers`, `lspServers`, `outputStyles`, `workflows` | No | vari | Componenti generali dei plugin. [doc ufficiale] |
| Qualunque altro campo | No | - | Warning `<campo>: Unknown field '<campo>'. Claude Code ignores it at load time.` [verificato 2.1.296] |

Le tre avvertenze di manifest "povero" (`version`, `description`, `author` mancanti) sono warning: `validate` esce con 0 e dice `Validation passed with warnings`; con `--strict` esce con 1 e dice `Validation failed (--strict treats warnings as errors)`. [verificato 2.1.296]

### 3.3 Regole sul `name`

| Caso | Esito | Messaggio (inizio) |
| :- | :- | :- |
| `my-mod`, `9lives`, `x`, `inline` | Passa | - |
| `My-Mod`, `my_mod`, `my.mod` | Warning | `Plugin name "My-Mod" is not kebab-case. Claude Code accepts it, but the Claude.ai marketplace sync requires kebab-case (lowercase letters, digits, and hyphens only, e.g., "my-plugin").` |
| `-lead` | Warning | `... Claude Code cannot install it from a marketplace that lists it under this name, ...` |
| `a@b`, `a:b`, `a/b` | Warning, ma pericoloso | `... Claude Code refuses a plugin with this name when it is loaded by path (such as --plugin-dir), and cannot install it from a marketplace that lists it under this name. ...` |
| `my mod` (spazi) | Errore | `Plugin name cannot contain spaces. Use kebab-case (e.g., "my-plugin")` |
| `claude-foo`, `anthropic-x`, `cc-plugin-z`, `claude-mods`, `official-claude` | Errore | `Plugin name "claude-foo" is reserved: it passes as one of Anthropic's own. A third party's plugin name cannot start with "claude-", "anthropic-", "anthropics-", or "cc-plugin-", be "claude", "anthropic", "anthropics", "claude-code", or "claude-mods", or put "official" beside "claude" or "anthropic". Name it for what it does. ...` |

Regola per l'agente: scegliere un `name` kebab-case (solo minuscole, cifre, trattini), permanente, che non inizi per un prefisso riservato. Rinominare un plugin dopo la pubblicazione lascia orfane le installazioni esistenti (serve la mappa `renames` nel marketplace). [verificato 2.1.296] [doc ufficiale]

### 3.4 Il campo `types`

- Punta al file `.d.ts` che contiene `declare module 'claude-code' { interface PluginState { ... } }` e/o i nomi aggiunti a `$`. Con `types` presente `validate` stampa due righe nella sezione del manifest: `types ./types/index.d.ts declares on $: nothing (no EngineInterface member)` e `types ./types/index.d.ts declares state: tool-budget.used`. [verificato 2.1.296]
- Percorso inesistente: errore `types: Path not found: ./types/index.d.ts. The runtime loader will report this as a load failure.` [verificato 2.1.296]
- Il modulo che usa `$.state` senza `types` o con una chiave non dichiarata fallisce in `validate` con `nt1.n is not declared: the manifest's types contract must name it in interface PluginState { nt1: { n: ... } }`. Attenzione: `claude plugin test` non vede questo errore (passa comunque). [verificato 2.1.296]
- Divergenza: la tabella dei campi della pagina web manifest-reference non elenca `types`, ma la pagina interface, l'intestazione del `.d.ts`, il mod integrato `telemetry` e la build lo usano e lo verificano. [doc ufficiale] [verificato 2.1.296]

### 3.5 Dove NON mettere `modules`

- `modules` si dichiara in `hooks/hooks.json`. Il manifest non ha un campo `modules`.
- Il campo di manifest `hooks` come stringa verso un altro file JSON che contiene `modules` funziona a runtime: `"hooks": "./hooks/alt.json"` con `{"modules":["./register.ts"]}` ha caricato il modulo sia in `claude -p` sia in `claude plugin test`. [verificato 2.1.296] È una via inutilmente fragile: usare `hooks/hooks.json`.
- Il campo `hooks` come oggetto inline con `modules` dentro non funziona: warning `hooks: hooks.modules: unknown hook event; entry ignored at runtime`, e `claude plugin test` dice `no hooks module to load; there is no hooks/hooks.json naming one in "modules"`. [verificato 2.1.296]

---

## 4. `hooks/hooks.json` e il campo `modules`

### 4.1 Forma

```json
{
  "description": "tool-budget hooks module",
  "modules": ["./register.ts"]
}
```

- `description` è facoltativo. Il file minimo valido è `{ "modules": ["./register.ts"] }`. [verificato 2.1.296]
- `modules` è un array con **un solo** percorso, relativo a `hooks.json` (non alla radice del plugin). [verificato 2.1.296]
- Un `hooks.json` che non ha né `hooks` né `modules` è un errore: `root: hooks.json must have `hooks` (the hook matchers) or `modules` (hooks modules), or both`. Succede anche con `"modules": []`. [verificato 2.1.296]

### 4.2 Varianti di `modules`: che cosa accetta la build

| Valore | `validate` | Caricamento (`plugin test` / sessione) |
| :- | :- | :- |
| `["./register.ts"]` | Passa | Carica |
| `["register.ts"]` (senza `./`) | Passa | Carica |
| `["../outside.ts"]` (risale ma resta nel plugin) | Passa | Carica (il file deve esistere) |
| `["./a.ts", "./b.ts"]` | Errore ``modules: hooks.json `modules` names one hooks module per plugin; a second entry is refused`` | `no hooks module to load; hooks/hooks.json names none in "modules" (hook-load-failed)` |
| `"./a.ts"` (stringa, non array) | Errore `modules: Invalid input: expected array, received string` (più il precedente) | `(hook-load-failed)` |
| `[]` | Errore `root: hooks.json must have ...` | `(hook-load-failed)` |
| `["./missing.ts"]` | Errore `modules../missing.ts: <plugin>: <percorso>/hooks/missing.ts: no such file` | `(path-not-found)` |
| `["/tmp/x/a.ts"]` (assoluto) | Errore `modules./tmp/x/a.ts: The module path leaves the plugin directory` | `(path-not-found)` |
| `["./a.txt"]` | Errore `modules../a.txt: <plugin>: <percorso>/hooks/a.txt is not named like code and was not loaded: a hooks module and the files it imports end in .ts, .tsx, .jsx, .js, .mjs, .cjs, .mts or .cts` | - |
| `[".\\register.ts"]` (barra rovesciata) | **Passa** (stampa `.\register.ts hooks: ...`) | **Fallisce**: `no hooks module to load; hooks/hooks.json names none in "modules" (path-traversal)` |
| File con BOM UTF-8 | Errore `json: Invalid JSON syntax: JSON Parse error: Unrecognized token ''. At runtime this breaks the entire plugin load.` | `(hook-load-failed)` |

[verificato 2.1.296]. Il prefisso strano `modules../register.ts:` nei messaggi di errore è letterale: è `modules` seguito da `.` e dal percorso `./register.ts`.

Regola: scrivere sempre `"modules": ["./register.ts"]`, con barre dritte, file senza BOM, un solo elemento. Il caso della barra rovesciata è il più insidioso perché `validate` lo accetta e il caricamento no; è trattato in [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md).

### 4.3 Il campo `modules` rende il plugin una mod

Se `validate` passa ma non stampa nessuna riga `hooks:`, il file `hooks/hooks.json` non ha la chiave `modules` o la chiave è scritta male. [doc ufficiale] [verificato 2.1.296]

### 4.4 Convivenza con gli hook classici

Lo stesso `hooks.json` può portare `modules` e, sotto `hooks`, gli hook delle impostazioni (comando, HTTP, prompt, agente) nella forma consueta. I due meccanismi convivono; gli hook classici sono raggiungibili dal modulo come eventi `classic.<Evento>`. [verificato 2.1.296]

```json
{
  "description": "module plus classic hooks",
  "modules": ["./register.ts"],
  "hooks": {
    "SessionStart": [
      { "hooks": [ { "type": "command", "command": "echo started" } ] }
    ],
    "PreToolUse": [
      { "matcher": "Bash", "hooks": [ { "type": "command", "command": "node",
          "args": ["${CLAUDE_PLUGIN_ROOT}/scripts/check.js"] } ] }
    ]
  }
}
```

Quando il `PreToolUse` classico di un plugin si ordina rispetto a `tool.call` del modulo: gli hook `PreToolUse` dei file di impostazioni e dei plugin girano dopo l'ultimo `tool.call` che chiama `next`; quelli delle impostazioni gestite girano prima. Dettagli in [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md). [doc ufficiale]

---

## 5. Il modulo: estensioni, `register`, `on`, import e ambiente

### 5.1 Estensioni e formato

- Estensioni ammesse per il modulo e per ogni file che importa: `.ts .tsx .jsx .js .mjs .cjs .mts .cts`. Qualunque altro nome non è caricato. [verificato 2.1.296]
- Tutti sono ES module qualunque sia il suffisso (anche `.cjs`). Non esiste `require`. [verificato 2.1.296]
- Nessun passo di build: il motore carica `.ts` e `.js` direttamente. I tipi non sono controllati al caricamento (lo fa solo `tsc -p`). [doc ufficiale] [dedotto] per l'assenza di type-check, coerente con il fatto che `validate` e `test` passano con errori di tipo.
- JSX compila contro i globali `h` e `Fragment`. Gli elementi (`Box`, `Text`, `Button`, ...) non sono globali: si ottengono da `$.ui.resolve(e)` (vedere [05_ui_rendering.md](05_ui_rendering.md)). [verificato 2.1.296]

### 5.2 La firma di `register`

```ts
// dichiarata in claude-code.d.ts
export type Register = (on: On, options: PluginOptions) => unknown
export type PluginOptions = Readonly<Record<string, string | number | boolean | readonly string[]>>
```

- `register` gira una volta al caricamento (e di nuovo a ogni ricaricamento). Il valore restituito è scartato; se è una promise viene attesa, quindi `on => on(...)` è un modulo valido. [verificato 2.1.296]
- `options` è fisso per quell'attivazione: una modifica delle opzioni ricarica il plugin e `register` rigira con il nuovo oggetto. Gli hook lo chiudono in closure. [verificato 2.1.296]
- Tipizzare con `import type { Register } from 'claude-code'`; in un `.js`: `/** @type {import('claude-code').Register} */`. [verificato 2.1.296]

Forme dell'export accettate da `validate`/loader:

| Forma | Esito |
| :- | :- |
| `export function register(on) { ... }` | Passa |
| `export async function register(on) { ... }` | Passa |
| `export const register = (on) => { ... }` | Passa |
| `export const register: Register = (on, options) => { ... }` | Passa |
| `export const register = async (on) => { ... }` e `= function (on) { ... }` | Passa |
| `function register(on) {...}` poi `export { register }` | Passa |
| `function reg(on) {...}` poi `export { reg as register }` | Passa |
| `export default function register(on) {...}` | Errore: `<plugin>: <percorso>: no export named register (export function register(on, options) {...}); ...` |
| `export var register = ...` oppure `export let register = ...` | Errore: `register is exported as something other than a const function; ...` |
| Costante esportata dopo un bundler che la rinomina (`export { i as register }` con `var i = ...`) | Errore: `register is exported as "register" [or "i"], which is not a function declared at the top of this file; ...` |

[verificato 2.1.296]. Conseguenza per il bundling: nel file bundled `register` deve essere una dichiarazione `function` di primo livello (vedere [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)).

### 5.3 `on`

```ts
on(pattern, hook)                // senza matcher
on(pattern, matcher, hook)       // con matcher: oggetto di campi dell'input dell'evento
```

- Ogni hook è `($, e, next)`: `$` interfaccia del motore, `e` input dell'evento (congelato in profondità), `next(e)` continua verso gli altri plugin e poi il comportamento di Claude Code. [verificato 2.1.296]
- `on` restituisce una `Registration` con un solo metodo `.catch(handler)`. Un secondo `.catch` sulla stessa registrazione lancia; lancia anche un `.catch` dopo che `register()` è tornato e uno su `engine.create`. [verificato 2.1.296]
- Il nome dell'evento deve essere un letterale stringa. Sono accettati anche i modelli `'classic.*'`, `'*'`, `'!tool.*'` (scritti come letterali). [verificato 2.1.296] per i letterali; [doc ufficiale] per i modelli.
- L'hook deve essere un function literal o il nome di una funzione dichiarata al primo livello del file. Una fabbrica (`on('x', make())`) è rifiutata. [verificato 2.1.296]
- Gli eventi che trasmettono in streaming (`turn.step`, `process.spawn`) vogliono un generatore asincrono: `async function* ($, e, next) { ... }`. Una funzione normale è rifiutata. [verificato 2.1.296]
- Lo stesso evento due volte senza matcher è un errore. Con matcher diversi è lecito. Lo stesso evento con lo stesso matcher due volte passa `validate` e carica (il testo del `.d.ts` dice "a repeat throws", la build non lo fa). [verificato 2.1.296]
- Gli hook dello stesso modulo girano nell'ordine delle chiamate a `on`. Il primo plugin è il più esterno. [doc ufficiale]
- Tempi: 10 secondi di tempo proprio per hook (il tempo dentro `next` o in una chiamata `$` non conta, eccetto `$.clock.sleep`), 1 secondo per il `.catch`. [verificato 2.1.296]

Semantica del fallimento, in una riga: un hook che lancia, scade o restituisce la forma sbagliata viene saltato e la catena prosegue; un guard va scritto `on(...).catch(($, e, next) => next.called ? next(e) : { deny: 'motivo' })`. Dettagli in [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md) e [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md).

### 5.4 Import ammessi

| Import | Ammesso | Note |
| :- | :- | :- |
| `./file.js`, `./lib/core`, `../shared/x.js` (dentro il plugin) | Sì | Estensione `.js` o nessuna estensione: tutte e due passano `validate`, `test`, `tsc` e il runtime. `./file.ts` passa il runtime ma `tsc` dà TS5097 |
| `'claude-code'` | Sì | A runtime l'import è vuoto per i tipi; esporta le funzioni di stato `atom`, `read`, `update`, `derive`, `memberOf` |
| `'claude-code/testing'` | Solo nei file `*.test.ts(x)` | Kit di test |
| Pacchetti npm (`lodash`) | No | `cannot import "lodash" (from hooks/register.ts): a hooks module imports its own files by relative path and "claude-code", nothing else` |
| File fuori dal plugin | No | `cannot import "../../outside.ts" (from hooks/register.ts): it is outside the plugin's folder (<cartella>)` |
| `import()` dinamico | No | `... a dynamic import(); a hooks module imports its own files with an import declaration, as in import { name } from "./file.js"; ...` |
| `require(...)` | Non rilevato da `validate` | Fallisce al caricamento: `<plugin>: hooks module did not load: ReferenceError: require is not defined` |
| File `.json`, `.md`, `.txt` | No | `cannot import "./lib/data.json" (from ...): no such file under <cartella>` |

[verificato 2.1.296]. Per il caso `./file.ts`: il messaggio di `tsc` è `TS5097` ("An import path can only end with a '.ts' extension when 'allowImportingTsExtensions' is enabled"); usare `.js` o nessuna estensione evita il problema senza cambiare il comportamento a runtime.

### 5.5 L'ambiente del modulo

- Non ci sono DOM né Node. Sono `undefined`: `process`, `Buffer`, `require`, `module`, `fetch`, `queueMicrotask`, `window`, `document`, `navigator`, `Bun`, `Deno`, `WebAssembly`, `__dirname`, `__filename`. [verificato 2.1.296]
- Esistono: `console`, `setTimeout`, `setInterval`, `TextEncoder`/`TextDecoder`, `URL`, `URLSearchParams`, `AbortController`, `crypto` (con `subtle`, `randomUUID`, `getRandomValues`), `structuredClone`, `performance.now`, `Intl`, `globalThis`, `atob`/`btoa`, e i globali JSX `h` e `Fragment`. [verificato 2.1.296]
- Divergenza: la documentazione web e le note parlano di "nessun timer". Sulla 2.1.296 `setTimeout` e `setInterval` esistono e funzionano. Non usarli per lavoro durevole: un ricaricamento scarta i timer del vecchio ambiente. Usare `$.clock.after` e `$.clock.every`. [verificato 2.1.296]
- Non si può fare I/O dal modulo: file, rete e processi passano da `$` (`$.fs`, `$.http`, `$.process`). Vedere [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md).
- Dove tenere lo stato: una variabile di modulo vive fino al ricaricamento; `$.state` sopravvive al ricaricamento e muore con la sessione, `/clear`, `/resume`, `/branch`; `$.store` è JSON persistente (4 MiB, condiviso da tutte le sessioni). Vedere [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md).

---

## 6. Vincoli del loader e dell'analisi statica

`claude plugin validate` e il loader applicano la stessa analisi statica: una mod che `validate` rifiuta non si carica. Regole e messaggi esatti (il prefisso comune è `modules../register.ts: <plugin>: <file>, compiled line N `<codice>`: ...`; la coda comune `; $ is always spelled $.noun.event(...) at the call site, on is always on("<event>", hook), and next.to always next.to(e, "<tier>")` è omessa sotto):

| Regola | Violazione | Messaggio | Rimedio |
| :- | :- | :- | :- |
| `$` passato solo a funzioni dichiarate al primo livello dello stesso file | `helper($)` con `helper` importata | `$ is passed to "helper", imported from "./lib/helper.ts": $ is followed only into a function declared in this same file, never across an import` | Far restituire dati dal nucleo; chiamare `$` nell'adattatore |
| idem | `f($)` con `f` definita dentro un hook o non dichiarata | `$ is passed to "f", which is not a function declared at the top of this file (a function declaration, or a const bound to one); $ is followed nowhere else` | Spostare `f` al primo livello del file |
| Nessun legame di `$` | `const { store } = $`, `const ui = $.ui` | `$ itself is bound to a name (bound, passed, spread, returned or read)` / `$.ui is used as a value (a noun of $ bound, passed or read)` | Scrivere `$.noun.metodo(...)` per esteso ogni volta |
| Nessun accesso calcolato | `$[ns].log('x')` | `a computed or optional member access on $` | Nome del noun letterale |
| `$.env.get/set` con nome letterale | `$.env.get(name)` | `$.env.get takes a literal name as its first argument, so the variables a module reads and writes can be listed (got the variable name)` | `$.env.get('HOME')`; le righe `env reads:`/`env writes:` elencano i nomi |
| Nome evento letterale | `on(EV, ...)`, `for (const x of [...]) on(x, ...)` | `the event name passed to on() is not a string literal` | Un `on('evento', ...)` per evento |
| Hook = letterale o nome di funzione | `on('x', make())` | `the hook is not a function literal or the name of one` | Passare una funzione o configurare via setter di modulo |
| Nessun secondo `on` | `const make = (on) => ...` dentro il file | `"on" is declared again (shadowed)` | Non chiamare nessun parametro o variabile `on` |
| Nessun doppio `on(evento)` senza matcher | due `on('session.start', ...)` | `on("session.start") is registered twice without a matcher; the first is at <file>:2` | Un solo hook o matcher diversi |
| Hook di `turn.step`/`process.spawn` = generatore | `on('turn.step', async (...) => ...)` | `the hook on "turn.step" is not an async generator: turn.step streams, so it takes async function* ($, e, next) { ... }, which yields the chunks and returns the result` | `async function* ($, e, next)` |
| Evento esistente | `on('tool.calls', ...)` | `"tool.calls" is not an event` | Correggere; elenco in [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md) |
| Nessun `import()` | `import('./x.ts')` | `a dynamic import(); a hooks module imports its own files with an import declaration, ...` | `import` statico in testa |
| Import solo relativi o `claude-code` | `import _ from 'lodash'` | `cannot import "lodash" (from hooks/register.ts): ...` | Copiare il codice o impacchettare (paragrafo 7.4) |
| `register` come funzione/const function | `export default`, `var`, `let` | vedere 5.2 | Usare `export function register` o `export const register` |
| Atomi di stato letterali e `const` | `atom({ plugin: 'x', key: k }, 0)` | `the state library's atom takes a source the scan can read: a reference whose plugin and key are string literals, ...` | Letterali stringa |
| idem | `let n = atom(...)` o `var` riassegnata, poi `read($, n)` | `the state library's read takes a source the scan can read: ...` | `const n = atom({ plugin: 'x', key: 'n' } as const, 0)` |
| Chiave di stato dichiarata nel contratto | `$.state.get({ plugin: 'x', key: 'm' })` con `m` mancante | `x.m is not declared: the manifest's types contract must name it in interface PluginState { x: { m: ... } }` | Aggiungere la chiave a `types/index.d.ts` |

[verificato 2.1.296] (tutte le righe provate una per una).

Che cosa `validate` NON vede: `require(...)` (vedere 5.4), un `throw` al primo livello del modulo (`hooks: nothing`, poi `hooks module did not load: Error: boom at top level`), errori di tipo, handler che lanciano a runtime, BOM in `register.ts`, `modules` con barra rovesciata, semver non valido, `min > max` in `userConfig`, `version` non semver. Trattare `validate` come necessario ma non sufficiente. [verificato 2.1.296]

Una funzione dichiarata al primo livello può ricevere `$` e chiamarne i metodi: la riga `calls:` allora dice `$.store.get (via loadNotes)`. Le funzioni `read` e `update` di `claude-code` sono le sole importate che accettano `$`. [verificato 2.1.296]

---

## 7. Fan-out in più file

### 7.1 Perché

`modules` ha un solo percorso: una mod complessa si espande con `import` relativi dal file di ingresso. La build non ha mostrato un limite sul numero di file collegati. Una vecchia issue (#91870, versioni 2.1.270-2.1.282) riporta un limite di 512; non confermato sulla 2.1.296. [dedotto]

### 7.2 Che cosa passa e che cosa no

| Azione | Esito |
| :- | :- |
| `hooks/register.ts` importa `./lib/b.js`, che importa `./deep/a.js` | Passa |
| Import da `../shared/s.js` (fuori da `hooks/`, dentro il plugin) | Passa |
| File `.tsx` importato (`./lib/t.tsx`) | Passa |
| Funzione importata che riceve `$` | Errore (paragrafo 6): `$` non attraversa gli import |
| Funzione importata che restituisce una decisione, e l'adattatore chiama `$` | Passa: è il pattern consigliato |
| Hook definiti in un altro file e registrati da `register` | Non verificato; `on` e `$` non si possono passare a funzioni importate. Registrare tutti gli `on` nel file di ingresso |

[verificato 2.1.296]

### 7.3 Pattern: nucleo puro e adattatore

```ts
// hooks/lib/core.ts - nessun `$`, nessun I/O: testabile con stringhe e numeri
export type Verdict = { kind: 'allow' } | { kind: 'deny'; reason: string }

export function decide(used: number, limit: number, command: string): Verdict {
  if (/rm\s+-rf\s+\//.test(command)) return { kind: 'deny', reason: 'tool-budget: refuses rm -rf /' }
  if (used >= limit) return { kind: 'deny', reason: `tool-budget: Bash limit ${limit} reached` }
  return { kind: 'allow' }
}
```

L'adattatore (`hooks/register.ts`) legge lo stato con `$`, chiama `decide` e traduce il `Verdict` in `{ deny }` o `next(e)`; vedere il paragrafo 13. Strategia di test e budget in [07_test_validazione_debug.md](07_test_validazione_debug.md); pattern avanzati in [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md). [verificato 2.1.296]

### 7.4 Dipendenze di terze parti

Non esistono pacchetti importabili. Le opzioni sono: copiare il codice in file del plugin, oppure produrre un unico file con un bundler (`bun build`) e far puntare `modules` al file prodotto. Procedura e avvertenze (la `register` come `function`, il `tsconfig` per il JSX) in [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md). [verificato 2.1.296]

---

## 8. Tipi generati e tsconfig

### 8.1 Che cosa scrive il motore

Quando il motore carica o ricarica una mod da una cartella che la sessione sorveglia (la cartella delle mod scritte da Claude, una `--plugin-dir` o una `CLAUDE_CODE_PLUGIN_DIRS` ricaricate a caldo, una cartella `~/.claude/skills/<nome>`), scrive:

| Percorso | Contenuto |
| :- | :- |
| `.claude-plugin/types/claude-code/index.d.ts` | Eventi, namespace e metodi di `$`, elementi per superficie. La prima riga dice `// Written by Claude Code 2.1.296.` |
| `.claude-plugin/types/claude-code-tools/index.d.ts` | Input e risultati dei tool integrati della build (restringe `e` con `e.tool === 'Bash'`) |
| `.claude-plugin/types/claude-code-mcp/index.d.ts` | Input dei tool MCP connessi all'ultimo salvataggio |
| `.claude-plugin/types/<plugin>/index.d.ts` | Contratto di ogni plugin elencato in `dependencies` |
| `.claude-plugin/types/tsconfig.json` | Opzioni del compilatore |
| `.claude-plugin/types/.gitignore` | Contiene `*`: la cartella non finisce in git |
| `tsconfig.json` alla radice | Solo se manca: `{ "extends": "./.claude-plugin/types/tsconfig.json" }` |

[verificato 2.1.296]

Quando NON li scrive (dalla 2.1.295): `claude -p` e host SDK con `--plugin-dir` (una passata sola, nessuna sorveglianza), e le copie installate di un plugin. In una sessione di sviluppo headless i tipi compaiono se si imposta `CLAUDE_CODE_PLUGIN_DIR_WATCH=1`. In quei casi si controlla il tipo con un `tsconfig.json` tenuto fuori dalla cartella della mod, preso dall'intestazione del `.d.ts` della skill. [verificato 2.1.296] (esiste una segnalazione aperta che lo contesta, #100837/#100736: vedere [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md)).

### 8.2 `tsconfig.json` raccomandato

È quello dell'intestazione del `.d.ts`; il motore ne scrive uno equivalente in `.claude-plugin/types/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "es2023", "lib": ["es2023"], "types": [],
    "module": "esnext", "moduleResolution": "bundler",
    "strict": true, "noUncheckedIndexedAccess": true,
    "noEmit": true, "skipLibCheck": true,
    "jsx": "react", "jsxFactory": "h", "jsxFragmentFactory": "Fragment"
  },
  "include": [".claude-plugin/types", "hooks", "types", "tests"]
}
```

- `lib` non deve contenere il DOM: l'ambiente non lo ha, e il suo `Text` oscurerebbe l'elemento `Text`.
- JSX: `jsx: react` con `jsxFactory: h` e `jsxFragmentFactory: Fragment` e **nessun pragma** nei file. Il motore compila contro `h`/`Fragment`.
- Il file scritto dal motore usa `typeRoots: ["."]` e `types: ["claude-code", "claude-code-tools", "claude-code-mcp"]`, e un `include` con `../../hooks`, `../../types`, `../../tests`. Una nota di ricerca precedente riportava solo i primi due: controllare il file effettivo. [verificato 2.1.296]
- Con `tsc -p .` il controllo dell'esempio completo del paragrafo 13 è pulito (TypeScript 6.0.3). Servono TypeScript 5.4 o superiore. [verificato 2.1.296]
- I test scritti "alla documentazione" non passano il controllo stretto (stub con `{ value: undefined }`, `console` non dichiarato, `$.command.run` senza `origin` e `presentation`): usare le forme tipizzate mostrate in [07_test_validazione_debug.md](07_test_validazione_debug.md). Alcuni esempi del repository usano un secondo file `tsconfig.tests.json` per tenere separati i test.

### 8.3 Contratto `PluginState` e nomi aggiunti a `$`

```ts
// types/index.d.ts - nessun import, nessun riferimento
declare module 'claude-code' {
  interface PluginState { 'tool-budget': { used: number } }
}
```

Un plugin che aggiunge un nome a `$` in `engine.create` esporta nello stesso file i tipi del noun (nomi che iniziano con il PascalCase del noun) e `declare module 'claude-code' { interface EngineInterface { topo: Topo } }`. Dettagli e patterns in [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md). [verificato 2.1.296]

---

## 9. `userConfig`

### 9.1 Schema di un campo

Ogni chiave di `userConfig` è un identificatore (un trattino è rifiutato) e un oggetto **stretto** (chiavi sconosciute rifiutate):

| Proprietà | Obbligatoria | Valori |
| :- | :- | :- |
| `type` | Sì | `string`, `number`, `boolean`, `directory`, `file` |
| `title` | Sì | stringa; etichetta nel menu e nei messaggi di errore |
| `description` | Sì | stringa |
| `required` | No | booleano |
| `default` | No | valore del tipo del campo (o array di stringhe se `multiple`) |
| `options` | No | solo per `type: string`, né `multiple` né `sensitive`; elenco di etichette (1-64 caratteri ciascuna, richiede 2.1.271+). Serve un `default` fra le opzioni oppure `required: true` |
| `multiple` | No | booleano; provato solo su `string` |
| `sensitive` | No | booleano; il valore non finisce in `settings.json` |
| `min`, `max` | No | numeri, per `type: number` |

[doc ufficiale] [verificato 2.1.296]

### 9.2 Validazione: messaggi esatti

| Caso | Messaggio di `validate` (tutti errori, exit 1) |
| :- | :- |
| `title` mancante | `userConfig.a.title: Invalid input: expected string, received undefined` |
| Proprietà sconosciuta | `userConfig.a: Unrecognized key: "foo"` |
| `type` sconosciuto (`integer`) | `userConfig.a.type: Invalid option: expected one of "string"\|"number"\|"boolean"\|"directory"\|"file"` |
| Chiave con trattino (`a-b`) | `userConfig.a-b: Invalid key in record` |
| `options` su un `number` | `userConfig.a.options: options is only for a field of type "string" that is neither multiple nor sensitive` |
| `options` con `sensitive` o con `multiple` | stesso messaggio |
| `default` fuori da `options` | `userConfig.a.default: default must be one of the options: x, y` |
| `options` senza `default` e senza `required` | `userConfig.a.default: a field with options needs a default among them, or required: true` |
| `min` maggiore di `max` | **Non rilevato** (`validate` passa) |

[verificato 2.1.296]

### 9.3 Da dove vengono i valori e dove stanno

| Origine | Dettagli |
| :- | :- |
| Default del manifest | Applicati se le impostazioni tacciono |
| `settings.json` | `pluginConfigs["<nome>@<marketplace>"].options` per un plugin installato; `pluginConfigs["<nome>"]` o `["<nome>@inline"]` per una `--plugin-dir`; `["<nome>@skills-dir"]` per un plugin in `~/.claude/skills`. Si leggono le impostazioni utente, `--settings` e gestite; **non** quelle di progetto |
| Credenziali | I campi `sensitive` stanno nel file delle credenziali, sezione `pluginSecrets["<id>"].<chiave>`, mai in `settings.json` (verificato su Linux; su Windows non verificato) |
| `claude plugin install <p> --config chiave=valore` | Ripetibile; validato come il flusso interattivo. Un `--config` su un plugin senza `userConfig` stampa `Installed, but --config not applied: --config was given but plugin "x" declares no userConfig options.` |
| `claude plugin configure <p>` | Elenca le opzioni e quali non sono impostate (`greeting - Greeting (optional, not set)`); `--values-stdin` accetta un oggetto JSON di stringhe su una riga e lascia invariate le opzioni omesse |
| `/plugin configure`, `/config` | Righe del menu `/config` per i campi non sensibili e non `multiple` (2.1.269+); un cambiamento ricarica il modulo con le nuove opzioni |
| `claude plugin test`, `test(nome, { options }, corpo)` | Simula i valori "come se letti da settings": non elencati = non impostati, default riempiti, poi validati |

[verificato 2.1.296] [doc ufficiale]. La finestra di dialogo di `userConfig` compare solo installando o configurando dalla UI interattiva `/plugin`; `--plugin-dir` e `claude plugin install` non la mostrano: dopo `claude plugin install` la CLI dice `2 userConfig options not yet set — run /plugin configure probe-mod@kb-market in Claude Code, or pass --config KEY=VALUE.` anche quando tutti i campi hanno un default. [verificato 2.1.296]

### 9.4 Che cosa riceve `register` in `options` (tabella decisiva)

Prova con un plugin che dichiara `s` (string), `n` (number), `b` (boolean), `m` (string `multiple`), `dir` (directory), `lim` (number con `default: 5`, `min: 1`, `max: 10`) e `pick` (string con `options`, `required`), senza valori nelle impostazioni, salvo `pick`:

```json
{"s":"","n":"","b":"","m":"","dir":"","lim":5,"pick":"a"}
```

| Situazione | Valore in `options` |
| :- | :- |
| Campo con `default` e nessun valore memorizzato | Il default, col suo tipo |
| Campo opzionale **senza default**, di qualunque tipo | La stringa vuota `""`. Anche per `number`, `boolean`, `multiple`, `directory`, `file` |
| Valore memorizzato valido | Il valore col tipo del campo; `sensitive` letto dalle credenziali |
| `multiple` memorizzato come array | Array di stringhe |
| `multiple` memorizzato come stringa (`"a,b"`, ad esempio da `--config tags=a,b`) | La stringa così com'è, non un array. `--config` ripetuto tiene solo l'ultimo valore; per gli array scrivere `pluginConfigs` a mano |
| `string` con `options` e valore memorizzato fuori dalle opzioni | Conta come non impostato: `option pick in settings is not one of a, b; it reads as unset`; poi vale il default, o l'errore di `required` |

[verificato 2.1.296]. Conseguenze operative:

1. Mai `Number(options.n)` su un campo senza default: `Number("")` è `0`.
2. Dare un `default` a ogni campo che il codice usa, oppure normalizzare con funzioni difensive:

```ts
const str = (v: unknown, fb: string) => (typeof v === 'string' && v !== '' ? v : fb)
const num = (v: unknown, fb: number) => (typeof v === 'number' ? v : fb)
const flag = (v: unknown, fb: boolean) => (typeof v === 'boolean' ? v : fb)
const list = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(String) : typeof v === 'string' && v !== '' ? v.split(',') : []
```

3. Il tipo di `options` è `Readonly<Record<string, string | number | boolean | readonly string[]>>`: ogni lettura va ristretta, quindi i helper sopra servono anche a `tsc`.

### 9.5 Errori di caricamento

Un valore che non rispetta il campo impedisce il caricamento del modulo, con una riga che nomina la voce di `pluginConfigs` da correggere. Il testo usa `title`, non la chiave:

| Causa | Messaggio |
| :- | :- |
| Sopra `max` | `<plugin>: hooks module did not load: options do not fit plugin.json userConfig: Limit must be at most 50 (settings.json pluginConfigs["uc-full@uc-market"].options)` |
| Sotto `min` | `... L must be at least 1 (settings.json pluginConfigs["od@claude-plugin-test"].options)` |
| Tipo sbagliato | `... L must be a number (settings.json pluginConfigs[...].options)` |
| `required` senza valore | `... Token is required but not provided (settings.json pluginConfigs[...].options)` |

[verificato 2.1.296]. In `claude plugin test` la voce nominata ha la forma `<cartella>@claude-plugin-test`. In `claude -p` il modello risponde poi che il comando "non è disponibile": è il sintomo tipico di un modulo non caricato. Per leggere il motivo, vedere [07_test_validazione_debug.md](07_test_validazione_debug.md).

### 9.6 Esempio: manifesto completo con tutti i tipi

```json
{
  "name": "uc-full",
  "version": "0.1.0",
  "description": "userConfig full schema",
  "author": { "name": "KB" },
  "userConfig": {
    "mode":    { "type": "string",  "title": "Mode",  "description": "Run mode",
                 "options": ["fast", "safe"], "default": "safe" },
    "limit":   { "type": "number",  "title": "Limit", "description": "Max items",
                 "default": 5, "min": 1, "max": 50 },
    "isOn":    { "type": "boolean", "title": "On",    "description": "Toggle", "default": true },
    "workdir": { "type": "directory", "title": "Work dir", "description": "A folder" },
    "cfgfile": { "type": "file",    "title": "Config file", "description": "A file" },
    "tags":    { "type": "string",  "title": "Tags",  "description": "Many",
                 "multiple": true, "default": ["a", "b"] },
    "token":   { "type": "string",  "title": "Token", "description": "Secret",
                 "sensitive": true, "required": true }
  }
}
```

[verificato 2.1.296] (`validate` passa; con `{ options: { token: 's3cret' } }` il test riceve `{"mode":"safe","limit":5,"isOn":true,"workdir":"","cfgfile":"","tags":["a","b"],"token":"s3cret"}`).

### 9.7 Regole di progetto per `userConfig`

- Scegliere limiti larghi per i campi che gli utenti toccheranno: un `max` superato disabilita l'intero modulo.
- Mettere un `default` a ogni campo usato; usare `required` solo per segreti o percorsi senza default sensato.
- Preferire `options` ai testi liberi quando i valori sono pochi e noti.
- I campi `sensitive` non compaiono in `/config`; trattarli come obbligatori solo se il mod non funziona senza.
- Registrare nel README i campi e i valori attesi; il valore predefinito e il tipo sono parte dell'interfaccia pubblica della mod.

---

## 10. `dependencies`

### 10.1 Forme

`dependencies` è un array. Ogni elemento è una stringa (`"name"` oppure `"name@marketplace"`) oppure un oggetto `{ name, version, marketplace }` con `version` intervallo semver. [doc ufficiale] [verificato 2.1.296]

```json
{
  "dependencies": [
    "audit-logger",
    "audit-logger@acme-tools",
    { "name": "secrets-vault", "version": "~2.1.0" },
    { "name": "x", "marketplace": "acme-tools", "version": "^1.0.0" }
  ]
}
```

Esito di `validate` (provato forma per forma):

| Forma | Esito |
| :- | :- |
| Stringa semplice, `name@marketplace`, oggetto con `name`/`version`/`marketplace` | Passa |
| Oggetto senza `name` (`{ "version": "1.0.0" }`) | Errore `dependencies.0: Invalid input` |
| Numero (`[42]`) | Errore `dependencies.0: Invalid input` |
| `"dependencies": "audit-logger"` (stringa, non array) | Errore `dependencies: Invalid input: expected array, received string` |
| Duplicati (`["a", "a"]`) | Passa |
| `version` che non è un intervallo (`"not-a-range"`) | **Passa**: l'intervallo non è controllato da `validate` |

### 10.2 Risoluzione

- Gli intervalli (`~2.1.0`, `^2.0`, `>=1.4`, `=2.1.0`) si risolvono contro i tag git della dipendenza, nel formato `<nome-plugin>--v<versione>` creato da `claude plugin tag`. I pre-release richiedono un suffisso esplicito come `^2.0.0-0`. [doc ufficiale]
- Un plugin con solo `name` e `dependencies` è un bundle valido. `claude plugin prune` rimuove le dipendenze installate automaticamente e non più necessarie. Dipendere da un altro marketplace richiede `allowCrossMarketplaceDependenciesOn` nel `marketplace.json`. [doc ufficiale]
- Messaggi di errore di risoluzione citati dalla documentazione: `Dependency "X@mkt" ... is not in the allowlist`; `has no git tag satisfying`; `has conflicting version requirements`; `Requires "..." ~2.1.0, installed 3.0.0`; `is disabled — enable it or remove the dependency`. [doc ufficiale]
- Prova locale: `claude --plugin-dir ./dep --plugin-dir ./mod`. [doc ufficiale]

### 10.3 Effetti specifici delle mod

1. **Tipi**: per ogni dipendenza il motore posa `.claude-plugin/types/<plugin>/index.d.ts` (il contratto che il plugin dichiara con `types`), così i nomi che aggiunge a `$` sono tipizzati sul `$` della mod che dipende. Non si copia mai il file. [verificato 2.1.296]
2. **Ordine**: tra le mod installate dall'utente, una mod gira **prima** delle mod che elenca in `dependencies`. È la regola opposta all'intuizione "la dipendenza si carica per prima": la dipendente è la più esterna e vede gli eventi per prima. [doc ufficiale]
3. **Nomi aggiunti a `$`**: un plugin che li aggiunge in `engine.create` pubblica il contratto; chi lo usa lo elenca in `dependencies`. Dettagli in [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md). Esempio funzionante: `../esempi/05-noun-platform/`.

---

## 11. Nomi, identificatori, caricamento e conflitti

### 11.1 Identificatori

| Origine | Id | Chiave di `pluginConfigs` |
| :- | :- | :- |
| `--plugin-dir`, `--plugin-url`, `CLAUDE_CODE_PLUGIN_DIRS` | `<nome>@inline` | `<nome>` o `<nome>@inline` |
| `~/.claude/skills/<nome>/` | `<nome>@skills-dir` | `<nome>@skills-dir` |
| Marketplace | `<nome>@<marketplace>` | `<nome>@<marketplace>` |
| Mod integrata | `<nome>@builtin` (in `/plugin` appare come `cc-plugin-<nome>`) | `cc-plugin-<nome>@builtin` |
| Esecuzione di `claude plugin test` | `<cartella>@claude-plugin-test` | idem |

`inline`, `skills-dir` e `synced` sono nomi di marketplace riservati; la cartella `~/.claude/skills/synced` non è mai adottata come plugin. [doc ufficiale] [verificato 2.1.296]

### 11.2 Precedenza tra plugin con lo stesso nome

1. `enabledPlugins` gestito; 2. `--plugin-dir`, `--plugin-url`, `CLAUDE_CODE_PLUGIN_DIRS`; 3. plugin installato da marketplace; 4. plugin skills-dir; 5. plugin sincronizzato. [doc ufficiale]

Per le mod: se due plugin condividono il nome, solo il primo carica il suo modulo; l'altro riceve il motivo `another plugin of that name loads first`, e dalla 2.1.296 `/plugin` mostra una nota per il plugin i cui hook sono lasciati fuori. Una `--plugin-dir` con lo stesso nome di una copia installata la sostituisce per quella sessione (riga di debug `Plugin "<name>" from --plugin-dir overrides installed version`). [doc ufficiale] [verificato 2.1.296]

### 11.3 Nomi di comandi, tool, tipi di subagente e pannelli

Lettere, cifre, `_`, `-`, fino a 64 caratteri. Un comando che collide con uno integrato è rifiutato con `"/focus" refused: it is the built-in /focus` e il lancio dentro `session.start` interrompe il resto dell'hook: registrare i comandi per ultimi o avvolgerli in `try`/`catch`. Un tool registrato si chiama `mcp__<plugin>__<nome>`. [doc ufficiale]

### 11.4 Come viene rilevata una cartella

`--plugin-dir <cartella>` accetta una cartella o un `.zip`. Se la cartella ha `.claude-plugin` al primo livello, è un solo plugin (riga di debug `--plugin-dir <cartella> is one plugin: .claude-plugin at its top marks it`); altrimenti è una cartella di plugin (dalla 2.1.265). Con `CLAUDE_CODE_PLUGIN_DIRS` i percorsi relativi sono ignorati in silenzio: servono percorsi assoluti o con `~`. [verificato 2.1.296]

---

## 12. Plugin in `~/.claude/skills` (skills-dir)

Una cartella `~/.claude/skills/<nome>/` che contiene `.claude-plugin/plugin.json` è caricata come plugin in ogni sessione, senza flag né installazione; id `<nome>@skills-dir`. La skill di authoring dice che è sorvegliata come una `--plugin-dir` (ricarica al salvataggio). [verificato 2.1.296]: il caricamento da `~/.claude/skills/probe-mod` ha prodotto `hooks module probe-mod@skills-dir loaded (worker, ...)`, con opzioni lette da `pluginConfigs["probe-mod@skills-dir"]`.

- È la via più comoda per una mod personale sempre attiva, ma anche la più rischiosa per la sicurezza: nessuna revisione né versione. Vedere [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md).
- `claude plugin init` (dalla 2.1.157) crea un plugin sotto `~/.claude/skills`, ma è uno scaffold di hook a comando, non di una mod: le mod si scrivono a mano.
- La variante di progetto `<progetto>/.claude/skills/<nome>` è citata dalla documentazione ma non è stata riprodotta. [doc ufficiale]
- Una mod che Claude scrive in una sessione (con la skill `plugin-authoring`) va in `~/.claude/dev-mods/<id sessione>/<nome-mod>/`, si carica solo in quella sessione e viene cancellata dopo `cleanupPeriodDays`; per tenerla va copiata altrove. In questa ricerca non si è scritto lì. [doc ufficiale]

---

## 13. Esempio completo verificato: `tool-budget`

Mod di prova che limita le chiamate Bash di una sessione. Soddisfa tutto il file: nucleo puro, adattatore con `.catch`, contratto `PluginState`, `userConfig` con `options` e `min`/`max`, test unitari e test del kit. Esiti sulla build 2.1.296: `claude plugin validate` e `--strict` passano (exit 0), `claude plugin test` fa 5 test passati, `tsc -p .` è pulito, `claude -p "/budget" --plugin-dir ...` stampa `tool-budget: 0/20 Bash calls (block)`. [verificato 2.1.296]

`.claude-plugin/plugin.json`: vedere il paragrafo 3.1 (senza `dependencies`). `hooks/hooks.json`:

```json
{ "description": "tool-budget hooks module", "modules": ["./register.ts"] }
```

`types/index.d.ts` e `tsconfig.json`:

```ts
declare module 'claude-code' {
  interface PluginState { 'tool-budget': { used: number } }
}
// tsconfig.json: { "extends": "./.claude-plugin/types/tsconfig.json" }
```

`hooks/lib/core.ts`: vedere il paragrafo 7.3. `hooks/register.ts`:

```ts
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import { decide } from './lib/core.js'

const used = atom({ plugin: 'tool-budget', key: 'used' } as const, 0)

export const register: Register = (on, options) => {
  const limit = Number(options.maxBash)   // ha un default: mai ""
  const mode = String(options.mode)

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'budget', description: 'Show the Bash budget' })
    return next(e)
  })

  on('command.run', { command: 'budget' }, async $ => {
    const n = await read($, used)
    return { text: `${n}/${limit} Bash calls (${mode})` }
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const verdict = decide(await read($, used), limit, e.command)
    if (verdict.kind === 'deny' && mode === 'block') return { deny: verdict.reason }
    await update($, used, n => n + 1)
    return next(e)
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'tool-budget: guard failed' }))
}
```

Output di `claude plugin validate`:

```text
Validating plugin manifest: <mod>/.claude-plugin/plugin.json

  > types ./types/index.d.ts declares on $: nothing (no EngineInterface member)
  > types ./types/index.d.ts declares state: tool-budget.used

Validating hooks: <mod>/hooks/hooks.json

  > ./register.ts hooks: session.start, command.run{command=budget}, tool.call{tool=Bash}
  > ./register.ts answers its own command: command.run{command=budget}
  > ./register.ts gating hook with .catch: tool.call{tool=Bash}
  > ./register.ts calls: $.command.register, $.state.get, $.state.set
  > ./register.ts state writes: tool-budget.used
  > ./register.ts state reads: tool-budget.used

√ Validation passed
```

I test (`tests/core.test.ts`, `tests/register.test.ts`) sono nel paragrafo 6 di [07_test_validazione_debug.md](07_test_validazione_debug.md). Esempi più grandi, della stessa famiglia, in `../esempi/` (`01-policy-guard`, `02-flightdeck`, `03-tools-agents-broker`, `04-prompt-orchestrator`, `05-noun-platform`).

---

## 14. Esempio minimo verificato: `hello-mod`

Tre file scritti a mano, più un test. `validate` passa anche con `--strict` (exit 0), `claude plugin test` passa, `claude -p "/hello" --plugin-dir hm` stampa `hello-mod: hello from hello-mod`. [verificato 2.1.296]

`.claude-plugin/plugin.json`:

```json
{
  "name": "hello-mod",
  "version": "0.1.0",
  "description": "Smallest useful mod: registers /hello",
  "author": { "name": "Example Author" }
}
```

`hooks/hooks.json`:

```json
{ "modules": ["./register.ts"] }
```

`hooks/register.ts`:

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'hello', description: 'Say hello from the mod' })
    return next(e)
  })
  on('command.run', { command: 'hello' }, async () => ({ text: 'hello from hello-mod' }))
}
```

Note: Claude Code antepone il nome del plugin al testo del comando (`hello-mod: ...`). `session.start` è atteso prima del primo prompt, quindi il comando esiste già al turno uno. Nessun file `types/` serve perché il modulo non usa `$.state`.

---

## 15. Checklist di struttura

Da eseguire prima di scrivere logica (e da rieseguire a ogni cambio di struttura):

1. `.claude-plugin/plugin.json` con `name` kebab-case non riservato, `version`, `description`, `author`.
2. `hooks/hooks.json` con `"modules": ["./register.ts"]`: un elemento, barre dritte, nessun BOM.
3. `register` esportato come `export function` oppure `export const` (mai default, `var`, `let`).
4. Import solo relativi (senza estensione o con `.js`), `claude-code`; niente `.json`; niente `import()`.
5. Ogni `on('evento', ...)` con letterale; hook = function literal; generatori per `turn.step` e `process.spawn`; nessun doppio `on(evento)` senza matcher.
6. `$` usato solo come `$.noun.metodo(...)` o passato a funzioni di primo livello dello stesso file.
7. Se si usa `$.state`: `types` nel manifest, `PluginState` dichiarato, `atom(...)` come `const` con letterali.
8. Ogni campo di `userConfig` ha `type`, `title`, `description`, un `default` se il codice lo legge; `options` solo su `string` semplici; lettura con helper difensivi.
9. Ogni hook che può rifiutare qualcosa (`tool.call`, `tool.check`, `prompt.submit`, `config.set`, `plugin.register`, `command.run`) ha `.catch` fail-closed, oppure una ragione scritta per non averlo.
10. `claude plugin validate --strict .` pulito, poi `claude plugin test .`, poi `tsc -p .`.
11. `tsconfig.json` alla radice che estende quello generato; `.claude-plugin/types/` in `.gitignore`.
12. README con la riga `/plugin install <mod> --marketplace <owner>/<repo>` e la versione di Claude Code provata.

---

## 16. Errori tipici con messaggio esatto

### 16.1 Tabella

| Messaggio | Causa | Rimedio |
| :- | :- | :- |
| ``root: hooks.json must have `hooks` (the hook matchers) or `modules` (hooks modules), or both`` | `hooks.json` senza `modules`, o `modules: []` | Aggiungere `"modules": ["./register.ts"]` |
| ``modules: hooks.json `modules` names one hooks module per plugin; a second entry is refused`` | Più voci in `modules` | Una sola voce; espandere con `import` |
| `modules../register.ts: <plugin>: <file>: no such file` | Percorso sbagliato (relativo a `hooks.json`, non alla radice) | Correggere il percorso |
| `... is not named like code and was not loaded: ...` | Estensione non di codice | Rinominare in `.ts`/`.js` |
| `no hooks module to load; hooks/hooks.json names none in "modules" (path-traversal)` | Barra rovesciata in `modules` | `"./register.ts"` |
| `json: Invalid JSON syntax: JSON Parse error: Unrecognized token ''. At runtime this breaks the entire plugin load.` | BOM in `hooks.json` | Salvare in UTF-8 senza BOM |
| `types: Path not found: ./types/index.d.ts. ...` | `types` punta a un file inesistente | Creare il file o togliere il campo |
| `<plugin>.<chiave> is not declared: the manifest's types contract must name it ...` | `$.state` senza contratto | Dichiarare `PluginState` in `types` |
| `no export named register (export function register(on, options) {...})` | `export default` | `export function register` |
| `register is exported as something other than a const function` | `var`/`let` | `export const register = ...` |
| `register is exported as "register" [or "i"], which is not a function declared at the top of this file` | Bundle con `register` rinominata | `export function register` nel sorgente da impacchettare |
| `$ is passed to "<f>", imported from "<file>": ...` | `$` attraverso un import | Il nucleo restituisce dati; `$` resta nell'adattatore |
| `userConfig.<k>.title: Invalid input: expected string, received undefined` | Campo senza `title` | Aggiungere `title` e `description` |
| `userConfig.<k>: Unrecognized key: "<x>"` | Proprietà sconosciuta | Rimuoverla |
| `options is only for a field of type "string" that is neither multiple nor sensitive` | `options` sul tipo sbagliato | Solo `string` semplice |
| ``hooks module did not load: options do not fit plugin.json userConfig: ...`` | Valore fuori limiti o `required` mancante | Correggere la voce `pluginConfigs` nominata in coda |
| `Plugin name "<x>" is reserved: ...` | Prefisso `claude-`, `anthropic-`, `cc-plugin-`... | Rinominare |
| `dependencies.0: Invalid input` / `dependencies: Invalid input: expected array, received string` | Elemento malformato / non array | Forme del paragrafo 10.1 |
| Un comando risponde "isn't available in this session" in `claude -p` | Modulo non caricato | Leggere la riga `did not load` (stderr in `-p`, log di debug) |

### 16.2 Sintomo "la mod non fa niente"

Un modulo o un hook falliti vengono saltati e la sessione prosegue: il sintomo è l'assenza della funzione, non un crash. Ordine di diagnosi: `claude plugin validate` (errori statici), `claude plugin test` (logica), `claude -p "/comando" --plugin-dir . --debug-file mod.log` e `grep` di `hook failed`, `did not load`, `<nome>@inline`. Procedura completa in [07_test_validazione_debug.md](07_test_validazione_debug.md).

### 16.3 Divergenze tra documentazione web e build 2.1.296

| Punto | Documentazione web / note | Build 2.1.296 (vince) |
| :- | :- | :- |
| Timer nel modulo | "Nessun timer" | `setTimeout`/`setInterval`/`console` esistono; per lavoro durevole usare `$.clock` |
| Campo `types` | Assente dalla tabella dei campi del manifest | Accettato e controllato da `validate` |
| Simboli di `validate` | `✔` e `❯` | `√`, `×`, `‼`, `>`, `i` |
| Import con `.ts` | Importare file `.ts` relativi | Runtime, `validate`, `test` accettano `./x.ts`; `tsc` no (TS5097): preferire `.js` |
| `modules` con più voci | "Un solo percorso", comportamento non detto | `validate` rifiuta la seconda voce con messaggio esplicito |
| Stesso evento e stesso matcher due volte | `.d.ts`: "a repeat throws" | Passa `validate` e carica |
| `include` del tsconfig generato | Nota precedente: solo `hooks` e `types` | `../../hooks`, `../../types`, `../../tests` |
| Campo `multiple` memorizzato come stringa | Non detto | Il modulo riceve la stringa, non un array |
| Opzioni non impostate | Non detto | `""` per ogni tipo |

---

## 17. Lacune e punti da verificare

- Nulla è stato eseguito su Windows: BOM in `register.ts` (caricato bene su Linux), CRLF in uno zip creato su Windows, percorsi con lettera di unità in `--plugin-dir` e in `CLAUDE_CODE_PLUGIN_DIRS`, posizione del file delle credenziali dei campi `sensitive`. Vedere [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md).
- Non verificato se `multiple` sia valido su `directory`/`file`, né il comportamento di `min`/`max` su `number` con `multiple`.
- Non verificato che cosa succede con due fonti `modules` contemporanee (`hooks/hooks.json` più `"hooks": "./percorso.json"` nel manifest).
- Non verificato il caricamento da `<progetto>/.claude/skills/<nome>` (solo `~/.claude/skills/<nome>` è stato provato).
- La domanda interattiva "Enable hot reloading for this session?" e le `dev-mods` di Claude non sono state riprodotte (richiedono una sessione interattiva).
- Il comportamento a runtime di più voci in `modules` su build precedenti è sconosciuto: la 2.1.296 le rifiuta già in `validate`.
- `min > max`, `version` non semver e intervalli semver non validi in `dependencies` passano `validate`: nessun controllo statico disponibile.
- Come leggere un file di dati del plugin dal modulo (oltre alle costanti `.ts`): non documentato; `.json` è rifiutato.
- L'origine del limite di file collegati citato in #91870 non è confermata.
- Le righe dei sintomi che dipendono da impostazioni gestite (`allowManagedModsOnly`, `sec-default`) non sono riproducibili in questo ambiente; vedere [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md).

## 18. Riferimenti incrociati

- [01_panoramica_architettura.md](01_panoramica_architettura.md): che cos'è una mod, il modello a catena, limiti numerici.
- [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md): eventi, matcher, `next`, fallimento e `.catch`.
- [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md): i namespace di `$` che il modulo può chiamare.
- [05_ui_rendering.md](05_ui_rendering.md): JSX, elementi e superfici.
- [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md): `$.state`, `$.store`, `PluginState`, nomi aggiunti a `$`.
- [07_test_validazione_debug.md](07_test_validazione_debug.md): `validate`, `test`, `tsc`, hot reload, debug.
- [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md): guard `.catch`, `sec-default`, controlli amministrativi.
- [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md): marketplace, versioni, bundling, consegna su Windows.
- [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md): cronologia 2.1.287-2.1.296 e divergenze.
- [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md): pattern avanzati.
- [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md), [13_idee_per_mod_complesse.md](13_idee_per_mod_complesse.md), [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md).
- Esempi eseguibili: `../esempi/` (`01-policy-guard`, `02-flightdeck`, `03-tools-agents-broker`, `04-prompt-orchestrator`, `05-noun-platform`, `base/`).
