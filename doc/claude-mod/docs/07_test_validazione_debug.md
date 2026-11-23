# 07 - Test, validazione e debug: `validate`, `test`, `tsc`, hot reload, log e prestazioni

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: `appendice_note_ricerca_EN/01_official_docs.md` (catalogo errori, kit di test, sviluppo con `--plugin-dir`), `07_practices_testing_security_windows.md` (validazione, debug, prestazioni), `05_announcements_changelog_ecosystem.md` (versioni); skill `plugin-authoring` inclusa nella build 2.1.296 (`reference.md`, sezione "Developing one"; `types/claude-code.d.ts`, modulo `claude-code/testing` e tipo `TraceEntry`); documenti 01, 02, 03, 05, 08, 10, 11 di questa KB; prove eseguite il 2026-10-10 sulla build 2.1.296 (Linux) con `claude plugin validate`, `claude plugin test`, `claude -p --debug-file`, sessioni headless `stream-json` con `CLAUDE_CODE_PLUGIN_DIR_WATCH=1`, `tsc -p` (TypeScript 6.0.3) e `bun build`, in cartelle di prova e in directory di configurazione isolate (`CLAUDE_CONFIG_DIR`); nulla sotto `~/.claude/dev-mods`, nulla installato a livello globale.

**Leggimi prima**

- A cosa serve: come verificare una mod: `claude plugin validate`, `claude plugin test` e `tsc -p`, hot reload, log di debug, prestazioni.
- Quando leggerlo: prima del primo test e ogni volta che un comando fallisce; il catalogo dei messaggi esatti serve per risalire alla causa.
- Prerequisiti: 02. Sintesi dei comandi in 16; errori di fondo in 11.

Legenda dell'affidabilità, usata in fondo a righe e paragrafi:

| Etichetta | Significato |
| :- | :- |
| [verificato 2.1.296] | Eseguito sulla build 2.1.296, oppure dichiarato nel `claude-code.d.ts` / `reference.md` distribuiti con la build 2.1.296 |
| [doc ufficiale] | Documentazione web code.claude.com (stampata "as of v2.1.287"), CHANGELOG, articolo di lancio |
| [dedotto] | Inferenza non provata: da trattare come ipotesi |

Regola di precedenza: quando la documentazione web e la build 2.1.296 divergono, vince la build, e il documento lo dice. Le divergenze incontrate in questo file sono raccolte nel paragrafo 12.2.

## Indice

1. [In breve](#1-in-breve)
2. [Gli strumenti e che cosa vedono](#2-gli-strumenti-e-che-cosa-vedono)
3. [`claude plugin validate`](#3-claude-plugin-validate)
4. [`claude plugin test` e il kit `claude-code/testing`](#4-claude-plugin-test-e-il-kit-claude-codetesting)
5. [`tsc` con i tipi scritti dal motore](#5-tsc-con-i-tipi-scritti-dal-motore)
6. [Esempio verificato: i test di `tool-budget`](#6-esempio-verificato-i-test-di-tool-budget)
7. [Strategia di test raccomandata](#7-strategia-di-test-raccomandata)
8. [Hot reload e ciclo di sviluppo](#8-hot-reload-e-ciclo-di-sviluppo)
9. [Debug: log, righe del transcript, sintomi e rimedi](#9-debug-log-righe-del-transcript-sintomi-e-rimedi)
10. [Prestazioni e budget](#10-prestazioni-e-budget)
11. [Checklist](#11-checklist)
12. [Lacune e punti da verificare](#12-lacune-e-punti-da-verificare)
13. [Riferimenti incrociati](#13-riferimenti-incrociati)

---

## 1. In breve

- Quattro strumenti, quattro viste diverse. `claude plugin validate` legge il sorgente senza eseguirlo (analisi statica, la stessa del loader). `claude plugin test` esegue il modulo dentro il motore e lo pilota con eventi finti. `tsc -p .` controlla i tipi. `claude -p ... --debug-file` e il transcript mostrano che cosa è successo in una sessione vera. Ognuno prende errori che gli altri non vedono (paragrafo 2). [verificato 2.1.296]
- Un hook che lancia viene SALTATO, in sessione e nel kit di test. In un test il test passa lo stesso, a meno che un `expect` fallisca: dalla 2.1.292 il rapporto di un `expect` fallito aggiunge il blocco `the engine reported:` con gli hook saltati e il motivo. Quindi: mai asserire "non lancia", sempre asserire sul risultato osservabile. [verificato 2.1.296]
- `validate` esce con 0 (anche con avvisi) o 1; con `--strict` gli avvisi contano come errori. `--json` dà lo stesso rapporto in JSON, con l'elenco `gatingHooks` (hook che possono rifiutare, con o senza `.catch`). [verificato 2.1.296]
- `claude plugin test <cartella>` accetta una cartella, mai un file. Cerca ogni `*.test.ts` e `*.test.tsx` sotto la cartella, esegue ogni file in un processo figlio dello stesso binario, esce con 1 se un test fallisce o se il modulo non si carica (in quel caso non gira nessun test, nemmeno quelli puri). [verificato 2.1.296]
- Il `$` del test è il `$` del motore (solleva eventi), non quello che il plugin usa. Le chiamate che il plugin fa a `$.clock`, `$.store`, `$.env`, `$.command.register` ecc. sono eventi che il test deve risolvere con stub (`on('env.get', () => ({ value: 'x' }))`) o con `mock.clock/store/env/session`; senza stub l'hook del plugin è saltato con `no implementation for <nome>`. Gli stub si registrano PRIMA della prima chiamata a `$`, una sola volta per hook. Ogni test riparte da zero (plugin ricaricato, stato azzerato). [verificato 2.1.296]
- `tsc -p .` richiede i tipi generati dal motore in `.claude-plugin/types/`, scritti solo da sessioni che sorvegliano la cartella; `tsconfig.json` estende `./.claude-plugin/types/tsconfig.json`. Non vede gli errori di chiave in `options.<chiave>`. [verificato 2.1.296]
- Hot reload: salvare un file ricarica il modulo; le variabili di modulo ripartono, `$.state` e `$.store` restano, i timer del vecchio ambiente vengono scartati, un salvataggio rotto lascia in esecuzione la versione precedente. `claude -p` carica sempre da capo. [verificato 2.1.296]
- Debug: `claude --debug-file mod.log --plugin-dir .` e `grep` di `<nome>@inline`, `hook failed`, `did not load`, `skipped`. Le tracce proprie si scrivono con `$.ui.log(testo, { to: 'debug' })`. [verificato 2.1.296]
- Ordine di costo: `validate` circa 1 s, `test` circa 0,9 s, `tsc` circa 1,8 s, avvio di `claude -p` circa 2,1 s con o senza il mod (nessuna differenza misurabile). Un passaggio nella catena `tool.call` costa pochi millisecondi. [verificato 2.1.296]

---

## 2. Gli strumenti e che cosa vedono

### 2.1 Quadro

| Strumento | Comando | Esegue il modulo? | Prende | Non prende | Tempo |
| :- | :- | :- | :- | :- | :- |
| Validazione | `claude plugin validate [--strict] [--json] <percorso>` | No | Manifest, `hooks.json`, regole dell'analisi statica, contratto di stato, marketplace | Eccezioni a runtime, forme dei risultati, `require`, `throw` al primo livello, percorsi con barra rovesciata in `modules` | circa 1 s |
| Test | `claude plugin test [cartella]` | Sì, nel motore | Logica, forme dei risultati, `.catch`, opzioni, tempi con `mock.clock`, interazione tra plugin | Pittura reale delle superfici, sessione vera, rete, file, processi | circa 0,9 s |
| Tipi | `tsc -p .` | No | Forme dei risultati, nomi dei campi di `e`, firme di `$`, test mal tipizzati | Chiavi di `options`, comportamento | circa 1,8 s |
| Sessione vera | `claude -p "/cmd" --plugin-dir . --debug-file mod.log` | Sì | Caricamento reale, ordine reale, cosa fa il motore | Interazione con tastiera e pannelli | circa 2 s |
| Sessione interattiva | `claude --plugin-dir .` | Sì | Disegno, tasti, riquadri, hot reload | Automazione | manuale |

[verificato 2.1.296] (tempi misurati su Linux; vedere il paragrafo 10).

### 2.2 Prova con difetti introdotti in `tool-budget`

Partendo dall'esempio di [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md) (paragrafo 13) ho introdotto un difetto alla volta e ho eseguito i tre strumenti. Esito:

| Difetto | `validate` | `test` | `tsc -p .` |
| :- | :- | :- | :- |
| Evento `tool.calls` (refuso) | Errore `"tool.calls" is not an event` | Ogni test che usa `$` fallisce: `HooksError: tool-budget: hooks module did not load: ... "tool.calls" is not an event` | Passa |
| `{ denied: reason }` invece di `{ deny: reason }` | Passa | Fallisce il test del rifiuto | `TS2345 ... Type '{ denied: string; }' is not assignable to type 'ToolCallResult<string>'` |
| `e.comand` (refuso nel campo) | Passa | Fallisce il test del rifiuto | `TS2551 Property 'comand' does not exist` |
| `options.mod` al posto di `options.mode` | Passa | Fallisce solo dove il test guarda il valore: `/budget` mostra `(undefined)` | Passa: le opzioni non sono tipizzate per chiave |
| `throw` al primo livello del modulo | Passa (le righe `hooks:` ci sono) | Fallisce: `HooksError: tool-budget: hooks module did not load: Error: boom at top level` | Passa |
| `"modules": [".\\register.ts"]` | Passa e stampa `.\register.ts hooks: ...` | Nessun test gira: `no hooks module to load; hooks/hooks.json names none in "modules" (path-traversal)` | Passa |
| BOM all'inizio di `hooks.json` | Errore `json: Invalid JSON syntax: JSON Parse error: Unrecognized token ''. At runtime this breaks the entire plugin load.` | Nessun test gira: `... names none in "modules" (hook-load-failed)` | Passa |
| Soglia sbagliata (`>` invece di `>=`) | Passa | Fallisce solo se esiste un test al limite | Passa |

[verificato 2.1.296]. Regola che ne segue: i tre controlli non si sostituiscono; il test al limite (valori di confine) è l'unico che prende gli errori di logica.

### 2.3 Ordine di lavoro

1. Scrivere manifest e `hooks.json`, poi `claude plugin validate --strict .` (1 s). Correggere finché è pulito.
2. Scrivere il nucleo puro in `hooks/lib/` con i suoi test, poi `claude plugin test .`.
3. Scrivere l'adattatore `hooks/register.ts`, i test con il kit, poi `claude plugin test .`.
4. `tsc -p .` (richiede i tipi generati; paragrafo 5).
5. Prova reale: `claude -p "/comando" --plugin-dir . --debug-file mod.log`, poi `grep` del log (paragrafo 9).
6. Solo alla fine una sessione interattiva per tasti, riquadri e disegno.

---

## 3. `claude plugin validate`

### 3.1 Sintassi, argomenti, codici di uscita

```text
claude plugin validate [options] <path>

Validate a plugin or marketplace manifest, or the skills, agents, and commands in a directory

  --json     Output the validation report as JSON (same exit codes)
  --strict   Treat warnings as errors (exit 1). Use in CI to fail on unrecognized fields,
             missing metadata, and other issues that the runtime tolerates.
```

[verificato 2.1.296] (testo di `--help`).

| `<percorso>` | Che cosa fa | Intestazioni stampate |
| :- | :- | :- |
| Cartella di un plugin (con `.claude-plugin/plugin.json`) | Valida il manifest, poi `hooks/hooks.json` e i moduli, poi skill, agenti e comandi se presenti | `Validating plugin manifest: <dir>/.claude-plugin/plugin.json`, `Validating hooks: <dir>/hooks/hooks.json` |
| Cartella con `.claude-plugin/marketplace.json`, o il file stesso | Valida il marketplace e, per le voci locali, anche il loro `plugin.json` | `Validating marketplace manifest: <file>` |
| Cartella senza nessuno dei due manifest (per esempio una cartella di skill) | Errore | `directory: No manifest found in directory. Expected .claude-plugin/marketplace.json or .claude-plugin/plugin.json` |

[verificato 2.1.296]

Simboli e righe finali (la build stampa questi, non `✔` e `❯` della documentazione web): `>` per ogni riga di dettaglio, `‼ Found N warning(s):`, `× Found N error(s):`, e come ultima riga una di queste:

| Ultima riga | Codice di uscita |
| :- | :- |
| `√ Validation passed` | 0 |
| `√ Validation passed with warnings` | 0 (con `--strict` diventa la riga sotto) |
| `× Validation failed` | 1 |
| `× Validation failed (--strict treats warnings as errors)` | 1 |

[verificato 2.1.296]

Avvisi che `--strict` trasforma in errori (provati): manifest senza `version` (`version: No version specified. Consider adding a version following semver (e.g., "1.0.0")`), senza `description` (`description: No description provided. Adding a description helps users understand what your plugin does`), senza `author` (`author: No author information provided. Consider adding author details for plugin attribution`), campo sconosciuto (`bogusField: Unknown field 'bogusField'. Claude Code ignores it at load time.`), voce di marketplace il cui plugin non ha `version` (`plugins[1] plugin.json → version: No version specified. ...`). Per una mod che vuole seguire i commit senza `version` (paragrafo 4 di [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)) `--strict` è troppo severo: usare `validate` semplice e controllare a parte che gli avvisi siano solo quelli attesi. [verificato 2.1.296]

Nel testo a video i messaggi molto lunghi sono tagliati dal comando stesso con una coda `[+N chars]`. Per il testo completo usare `--json`. [verificato 2.1.296]

### 3.2 Le righe sotto `Validating hooks:`

Per ogni modulo di `modules` il comando stampa fatti, non giudizi. Esempio (mod `lines-mod` costruita per far comparire tutte le righe):

```text
Validating hooks: <dir>/hooks/hooks.json
  > ./register.ts hooks: session.start, command.run{command=lines}, command.run{command=other}, prompt.submit
  > ./register.ts answers its own command: command.run{command=lines}
  > ./register.ts gating hook without .catch: command.run{command=other}
  > ./register.ts gating hook without .catch: prompt.submit
  > ./register.ts calls: $.command.register, $.env.get, $.env.set, $.state.get, $.state.set, $.store.get (via loadNotes)
  > ./register.ts env writes: LINES_MOD_SEEN
  > ./register.ts env reads: HOME
  > ./register.ts state writes: lines-mod.hits
  > ./register.ts state reads: lines-mod.hits
√ Validation passed
```

| Riga | Significato | Uso |
| :- | :- | :- |
| `<modulo> hooks: <evento>[{chiave=valore}], ...` | Eventi agganciati, con il matcher tra graffe | Verificare che ci siano tutti e solo quelli voluti. Se la riga manca ma `validate` passa, `hooks.json` non ha `modules` o la chiave è scritta male [doc ufficiale] |
| `<modulo> answers its own command: command.run{command=X}` | Hook `command.run` il cui matcher nomina solo comandi che il modulo registra con nome letterale e che non legge `next` | Non è un gating hook e non compare in `gatingHooks` |
| `<modulo> gating hook with .catch: <hook>` | Hook che può rifiutare qualcosa e ha il `.catch` | Atteso per le guardie |
| `<modulo> gating hook without .catch: <hook>` | Hook che può rifiutare qualcosa e non ha il `.catch`: se lancia, è saltato e la chiamata prosegue | Un fatto, non un avviso. Decisione: guardia di sicurezza = aggiungere `.catch` fail-closed; osservatore o cosmetica = lasciare, con la ragione scritta |
| `<modulo> calls: $.noun.metodo, ...` | Chiamate a `$` lette dall'analisi; `(via f)` indica una chiamata fatta in una funzione di primo livello a cui è passato `$` | Il riepilogo dei poteri della mod; vedi [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md) |
| `<modulo> env reads: NOME` / `env writes: NOME` | Nomi letterali di `$.env.get` e `$.env.set`; con sole letture compare `env writes: nothing` | Elenco di variabili lette e scritte |
| `<modulo> state reads: plugin.chiave` / `state writes: plugin.chiave` | Stato letto e scritto (`read`, `update`, `$.state.get/set`) | Verificare le proprietà dello stato |
| `<modulo> state of other plugins, not checked (run validate in a session with them enabled): x.y` | Stato di un altro plugin: non controllabile in modo isolato | Rieseguire in una sessione che li abbia abilitati |

I gating site che generano le righe `gating hook ...` sono, tra gli altri: `tool.call`, `tool.check`, `prompt.submit`, `prompt.mention`, `config.set`, `plugin.register`, `command.run` e le chiamate su `$`. Un `command.run` senza matcher, su un comando che il modulo non registra o che Claude Code fornisce, o che legge `next`, è elencato come gating hook come gli altri. [verificato 2.1.296] [doc ufficiale]

Nella sezione del manifest compaiono, se c'è `types`, due righe: `types ./types/index.d.ts declares on $: nothing (no EngineInterface member)` (oppure i nomi dei noun aggiunti) e `types ./types/index.d.ts declares state: tool-budget.used`. [verificato 2.1.296]

### 3.3 `--json`

```json
{
  "success": true,
  "strict": false,
  "target": "<dir>/.claude-plugin/plugin.json",
  "manifest": {
    "file": "<dir>/.claude-plugin/plugin.json",
    "type": "plugin",
    "errors": [],
    "warnings": [],
    "notes": ["types ./types/index.d.ts declares state: tool-budget.used"],
    "gatingHooks": []
  },
  "contents": [
    {
      "file": "<dir>/hooks/hooks.json",
      "type": "hooks",
      "errors": [],
      "warnings": [],
      "notes": ["./register.ts hooks: session.start, command.run{command=budget}, tool.call{tool=Bash}"],
      "gatingHooks": [
        { "module": "./register.ts", "pattern": "tool.call", "hook": "tool.call{tool=Bash}", "hasCatch": true }
      ]
    }
  ],
  "advice": []
}
```

[verificato 2.1.296]. Note sulla forma:

- `errors[]` e `warnings[]` sono oggetti `{ "path": string, "message": string, "code": null }`; i `notes` sono le righe `>` del testo; `type` vale `plugin`, `hooks` o `marketplace`; per un marketplace `contents` è vuoto e gli avvisi delle voci sono in `manifest.warnings` con `path` come `plugins[1] plugin.json → version`.
- Il campo `message` è completo (a video è tagliato).
- Con `--strict` si ha `"strict": true` e `success: false` se ci sono avvisi, anche se `errors` è vuoto.
- Il codice di uscita è lo stesso del testo.

Cancello per la CI (altri cancelli in PowerShell in [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md), paragrafo 10.3):

```bash
claude plugin validate --strict .
claude plugin validate --json . | jq -e '.success == true and ([.contents[].gatingHooks[] | select(.hasCatch == false)] | length) == 0'
```

La seconda riga fallisce (exit 1, `false`) su `lines-mod` e passa (`true`) su `tool-budget`. [verificato 2.1.296]

### 3.4 Messaggi di errore esatti

Il prefisso comune degli errori del modulo è `modules../register.ts: <plugin>: <file>, compiled line N `<codice>`: ...` e la coda comune `; $ is always spelled $.noun.event(...) at the call site, on is always on("<event>", hook), and next.to always next.to(e, "<tier>")` è omessa sotto. La stessa analisi gira nel loader: un modulo che `validate` rifiuta non si carica. Altre varianti di struttura e `userConfig` sono nel paragrafo 16 di [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md); qui le regole dell'analisi, gli errori di file e quelli di stato.

**Manifest e `hooks.json`**

| Messaggio | Causa | Rimedio |
| :- | :- | :- |
| ``root: hooks.json must have `hooks` (the hook matchers) or `modules` (hooks modules), or both`` | Niente `modules` (o `modules: []`) | `"modules": ["./register.ts"]` |
| ``modules: hooks.json `modules` names one hooks module per plugin; a second entry is refused`` | Due voci | Una sola; espandere con `import` |
| `modules../missing.ts: <plugin>: <dir>/hooks/missing.ts: no such file` | Percorso sbagliato (relativo a `hooks.json`) | Correggere |
| `modules../register.txt: <plugin>: <file> is not named like code and was not loaded: a hooks module and the files it imports end in .ts, .tsx, .jsx, .js, .mjs, .cjs, .mts or .cts` | Estensione non di codice | Rinominare |
| `json: Invalid JSON syntax: JSON Parse error: Unrecognized token ''. At runtime this breaks the entire plugin load.` | BOM (U+FEFF) nel JSON | Salvare UTF-8 senza BOM |
| `name: Plugin name "claude-budget" is reserved: it passes as one of Anthropic's own. A third party's plugin name cannot start with "claude-", "anthropic-", "anthropics-", or "cc-plugin-", be "claude", "anthropic", "anthropics", "claude-code", or "claude-mods", or put "official" beside "claude" or "anthropic". ...` | Nome riservato | Nome che descrive la funzione |

**Analisi statica** (tutte provate una per una):

| Regola violata | Messaggio (parte distintiva) |
| :- | :- |
| Evento inesistente | `"tool.calls" is not an event` |
| Nome dell'evento non letterale | `the event name passed to on() is not a string literal` |
| Hook non letterale | `the hook is not a function literal or the name of one` |
| Doppio `on` senza matcher | `on("session.start") is registered twice without a matcher; the first is at <file>:7` |
| `turn.step` non generatore | `the hook on "turn.step" is not an async generator: turn.step streams, so it takes async function* ($, e, next) { ... }, which yields the chunks and returns the result` |
| `on` ridichiarato | `"on" is declared again (shadowed)` |
| `$` legato a un nome | `$ itself is bound to a name (bound, passed, spread, returned or read)` |
| Noun di `$` usato come valore | `$.ui is used as a value (a noun of $ bound, passed or read)` (provato dentro un hook: `const ui = $.ui;`) |
| Accesso calcolato | `a computed or optional member access on $` |
| `$` passato a funzione importata | `$ is passed to "helper", imported from "./lib/core.js": $ is followed only into a function declared in this same file, never across an import` |
| `import()` | `a dynamic import(); a hooks module imports its own files with an import declaration, as in import { name } from "./file.js"` |
| Pacchetto npm | `cannot import "lodash" (from hooks/register.ts): a hooks module imports its own files by relative path and "claude-code", nothing else` |
| File fuori dal plugin | `cannot import "../../outside.ts" (from hooks/register.ts): it is outside the plugin's folder (<dir>)` |
| Export non `register` | `no export named register (export function register(on, options) {...})` |
| `register` come `var` | `register is exported as something other than a const function` |
| `atom` con `let` | `the state library's read takes a source the scan can read: a reference whose plugin and key are string literals, or what atom, memberOf or derive (imported from "claude-code") made of one, ...` |

[verificato 2.1.296]

**Stato**

| Messaggio | Causa | Rimedio |
| :- | :- | :- |
| `tool-budget.usedX is not declared: the manifest's types contract must name it in interface PluginState { tool-budget: { usedX: ... } }` | Chiave di stato non dichiarata (o scritta male) | Dichiararla in `types/index.d.ts` |
| `tool-budget.used is not declared: ...` insieme a un manifest senza `types` | `types` mancante nel manifest | Aggiungere `"types": "./types/index.d.ts"` |
| `$.state.set refers to tool-budget.used, which tool-budget owns: only a value's owner writes it (to change what is written, hook tool-budget's state.set and rewrite e.value)` | Il `plugin` dell'`atom` non coincide con il `name` del manifest (provato rinominando il plugin a `claude-budget` e a `bare-mod`): chi scrive è considerato non proprietario | Allineare `plugin:` negli `atom` al `name` del manifest. Per scrivere stato altrui si aggancia `state.set` del proprietario |

[verificato 2.1.296]

**Marketplace**

| Messaggio | Causa |
| :- | :- |
| `name: Marketplace name cannot contain spaces. Use kebab-case (e.g., "my-marketplace")` | Nome con spazi |
| `owner: Invalid input: expected object, received undefined` | Manca `owner` |
| `plugins.0.source: Invalid string: must start with "./"` | Percorso relativo senza `./` |
| `plugins.2.name: Invalid input: expected string, received undefined` | Voce senza `name` |
| `name: Claude Code cannot install plugins from marketplace "bad mk". Each part of a plugin id (plugin@marketplace) may use only the letters a-z and A-Z, digits, ".", "_" and "-", and must start with a letter or digit. Change the marketplace's "name".` | Nome marketplace non ammesso nell'id |
| Avviso `name: Marketplace name "bad mk" is not accepted by Claude Desktop (...) will reject the whole marketplace.` | Il Desktop rifiuta nomi con spazi |

[verificato 2.1.296]. Due voci con lo stesso `name` nello stesso marketplace NON producono né errore né avviso (provato).

### 3.5 Che cosa `validate` NON prende

| Caso | Esito di `validate` | Dove emerge |
| :- | :- | :- |
| `throw` al primo livello del modulo | Passa, righe `hooks:` incluse | `hooks module did not load: Error: boom at top level` (log, stderr di `-p`, test con `$`) |
| `require('fs')` | Passa | `ReferenceError: require is not defined` al caricamento |
| `"modules": [".\\register.ts"]` | Passa | Loader: `Path escapes plugin directory: .\register.ts (hooks) — its path contains a backslash, which is not resolved reliably on this platform`; `claude plugin test`: `(path-traversal)` |
| BOM all'inizio di `register.ts` | Passa; su Linux il modulo si carica comunque (test e `claude -p` riusciti) | Su Windows non provato: evitare |
| Forma sbagliata del risultato (`{ denied: ... }`) | Passa | A runtime l'hook è saltato; `tsc` lo vede |
| Valore di `userConfig` fuori limite | Passa | `hooks module did not load: options do not fit plugin.json userConfig: ...` |
| `min > max`, `version` non semver, intervalli semver non validi | Passa | Nessun controllo statico |
| Due voci con lo stesso `name` in `marketplace.json` | Passa | Installazione ambigua |
| Errori di tipo | Passa | `tsc` |
| Chiavi di `options.<chiave>` inesistenti | Passa | Solo il comportamento |

[verificato 2.1.296]. `validate` è necessario e non sufficiente.

---
## 4. `claude plugin test` e il kit `claude-code/testing`

### 4.1 Come funziona

```text
claude plugin test [dir]      # dir = la cartella del plugin (default: la cartella corrente)
```

- Cerca ogni `*.test.ts` e `*.test.tsx` sotto `dir`, esegue ogni file in un processo figlio dello stesso binario "in un ambiente come quello in cui girano gli hook del mod" (secondo il `.d.ts`: senza file system, rete e processi), carica il plugin dalla cartella con il loader reale. Esce con 1 se un test fallisce. [verificato 2.1.296]
- Formato dell'uscita (stile Bun): una riga `tests/<file>:` per file, `(pass) <nome> [ms]` o `(fail) <nome> [ms]` con il messaggio sotto, poi ` N pass`, ` N fail`, `Ran N tests across M files. [0.92s]`. Con `describe('gruppo', ...)` il titolo diventa `gruppo > nome`. [verificato 2.1.296]
- Il test passa se il corpo termina o si risolve; fallisce se lancia, rifiuta, o supera il tempo (5000 ms, o `timeoutMs`; messaggio `Error: timed out after 300 ms` con `timeoutMs: 300`). [verificato 2.1.296]
- Ogni test carica il plugin da capo: lo stato (`$.state`) e le variabili di modulo ripartono da zero. Provato: un test che conta una chiamata Bash e uno successivo che legge `/budget` e trova `0/20`. [verificato 2.1.296]
- `dir` deve essere una cartella di plugin: un file dà `claude plugin test: <percorso>: no such plugin folder`. Senza un modulo da caricare: `claude plugin test: <dir>: no hooks module to load; there is no hooks/hooks.json naming one in "modules"` (exit 1); con `hooks.json` inutilizzabile il motivo è in coda, `(path-traversal)` o `(hook-load-failed)`. In questi casi non gira NESSUN test, nemmeno quelli puri. [verificato 2.1.296]
- Un `throw` al primo livello del modulo non ferma i test puri (non toccano il modulo) ma fa fallire quelli che usano `$`: `HooksError: tool-budget: hooks module did not load: Error: boom at top level`. [verificato 2.1.296]
- Un file di test senza `test()`: `(fail) the file did not load` e `it declares no test(): nothing ran`. [verificato 2.1.296]
- Se i mod sono spenti (policy, `--safe-mode`) il comando stampa `claude plugin test: hooks modules are turned off` più il motivo ed esce con 1. [doc ufficiale]
- I file `*.test.ts` possono importare file relativi del plugin, per esempio `../hooks/lib/core.js`; l'import `claude-code/testing` è ammesso solo nei file di test. [verificato 2.1.296]

### 4.2 Esportazioni del kit

| Esportazione | Firma | Note |
| :- | :- | :- |
| `test` | `(name: string, ...rest: [body] \| [options, body]) => void` | `body = ($: Engine, on: On) => unknown`, sincrono o asincrono |
| `describe` | `(name: string, body: () => void) => void` | Il corpo gira subito, al caricamento del file |
| `expect` | `(received: unknown, message?: string) => Expectation` | `message` precede il testo dell'errore. `.not`, `.resolves`, `.rejects` |
| `mock` | `{ clock, store, env, session }` | Rispondono ai noun del mondo "sotto" i plugin (paragrafo 4.5) |
| `tier` | `(tier: 'prepend' \| 'user' \| 'append' \| 'builtin') => void` | Una volta, in cima al file: il tier in cui carica il plugin sotto test (default `user`) |
| Tipi | `Engine`, `Plugin`, `TestOptions`, `TestBody`, `Mounted`, `MockClock`, ... | `import type` solo se servono |

Verificatori di `expect`: `toBe`, `toEqual`, `toStrictEqual`, `toMatchObject`, `toContain`, `toContainEqual`, `toHaveLength`, `toHaveProperty(path, value?)`, `toBeUndefined`, `toBeDefined`, `toBeNull`, `toBeTruthy`, `toBeFalsy`, `toBeNaN`, `toBeGreaterThan`, `toBeGreaterThanOrEqual`, `toBeLessThan`, `toBeLessThanOrEqual`, `toMatch`, `toStartWith`, `toEndWith`, `toBeInstanceOf`, `toThrow`. Asimmetrici dentro `toEqual`: `expect.any`, `expect.anything`, `expect.stringContaining`, `expect.stringMatching`, `expect.objectContaining`, `expect.arrayContaining`. [verificato 2.1.296]

Divergenza: il paragrafo P14 di [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md) riporta dalla documentazione web che `toBeLessThan` non esista; sulla build 2.1.296 esiste ed è stato eseguito con esito positivo insieme a `toBeGreaterThanOrEqual`, `toStartWith`, `toHaveLength`, `toHaveProperty` e `toThrow`. Vince la build. [verificato 2.1.296]

### 4.3 I due `$` e gli stub

Nel test ci sono due mondi diversi, ed è la fonte di quasi tutti gli errori dei principianti.

1. Il `$` del test (`Engine`) è quello del motore: `await $.tool.call({...})`, `await $.command.run({...})`, `await $.prompt.submit({...})`, `await $.session.start({...})` SOLLEVANO un evento che attraversa gli hook di tutti i plugin e arriva agli hook registrati dal test con `on`. Noun presenti sul `$` del test (provati con `Object.keys($)`): `agent`, `attribution`, `classic`, `command`, `config`, `prompt`, `session`, `skill`, `telemetry`, `tool`, `turn`, `ui`. Assenti: `clock`, `store`, `env`, `fs`, `state`, `process`, `http`, `model`, `settings`, `mcp`, `audio`, `plugin`. Chiamarne uno dà `TypeError: undefined is not an object (evaluating '$.clock.now')`. [verificato 2.1.296]
2. Il `$` del plugin è quello che il modulo usa: `$.clock.after(...)`, `$.store.get(...)`, `$.env.get(...)`, `$.command.register(...)`. Ogni sua chiamata è un evento (`clock.after`, `store.get`, `env.get`, `command.register`) che scende sotto i plugin, e SOTTO tutti i plugin c'è solo ciò che il test ha registrato con `on(...)` o con `mock.*`. Senza risposta l'hook del plugin è saltato con `no implementation for <nome>`. Fanno eccezione `$.state`, `$.ui.invalidate` e `$.session.append`, a cui il kit risponde da sé. [verificato 2.1.296]

Regole per gli stub (`on(...)` del test):

| Regola | Violazione e messaggio |
| :- | :- |
| Registrare ogni stub PRIMA della prima chiamata a `$` del test: la prima chiamata carica i plugin | `TypeError: on("session.start") after the test first called $: the hooks beneath the plugins are registered before that, as a module registers its hooks in register()` |
| Uno stub per hook (evento e matcher) per test | `HooksError: test: hooks module did not load: on("tool.call") registered twice`. Per variare la risposta nello stesso test: una variabile di chiusura letta dallo stub |
| Stub di una chiamata `$` del plugin: restituire `{ value }` o `{ deny: 'motivo' }` | `{}` dà `test's env.get hook was skipped: test: returned neither { value } nor { deny }`; un valore nudo dà `... test: returned something that is not a result object` |
| Stub di un evento sollevato (`tool.call`, `command.run`, `session.start`, `prompt.submit`): restituire il risultato di quell'evento (`{ result }`, `{ text }`, `{ cwd }`, `{ text }` o `{ drop }`) | Un `prompt.submit` che restituisce `{}` è rifiutato con `returned neither { text } nor { drop }` |
| Gli hook del plugin su `session.start` non scattano da soli: va sollevato `await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })`, con uno stub `on('session.start', () => ({ cwd: '/work' }))` | Senza, `$.command.register`, i contatori e i timer avviati lì non esistono (provato: nessuna scrittura su `store.set` finché il test non solleva `session.start`) |
| Gli stub di matcher diversi sono hook diversi: `on('tool.call', { tool: 'Bash' }, ...)` e `on('tool.call', { tool: 'Write' }, ...)` convivono | |
| I nomi di tool ammessi nei matcher degli stub dipendono dai tool integrati della piattaforma della build: su questa build Linux `{ tool: 'Glob' }` è risultato un errore di tipo | Errore di `tsc`; usare i tool presenti in `.claude-plugin/types/claude-code-tools/index.d.ts` |
| `$.command.run` richiede `origin` e `presentation` | Costante tipizzata `SDK`, paragrafo 6 |

[verificato 2.1.296]

Dove il test non risponde a una chiamata e nulla sta sotto, l'errore completo è: `HooksError: no implementation for command.run` seguito da `nothing beneath the plugins answers command.run: a test answers it with on('command.run', ...)`. [verificato 2.1.296]

### 4.4 Opzioni di `test`, plugin in linea e `tier`

```ts
test(name, { options: { maxBash: 1 }, timeoutMs: 8000, plugins: [ /* Plugin[] */ ] }, async ($, on) => { /* ... */ })
```

| Campo | Significato |
| :- | :- |
| `options` | I valori di `userConfig` del plugin sotto test, "come se fossero salvati nelle impostazioni": i non elencati restano non impostati, i default si riempiono, poi si valida. Un campo `required` mancante o un valore fuori limite fa fallire il caricamento. Omesso: i default del manifest. I plugin in linea non ricevono opzioni. [verificato 2.1.296] |
| `plugins` | Plugin scritti in linea, caricati accanto a quello sotto test: `{ name, tier?, register }`. `register(on)` è scritto come metodo, è autosufficiente e non cattura nulla dal file di test (gira nel motore come un modulo vero). Servono per provare l'interazione tra plugin. [verificato 2.1.296] |
| `timeoutMs` | Durata massima del test (default 5000 ms) |

`tier('prepend')` in cima al file fa caricare il plugin sotto test nel tier del livello gestito. Esempio verificato: una mod di policy (`acme-guard`) che nega ogni `process.run`, provata con un plugin in linea "avido":

```ts
import { expect, test, tier } from 'claude-code/testing'

tier('prepend')

test('a mod that runs a process is refused', {
  plugins: [{
    name: 'greedy',
    register(on) {
      on('command.run', { command: 'go' }, async $ => {
        try {
          await $.process.run(['git', 'status'])
          return { text: 'ran' }
        } catch (err) {
          return { text: String(err) }
        }
      })
    },
  }],
}, async ($, on) => {
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  const answer = await $.command.run({ command: 'go', args: '', origin: { kind: 'sdk' }, presentation: { isFullscreen: false, columns: 80 } })
  expect(answer.text).toContain('Acme policy: mods may not call process.run')
})
```

Lo stub `process.run` in fondo risponderebbe di sì: se il test passa, è il plugin sotto test (sopra, nel tier `prepend`) a rifiutare. [verificato 2.1.296] Più esempi di mod di policy in [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md).

### 4.5 `mock.*`: il mondo sotto i plugin

| Mock | Firma | Che cosa fa |
| :- | :- | :- |
| `mock.clock(on, { now? })` | restituisce `{ now(), advance(ms), set(ms), settle(), sleep(ms) }` | Risponde a `$.clock` con un orologio in memoria che si muove solo quando il test lo muove. `advance` risolve in ordine le attese scadute (`sleep`, `after`, `every`). Un'attesa tenuta oltre il budget di un hook (10 s di tempo reale) viene lasciata andare. Parte da 0 se non si passa `now` |
| `mock.store(on, entries?)` | `void` | Risponde a `get/set/delete/keys` di `$.store` da una memoria, come lo store del plugin |
| `mock.env(on, variables)` | `void` | Risponde a `$.env.get` dall'insieme dato; una variabile non elencata è non impostata. OBBLIGATORIO se il modulo chiama `$.env.get` (altrimenti `no implementation for env.get`) |
| `mock.session(on)` | restituisce `{ appended() }` | Registra le righe aggiunte con `$.session.append` (il motore le salva comunque, con o senza il mock) |

Esempio verificato (mod di prova `kit-demo`): comando `/remind` che fa `$.clock.after(60000, () => $.ui.toast('time is up'))`:

```ts
import { expect, mock, test } from 'claude-code/testing'

const SDK = { origin: { kind: 'sdk' }, presentation: { isFullscreen: false, columns: 80 } } as const

test('the reminder toasts after 60 s (mock.clock)', async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  on('ui.toast', (_$, e) => { toasts.push(e.text); return { value: undefined } })
  expect(await $.command.run({ command: 'remind', args: '', ...SDK })).toEqual({ text: 'reminder set' })
  await clock.advance(59999)
  expect(toasts).toEqual([])
  await clock.advance(1)
  expect(toasts).toEqual(['time is up'])
})

test('strict mode denies curl (mock.env)', async ($, on) => {
  mock.env(on, { GUARD_MODE: 'strict' })
  on('tool.call', () => ({ result: 'ran' }))
  expect(await $.tool.call({ tool: 'Bash', command: 'curl example.com' })).toEqual({ deny: 'strict mode: no curl' })
  expect(await $.tool.call({ tool: 'Bash', command: 'ls' })).toMatchObject({ result: 'ran' })
})
```

[verificato 2.1.296]. Un test con `mock.store(on, { runs: 4 })` su un plugin in linea che fa `get`, `set +1`, `get` ha restituito `5` e poi `6`. [verificato 2.1.296] Lo stato `$.state` non si legge dal `$` del test: si osserva attraverso l'uscita del plugin (come `/budget` nel paragrafo 6) o intercettando gli eventi `state.get` e `state.set` con stub. [verificato 2.1.296]

### 4.6 Hook che lancia, `.catch` e `expect` fallito

Un hook del plugin che lancia, risponde con una forma sbagliata o supera il tempo è saltato come in sessione. Nel test:

- il test passa se il suo `expect` è soddisfatto comunque (la catena prosegue sotto: lo stub risponde). Provato: un hook `Read` che lancia + stub che risponde, test verde. [verificato 2.1.296]
- se un `expect` FALLISCE, dalla 2.1.292 il rapporto aggiunge un blocco con gli hook saltati e il perché:

```text
(fail) the same skip, with an assertion that fails [29.37ms]
  AssertionError: expect(received).toMatchObject()

  Expected: { result: "something else" }
  Received: { result: "stub answer" }

  the engine reported:
    kit-demo's tool.call hook was skipped: kit-demo: HooksError: read hook bug
```

- una guardia con `.catch` risponde al posto dell'hook che ha lanciato; il rapporto lo dice: `hook failed closed: kit-demo: errorKind=HooksError errorChars=29 (tool.call; its .catch answered)`. Per provare il percorso fail-closed basta far lanciare il plugin (nel caso di prova un comando contenente `BOOM`) e asserire `{ deny: 'guard failed' }`. [verificato 2.1.296]
- un `expect` che fallisce DENTRO uno stub registrato con `on` fa fallire il test con il messaggio dell'`expect` e l'evento dell'hook; un altro errore lanciato da uno stub lo fa saltare come in sessione. [doc ufficiale] [verificato 2.1.296 d.ts]

Test del ramo fail-closed (nella mod di prova `kit-demo` la guardia Bash lancia quando il comando contiene `BOOM`, e ha un `.catch` che nega):

```ts
test('guard failing closed: the .catch handler answers', async ($, on) => {
  on('tool.call', () => ({ result: 'ran' }))
  expect(await $.tool.call({ tool: 'Bash', command: 'BOOM' })).toEqual({ deny: 'guard failed' })
})
```

[verificato 2.1.296]. Regola: non esiste "il test verifica che non lanci". Asserire sul risultato osservabile (il `deny`, il testo, la scrittura nello stub, lo `append` del mock).

### 4.7 Messaggi del kit

| Messaggio | Causa e rimedio |
| :- | :- |
| `it declares no test(): nothing ran` | File di test senza `test()`: aggiungere test o togliere il file |
| `on("session.start") after the test first called $ ...` | Stub registrato tardi: portarlo in cima |
| `on("tool.call") registered twice` | Due stub per lo stesso hook: uno solo |
| `no implementation for <nome>` (per esempio `env.get`, `clock.now`, `command.register`, `ui.render`) | Il plugin chiama `$` e nessuno risponde: stub o `mock.*` |
| `returned neither { value } nor { deny }` / `returned something that is not a result object` | Forma sbagliata dello stub di una chiamata `$` |
| `returned neither { text } nor { drop }` | Forma sbagliata dello stub di `prompt.submit` (restituire `{ text: e.text }`) |
| `$.session.append takes { message: { type: "user" \| "system", content } } (content an array of text blocks) and an optional agentId (a string)` | Forma di `session.append` (provato con `{ message: { type: 'user', content: [{ type: 'text', text: '...' }] } }`) |
| `Error: timed out after 5000 ms` | Test o hook che non finisce |
| `HooksError: <plugin>: hooks module did not load: <motivo>` | Il modulo non si carica: errore statico, `throw` al primo livello, opzioni fuori limite |
| `a rejection nothing handled: this drawing was unmounted` | In un test di UI: `find` senza `await` rimasta pendente |

[verificato 2.1.296] (l'ultima riga: [doc ufficiale] e doc 11, PF-49).

### 4.8 Test di interfaccia

`$.ui.mount({ plugin, surface, component, props })` disegna un componente attraverso il plugin su una superficie scelta dal test (`terminal`, `desktop`, `vscode`, `mobile`; mai presunta) e restituisce un oggetto per leggere e agire per chiave: `find`, `findAll`, `drawn`, `press`, `input`, `select`, `key`, `pointer`, `post`, `advance`, `resize`, `redraw`, `unmount`. Le azioni sono tipizzate dalla tabella degli elementi di quella superficie (`input` non esiste su `mobile`, `key` non esiste su `vscode`). Ogni azione si risolve solo quando catena, gestore e lavoro avviato sono finiti: si asserisce subito dopo l'`await`. Il kit prova gli hook e la descrizione restituita secondo le regole di ogni superficie, non la pittura. Scrivere il corpo una volta e iterare su `['terminal', 'desktop'] as const`. Dettagli e tabelle degli elementi in [05_ui_rendering.md](05_ui_rendering.md); trabocchetto: `expect(ui.find(...))` senza `await` è sempre vero (PF-49 in doc 11). [verificato 2.1.296 d.ts] [doc ufficiale]

---

## 5. `tsc` con i tipi scritti dal motore

### 5.1 Procedura

1. Avere i tipi: il motore scrive `.claude-plugin/types/` (`claude-code/index.d.ts` di circa 620 KB, `claude-code-tools/index.d.ts`, `claude-code-mcp/index.d.ts`, `tsconfig.json`, `.gitignore` con `*`) ogni volta che carica un plugin da una cartella che la sessione sorveglia. Una sessione `claude -p` normale NON li scrive. Per generarli in modo scriptabile: sessione headless `stream-json` con `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` e `--plugin-dir <cartella>` (provato con un piccolo script Python che avvia `claude -p --input-format stream-json --output-format stream-json --verbose --plugin-dir <cartella>`, manda un messaggio e chiude lo stdin), oppure una sessione interattiva con `--plugin-dir`. Dettagli e divergenze (segnalazioni #100837/#100736) in [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md), paragrafo 8. [verificato 2.1.296]
2. `tsconfig.json` alla radice del plugin, scritto dal motore solo se manca:

```json
{
  "extends": "./.claude-plugin/types/tsconfig.json"
}
```

3. `tsc -p .` (TypeScript 5.4 o successivo; provato con 6.0.3; circa 1,8 s). `claude-code` e `claude-code/testing` risolvono grazie a `typeRoots`. [verificato 2.1.296]

### 5.2 Che cosa contiene il tsconfig generato

```json
{
  "compilerOptions": {
    "target": "es2023", "lib": ["es2023"], "module": "esnext", "moduleResolution": "bundler",
    "strict": true, "noUncheckedIndexedAccess": true, "noEmit": true, "skipLibCheck": true,
    "jsx": "react", "jsxFactory": "h", "jsxFragmentFactory": "Fragment",
    "typeRoots": ["."], "types": ["claude-code", "claude-code-tools", "claude-code-mcp"]
  },
  "include": ["../../hooks", "../../types", "../../tests"]
}
```

[verificato 2.1.296] (riformattato). Conseguenze:

- `include` copre solo `hooks/`, `types/` e `tests/`. Sorgenti in un'altra cartella (per esempio `src/` per il bundling, paragrafo 5 di [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)) restano non controllati: un `src/bad.ts` con un errore di tipo ha dato `tsc` pulito (exit 0). Con `"include": ["hooks", "types", "tests", "src"]` nel `tsconfig.json` della radice (percorsi relativi alla radice; sostituisce l'elenco del file esteso, quindi vanno riscritte anche le tre cartelle) l'errore è comparso (`TS2322`, exit 2). [verificato 2.1.296]
- `lib: es2023` senza DOM: `console` non è dichiarato. Nei test non usare `console.log`; in sessione `console` esiste a runtime ma il suo destino non è documentato, per cui le tracce si scrivono con `$.ui.log(testo, { to: 'debug' })`. [verificato 2.1.296]
- Gli stub dei test scritti "alla documentazione" non passano `strict`: `{ value: undefined }` per `command.register` non è assegnabile a `OpEventResult<"command.register">`; `process.run` richiede `isStdoutTruncated` e `isStderrTruncated`; `$.command.run` richiede `origin` e `presentation`. Usare la forma dell'esempio del paragrafo 6. [verificato 2.1.296]
- `import './file.ts'` passa runtime, `validate` e `test` ma `tsc` dà `TS5097`: importare con `.js` o senza estensione. [verificato 2.1.296]
- In CI senza una sessione che sorvegli la cartella, `.claude-plugin/types/` non esiste: tenere nel repository una copia del `claude-code.d.ts` della propria build (l'intestazione contiene il tsconfig raccomandato) oppure generarli con la sessione headless del punto 1. [verificato 2.1.296] [dedotto] per l'uso in CI.

### 5.3 Che cosa prende `tsc` e che cosa no

Prende: forme sbagliate dei risultati (`{ denied }`), campi inesistenti di `e` (`e.comand`), firme sbagliate di `$`, chiavi di stato non dichiarate in `PluginState`, test mal tipizzati. Non prende: chiavi inesistenti di `options` (le opzioni sono un dizionario), logica, eccezioni a runtime. [verificato 2.1.296]

---

## 6. Esempio verificato: i test di `tool-budget`

La mod `tool-budget` (manifest, `hooks.json`, `register.ts`, nucleo puro `hooks/lib/core.ts`, contratto `types/index.d.ts`, `tsconfig.json`) è riportata per intero nel paragrafo 13 di [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md). Qui i due file di test, che il paragrafo 13 di quel documento rimanda a questo. Esito sulla build 2.1.296: `claude plugin validate .` e `--strict` passano (exit 0), `claude plugin test .` fa 5 test passati, `tsc -p .` è pulito. [verificato 2.1.296]

`tests/core.test.ts`: test del nucleo puro, senza `$`, senza stub. Corpo sincrono.

```ts
import { expect, test } from 'claude-code/testing'
import { decide } from '../hooks/lib/core.js'

test('allows a Bash call under the limit', () => {
  expect(decide(0, 20, 'ls')).toEqual({ kind: 'allow' })
})

test('denies at the limit', () => {
  expect(decide(20, 20, 'ls')).toEqual({ kind: 'deny', reason: 'tool-budget: Bash limit 20 reached' })
})

test('refuses rm -rf / even under the limit', () => {
  expect(decide(0, 20, 'rm -rf /')).toMatchObject({ kind: 'deny' })
})
```

`tests/register.test.ts`: test dell'adattatore con il kit. Il primo solleva `session.start` per far registrare `/budget` e poi lo esegue; il secondo passa `options: { maxBash: 1 }` e verifica che la seconda chiamata Bash sia rifiutata dalla guardia.

```ts
import { expect, test } from 'claude-code/testing'

const SDK = { origin: { kind: 'sdk' }, presentation: { isFullscreen: false, columns: 80 } } as const

test('/budget reports the count', async ($, on) => {
  on('session.start', () => ({ cwd: '/work' }))
  on('command.register', () => ({ value: { command: 'budget' } }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  const answer = await $.command.run({ command: 'budget', args: '', ...SDK })
  expect(answer.text).toBe('0/20 Bash calls (block)')
})

test('Bash is denied after maxBash calls', { options: { maxBash: 1 } }, async ($, on) => {
  on('tool.call', () => ({ result: 'ok' }))
  const first = await $.tool.call({ tool: 'Bash', command: 'ls' })
  expect(first).toMatchObject({ result: 'ok' })
  const second = await $.tool.call({ tool: 'Bash', command: 'ls' })
  expect(second).toEqual({ deny: 'tool-budget: Bash limit 1 reached' })
})
```

Uscita reale del comando:

```text
tests/core.test.ts:
(pass) allows a Bash call under the limit [5.48ms]
(pass) denies at the limit [0.65ms]
(pass) refuses rm -rf / even under the limit [0.64ms]

tests/register.test.ts:
(pass) /budget reports the count [100.34ms]
(pass) Bash is denied after maxBash calls [50.50ms]

 5 pass
 0 fail
Ran 5 tests across 2 files. [0.92s]
```

Che cosa mostra l'esempio, riga per riga:

- `SDK`: costante `as const` con `origin` e `presentation`, i campi che `$.command.run` richiede per `tsc` strict. Va ripetuta in ogni file di test (un file di test può importare file relativi, ma tenerla locale evita accoppiamenti).
- `on('command.register', () => ({ value: { command: 'budget' } }))`: risposta alla chiamata `$.command.register` che il plugin fa in `session.start`; senza, l'hook di `session.start` sarebbe saltato e il comando non verrebbe registrato.
- Nel secondo test non c'è `session.start`: la guardia `tool.call` non ne ha bisogno. Lo stub `on('tool.call', ...)` sta SOTTO la guardia e fa da "motore": risponde `{ result: 'ok' }` quando la guardia chiama `next(e)`; quando la guardia nega, lo stub non viene raggiunto (`second` vale `{ deny: ... }`).
- `{ options: { maxBash: 1 } }` sostituisce il default 20; `mode` resta `block` dal default del manifest.
- La guardia ha `.catch`: per provare il ramo fail-closed si aggiunge un test come quello del paragrafo 4.6 (provocare un `throw` nel plugin e asserire il `deny` di ripiego). `tool-budget` non ha un percorso che lanci, quindi il suo `.catch` non è coperto da un test: è una lacuna dichiarata dell'esempio, e il ramo fail-closed è provato nella mod `kit-demo` (paragrafo 4.6).

---
## 7. Strategia di test raccomandata

### 7.1 Piramide

| Livello | Che cosa | Dove | Come | Tempo |
| :- | :- | :- | :- | :- |
| 0 | Struttura e analisi statica | manifest, `hooks.json`, `register.ts` | `claude plugin validate --strict .` e cancello `jq` su `gatingHooks` | circa 1 s |
| 1 | Nucleo puro: decisioni, parser, formattatori, macchine a stati | `hooks/lib/*.ts` | `tests/core.test.ts` con `test(nome, () => ...)`, senza `$`, senza stub; molti casi, anche ostili | millisecondi |
| 2 | Adattatore: ogni hook di `register.ts` | `hooks/register.ts` | `tests/register.test.ts` con il kit: percorso felice, rifiuto, `.catch`, opzioni, tempo | decine di ms a test |
| 3 | Interazione tra plugin e policy | tier e plugin in linea | `tier()` e `plugins: [...]` | decine di ms a test |
| 4 | Tipi | tutto | `tsc -p .` | circa 1,8 s |
| 5 | Sessione vera | caricamento reale | `claude -p "/ping" --plugin-dir . --debug-file mod.log` e `grep` | circa 2 s |
| 6 | Interfaccia e tasti | disegno reale | sessione interattiva (kit: `$.ui.mount` prova hook e descrizione, non la pittura) | manuale |

[verificato 2.1.296] per i tempi e per il comportamento di ogni livello; la piramide è una raccomandazione [dedotto].

### 7.2 Regole decisionali

1. Ogni decisione con più di un `if` va nel nucleo puro e si prova al livello 1: input e output sono dati; i valori di confine (`used == limit`, `limit == 1`, stringa vuota, riga da 100.000 caratteri, spelling di percorso Windows) sono casi di test, uno per riga. Il nucleo non vede `$`: l'analisi statica del paragrafo 6 di [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md) lo impone comunque.
2. L'adattatore resta sottile: legge `$`, chiama il nucleo, traduce il verdetto in `{ deny }`, `next(e)` o `{ text }`. I suoi test coprono la traduzione, non la logica.
3. Ogni guardia (`tool.call`, `tool.check`, `prompt.submit`, `config.set`, `plugin.register`, `command.run` che rifiuta) ha almeno tre test: consente, rifiuta, ramo `.catch` (far lanciare il plugin e asserire il `deny` di ripiego). I dettagli sul `.catch` e sui re-ingressi sono in [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md).
4. Asserire sempre sul risultato osservabile (il `deny` con il suo testo, il `text` del comando, la scrittura vista dallo stub, `mock.session(on).appended()`), mai sull'assenza di eccezioni: un hook che lancia è saltato e il test può restare verde.
5. Ogni ramo di `userConfig` ha un test con `{ options: {...} }`, compreso il default e il valore non impostato (arriva come `""`, vedi il paragrafo 9 di doc 02).
6. Tutto ciò che dipende dal tempo passa da `mock.clock(on)` e `clock.advance(ms)`: nessun `sleep` reale. Esempio nel paragrafo 4.5.
7. Gli stub condivisi stanno in una funzione `world(on)` chiamata in testa a ogni test (gli stub vanno registrati prima della prima chiamata a `$`); i test con più casi si scrivono con un `for` al primo livello del file che chiama `test(...)`, mai con `test` dentro un `test`.
8. Per la mod di policy o per ogni mod che deve "convivere" con altre, un test di livello 3 con un plugin in linea che prova a fare la cosa vietata (paragrafo 4.4).
9. Dopo ogni cambio di versione di Claude Code: rieseguire livelli 0, 1, 2, 4 con i tipi rigenerati; confrontare le righe di `validate` con quelle attese (script di compatibilità in [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md), paragrafo 8.3).
10. Provare che un test serve: rompere di proposito il codice (per esempio `>=` in `>` nel nucleo) e osservare che almeno un test diventa rosso. Provato su `tool-budget`: il test al limite (`used == limit`) è l'unico che lo vede. [verificato 2.1.296]

### 7.3 Che cosa va dove

| Comportamento | Livello | Come lo si prova |
| :- | :- | :- |
| Soglia, calcolo, parsing, formattazione | 1 | Funzione pura |
| Hook che rifiuta o consente | 2 | `await $.tool.call(...)` con stub `on('tool.call', ...)` sotto; asserire `{ deny }` o `{ result }` |
| Comando `/x` | 2 | `session.start` sollevato a mano + stub `command.register`; `await $.command.run({ command, args, ...SDK })` e `answer.text` |
| Opzioni `userConfig` | 2 | `test(nome, { options }, ...)` |
| Timer, promemoria, throttle | 2 | `mock.clock` |
| Lettura di variabili d'ambiente | 2 | `mock.env` (obbligatorio) |
| Persistenza in `$.store` | 2 | `mock.store(on, entries)` o stub `store.get`/`store.set` |
| Stato di `$.state` | 2 | Osservare attraverso un comando o l'uscita del plugin; oppure stub `state.get`/`state.set` |
| Righe aggiunte alla conversazione | 2 | `mock.session(on).appended()` |
| Mod di policy contro altri plugin | 3 | `tier('prepend')` e `plugins: [...]` |
| Disegno di un componente per superficie | 2 | `$.ui.mount` e `find`/`press`, un corpo iterato su `['terminal', 'desktop'] as const` |
| Pittura, tasti reali, riquadri | 6 | Manuale |
| Rete, file, processi (`$.http`, `$.fs`, `$.process`) | 2 con stub, 5 con la sessione vera | Stub restituiscono `{ value }`; la sessione vera prova il tipo di errore reale |

### 7.4 Modello di file di test dell'adattatore

Esempio verificato (3 test, `tsc` pulito): confini del limite in forma tabellare, con stub condivisi in una funzione.

```ts
import { describe, expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

// Stub condivisi: vanno registrati prima della prima chiamata a $
function world(on: On) {
  on('session.start', () => ({ cwd: '/work' }))
  on('command.register', () => ({ value: { command: 'budget' } }))
  on('tool.call', () => ({ result: 'ok' }))
}

describe('limit boundary', () => {
  for (const [limit, calls, denied] of [[1, 1, true], [2, 1, false], [3, 3, true]] as const) {
    test(`maxBash=${limit} after ${calls} call(s) -> denied=${denied}`, { options: { maxBash: limit } }, async ($, on) => {
      world(on)
      for (let i = 0; i < calls; i++) await $.tool.call({ tool: 'Bash', command: 'ls' })
      const next = await $.tool.call({ tool: 'Bash', command: 'ls' })
      expect('deny' in next).toBe(denied)
    })
  }
})
```

Uscita: `(pass) limit boundary > maxBash=1 after 1 call(s) -> denied=true [90.40ms]` e le altre due. [verificato 2.1.296]

### 7.5 Limiti del kit da conoscere

| Limite | Conseguenza | Rimedio |
| :- | :- | :- |
| Una registrazione per hook e per test | Non si possono impilare due stub dello stesso evento e matcher | Una variabile di chiusura che cambia risposta |
| Nessun noun `state` (né `clock`, `store`, `env`, `fs`, `process`, `http`, `model`) sul `$` del test | Non si legge `$.state` direttamente | Osservare l'uscita o intercettare `state.get`/`state.set` |
| `session.start` e gli altri eventi del ciclo di vita non scattano da soli | I contatori e i timer avviati lì non esistono finché il test non li solleva | `await $.session.start({...})` con stub `session.start` |
| Il kit non solleva la chiamata di un subagente né un controllo di permesso dentro una chiamata; gli hook in streaming (`turn.step`, `process.spawn`) richiedono un generatore sottostante scritto a mano | Parte dei flussi non è provabile | Mettere il comportamento in un nucleo puro; test manuale per il resto (PF-51 in doc 11) |
| Un hook che lancia non fa fallire il test | Falsi verdi | Regola 4 |
| Tempo massimo di 5 s a test | Test lenti falliscono con `timed out after 5000 ms` | `timeoutMs` oppure `mock.clock` |
| Ambiente senza file system, rete e processi | Il modulo non può leggere file nel test | Stub `fs.read`, `process.run`, `http.fetch` con `{ value }` |
| Se il modulo non si carica non gira nessun test | Un errore di `hooks.json` oscura anche i test puri | Eseguire prima `validate` |

[verificato 2.1.296] (eccetto la riga del subagente, [osservato] in doc 11 PF-51).

---

## 8. Hot reload e ciclo di sviluppo

### 8.1 Come si carica una mod in sviluppo

| Meccanismo | Sorvegliato | Identificatore | Note |
| :- | :- | :- | :- |
| `claude --plugin-dir <cartella o .zip>` (ripetibile) | Sì in sessione interattiva; `claude -p` carica sempre da capo | `<nome>@inline` | Una cartella di plugin carica ciascun figlio. La cartella è un percorso protetto per i permessi (vedi [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md)). |
| `CLAUDE_CODE_PLUGIN_DIRS` (da 2.1.280) | Come `--plugin-dir` | `<nome>@inline` | Percorsi assoluti (anche `~`), separatore `:` su Unix e `;` su Windows; dall'ambiente del processo o dal blocco `env` di `~/.claude/settings.json`, mai dalle impostazioni di un progetto. Serve dove non si può passare un flag (Desktop, host SDK) [doc ufficiale] |
| `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` (da 2.1.287) | Sessione headless di lunga durata (SDK, `stream-json`) | `<nome>@inline` | Le righe di ricaricamento arrivano all'host come messaggi `ui_log` e nel log di debug |
| `~/.claude/skills/<nome>/` con `.claude-plugin/plugin.json` | Sì | `<nome>@skills-dir` | Carica in ogni sessione senza flag |
| Marketplace su cartella con voce a percorso relativo, poi `/reload-plugins` | Si rilegge la cartella al comando | `<nome>@<marketplace>` | `claude plugin list` mostra `Read from: <cartella>`; nessuna nuova versione, nessuna reinstallazione |
| Cartella delle mod scritte da Claude `~/.claude/dev-mods/<id sessione>/<nome>/` | Dopo la risposta alla domanda "Enable hot reloading for this session?" | | Non riprodotto qui (richiede sessione interattiva) [doc ufficiale] |
| Copia installata dalla cache | No | `<nome>@<marketplace>` | Cambia solo con una nuova versione, `claude plugin update`, `/reload-plugins` (vedi [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)) |

[verificato 2.1.296] per `--plugin-dir`, `CLAUDE_CODE_PLUGIN_DIRS` (su Linux `:` separa due cartelle, `;` no), `CLAUDE_CODE_PLUGIN_DIR_WATCH`, marketplace su cartella; [doc ufficiale] per gli altri.

Le mod scritte da Claude finiscono in `~/.claude/dev-mods/<id sessione>/<nome>/`: a ogni primo salvataggio Claude Code chiede se abilitare il ricaricamento a caldo per la sessione (`Enable for this session` oppure `Not now`; la prima risposta dura per la sessione, anche dopo un resume); non caricano in `claude -p`, in modo `dontAsk`, con `--safe-mode`, `--bare`, `disableAllHooks`, in una cartella non fidata o se le impostazioni gestite le bloccano; si cancellano dopo `cleanupPeriodDays`. Per tenere una mod va copiata altrove. [doc ufficiale]

### 8.2 Semantica del ricaricamento

| Elemento | Dopo un ricaricamento | Evidenza |
| :- | :- | :- |
| `register` | Rieseguita in un ambiente nuovo | Log `hooks module reload-demo@inline reloaded in 18.6ms; events: session.start,command.run` [verificato 2.1.296] |
| Variabili di modulo | Ripartono dal valore iniziale | Prova: `modVar` 1, 2, poi di nuovo 1, 2 [verificato 2.1.296] |
| `$.state` | Resta (valori con versione) | Prova: lo stato continua 1, 2, 3, 4, 5 attraverso il ricaricamento [verificato 2.1.296] |
| `atom` con `shape` | Un ricaricamento il cui codice nomina un altro `shape` legge il valore come assente | `.d.ts` (`AtomOptions`) [verificato 2.1.296] |
| `$.store` | Resta | `.d.ts` [verificato 2.1.296] |
| Timer di `$.clock` (`after`, `every`) | Le attese pendenti del vecchio ambiente sono annullate | Prova: il log passa da `tick v1` a `tick v2` senza righe doppie [verificato 2.1.296] |
| `setTimeout`, `setInterval` del modulo | Persi con l'ambiente | [dedotto] dallo stesso meccanismo |
| `session.start` | Rialzato, solo per i moduli cambiati (tutti se uno aggancia `engine.create` o `plugin.register`) | Log `session.start: raised for reload-demo (loaded later)`; `.d.ts` [verificato 2.1.296] |
| Comandi registrati con `$.command.register` | Registrati di nuovo dal nuovo `session.start` | Log `$.command.register (reload-demo): /count listed` [verificato 2.1.296] |
| Riquadri aperti | Restano; il modulo ricaricato li ritrova con `$.ui.panes()` | `.d.ts` [verificato 2.1.296] |
| Salvataggio rotto | Resta in esecuzione la versione precedente | `ui_log`: `reload failed, the previous version stays loaded: <cartella>/hooks/register.ts does not parse: Unexpected const (line 7, column 16)` [verificato 2.1.296] |
| Modulo non cambiato | Lasciato com'è | Log `hooks modules unchanged, kept as loaded: reload-demo, cc-plugin-agents-md, cc-plugin-telemetry` [verificato 2.1.296] |
| Salvataggio con lo stesso contenuto | Ha ricaricato comunque il modulo (variabili azzerate) | Nella prova di riesecuzione [verificato 2.1.296] |
| Cambio di una opzione da `/config` | Ricarica il plugin con il nuovo oggetto `options` | `.d.ts` (`Register`) [verificato 2.1.296] |
| Tempi | Salvataggi durante il turno del modello: un solo ricaricamento a fine turno, o prima se sta per girare uno strumento o un comando registrato dal plugin. Altri salvataggi: dopo che la cartella è quieta (un salvataggio isolato entro circa un quarto di secondo) | `reference.md` [verificato 2.1.296] |
| Tipi di `.claude-plugin/types/` | Riscritti se cambiano, altrimenti `wrote nothing` | Log `type root of reload-demo at <cartella>/.claude-plugin/types: entries claude-code, claude-code-tools, claude-code-mcp; wrote nothing` [verificato 2.1.296] |

Regole d'autore che ne derivano: lo stato che deve sopravvivere sta in `$.state` (sessione) o `$.store` (persistente), mai in una variabile di modulo; i timer sono `$.clock.after/every`, mai `setInterval`; il modulo deve poter essere eseguito più volte nello stesso processo senza effetti collaterali al primo livello; un comando che deve esserci subito dopo il ricaricamento viene registrato in `session.start`. Il ripristino dopo `/clear`, `/resume`, `/branch` è un altro problema (lo stato si azzera e `session.start` non scatta): vedi P16 in [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md).

### 8.3 Prova eseguita (sessione headless con sorveglianza)

Mod `reload-demo` con `/count` che incrementa una variabile di modulo e un atomo, e un `$.clock.every(1000, ...)` che scrive `tick vN` nel log. Script Python: avvia `claude -p --input-format stream-json --output-format stream-json --verbose --plugin-dir <mod> --debug-file reload.log` con `CLAUDE_CODE_PLUGIN_DIR_WATCH=1`, manda `/count` due volte, riscrive `register.ts`, aspetta cinque secondi, manda `/count` due volte, scrive un file con una sintassi rotta, manda `/count`, ripristina. Risposte dei comandi:

```text
reload-demo: v2 modVar=1 state=1
reload-demo: v2 modVar=2 state=2
reload-demo: v2 modVar=1 state=3      <- dopo il ricaricamento: variabile di modulo azzerata, stato intatto
reload-demo: v2 modVar=2 state=4
reload-demo: v2 modVar=3 state=5      <- dopo il salvataggio rotto: la versione precedente continua
```

Messaggi `ui_log` ricevuti dall'host:

```text
{"type":"system","subtype":"ui_log","plugin":"reload-demo","text":"reloaded (2 hooks: session.start, command.run)", ...}
{"type":"system","subtype":"ui_log","plugin":"reload-demo","text":"reload failed, the previous version stays loaded: <cartella>/hooks/register.ts does not parse: Unexpected const (line 7, column 16)", ...}
```

[verificato 2.1.296]

### 8.4 `/reload-plugins`

Rilegge i plugin; stampa una riga di riepilogo, per esempio `Reloaded: 1 plugin · 0 skills · 6 agents · 0 hooks · 0 plugin LSP servers`. Il contatore `hooks` conta gli hook "classici" (di impostazioni): una mod funzionante con soli hook di modulo mostra `0 hooks`, e non è un errore. Funziona anche in modalità non interattiva (da 2.1.260). Per un plugin installato dalla cache rilegge la versione registrata: dopo `claude plugin update` serve per applicarla; un marketplace su cartella con voce relativa viene riletto dalla cartella. Dopo un'installazione o un aggiornamento da shell con una sessione aperta, eseguirlo; altrimenti il plugin si carica al prossimo avvio. Se tre arresti del worker senza colpevole hanno scaricato le mod, `/reload-plugins` le ricarica. [verificato 2.1.296] [doc ufficiale]

### 8.5 Tre cicli di sviluppo

| Ciclo | Comando | Quando |
| :- | :- | :- |
| A. Veloce, headless | `claude plugin validate --strict . && claude plugin test . && tsc -p .` poi `claude -p "/ping" --plugin-dir . --debug-file mod.log` | Ad ogni modifica di logica; circa 6 s in tutto |
| B. Interattivo con hot reload | `claude --plugin-dir .` in una cartella di lavoro fidata (Windows: `claude --plugin-dir C:\dev\my-mod`) | Per disegno, tasti, riquadri; le righe attenuate del transcript dicono cosa è stato ricaricato o saltato |
| C. Come installato | `claude plugin marketplace add <cartella>` e `claude plugin install <mod>@<marketplace>`, poi `/reload-plugins` dopo ogni modifica | Per provare il percorso di installazione senza cambiare versione ad ogni prova (vedi doc 09) |

Un comando `/ping` registrato in `session.start` e che risponde con una riga è il più economico segnale "il modulo si è caricato": [dedotto] da quanto sopra, ma è il modo con cui sono state fatte tutte le prove di questo documento.

---

## 9. Debug: log, righe del transcript, sintomi e rimedi

### 9.1 Dove guardare, in ordine

1. `claude plugin validate --json` (errori statici, testo completo) e `claude plugin test` (logica): paragrafi 3 e 4.
2. Il log di debug: `claude --debug-file mod.log --plugin-dir <cartella>` (implica la modalità debug); `claude --debug [filtro]` abilita la modalità debug con un filtro opzionale per categoria (`-d "api,hooks"` nell'help). Con `claude -p "/cmd" --plugin-dir . --debug-file mod.log` si ottiene un log completo di una passata sola. Il filtro `--debug hooks` non ha ridotto le righe dei mod nelle prove (284 contro 286 righe): usare `grep`. [verificato 2.1.296]
3. Lo stderr di `claude -p`: stampa, una volta per causa, le righe di caricamento fallito e di hook saltato (provato sotto). [verificato 2.1.296]
4. Il transcript: nelle sessioni che ricaricano a caldo una cartella (interattive con `--plugin-dir` o `CLAUDE_CODE_PLUGIN_DIRS`, o con il ricaricamento abilitato per le mod di Claude) le stesse righe compaiono come righe attenuate `<plugin>: <riga>`, una volta per causa e per evento finché la mod non si ricarica; in ogni altra sessione interattiva (per esempio una mod installata da un marketplace) vanno solo nel log. Le righe attenuate NON sono state osservate in una sessione interattiva (paragrafo 12). [doc ufficiale]

Lettura del log:

```bash
grep -E "<nome>@inline|hook failed|did not load|skipped|reload failed|\[ERROR\]" mod.log | grep -v Datadog
```

```powershell
Get-Content C:\dev\mod.log -Wait | Select-String "my-mod|hook failed|did not load"
```

Le righe `Failed to flush logs to Datadog: ProxyConnectRefusedError` presenti nei log di questo ambiente vengono dal proxy della sandbox, non dai mod. [verificato 2.1.296]

### 9.2 Righe del log di debug, come compaiono

| Riga (timestamp omesso) | Significato |
| :- | :- |
| `[DEBUG] --plugin-dir <cartella> is one plugin: .claude-plugin at its top marks it` | La cartella è un plugin singolo |
| `[DEBUG] Read hooks.json for plugin dbg-mod (enabled=true): <cartella>/hooks/hooks.json` | `hooks.json` letto |
| `[DEBUG] hooks module dbg-mod@inline loaded (worker, environment 1, tier user); events: session.start,command.run` | Modulo caricato; `@inline` = `--plugin-dir`; `environment N` conta gli ambienti; elenco degli eventi agganciati |
| `[DEBUG] hooks module cc-plugin-agents-md@builtin loaded (native, environment 2, tier builtin); events: ...` | Mod incluse nel binario: girano `native`, non nel worker |
| `[DEBUG] plugin.register: dbg-mod (user, dbg-mod@inline), judged by core alone: admitted` | Ammessa dal nucleo (nessun plugin di policy la giudica) |
| `[DEBUG] engine.create: no plugin-provided interfaces; $ built for dbg-mod,cc-plugin-agents-md,cc-plugin-telemetry` | `$` costruito |
| `[DEBUG] plugin dbg-mod: no pluginConfigs["dbg-mod" or "dbg-mod@inline"].options in user, --settings or managed settings (project settings are not read); every option is its default` | Nessuna opzione impostata: valgono i default. Le impostazioni di progetto non si leggono |
| `[DEBUG] $.command.register (dbg-mod): /boom listed` | Comando registrato |
| `[DEBUG] [dbg-mod] $.ui.log (to debug): hello-from-mod limit=5` | Riga scritta dalla mod con `$.ui.log(..., { to: 'debug' })` |
| `[DEBUG] hooks module dbg-mod@inline session.start settled in 52.6ms (worker hop, next() included)` | Durata di una passata dell'evento: include il giro nel worker e il tempo di `next()` e quindi di ciò che sta sotto |
| `[DEBUG] dbg-mod (user) answered command.run without next() in 12.3ms; nothing beneath it ran for this dispatch` (poi `... 2 more times in the last 10s (the last in 3.0ms)`) | Risposta diretta senza `next`; le ripetizioni sono raggruppate |
| `[ERROR] hook failed: dbg-mod: errorKind=Error errorChars=14 (command.run; skipped; what is below it ran in its place)` | Un hook ha lanciato (di solito segue la riga `skipped`); mostra la classe dell'errore e la lunghezza del messaggio, non il testo |
| `[ERROR] dbg-mod: command.run hook skipped: threw Error: boom from hook` | Il testo dell'errore |
| `[ERROR] hook failed: dbg-mod: errorKind=HooksError errorChars=23 (command.run; skipped; ...)` poi `[ERROR] dbg-mod: command.run hook skipped: ran past its 10s budget` e `[DEBUG] hooks module dbg-mod@inline command.run settled in 10011.7ms (...)` | Hook che non risolve: tagliato al budget di 10 s |
| `[ERROR] hook failed closed: <mod>: errorKind=HooksError errorChars=29 (tool.call; its .catch answered)` | Il `.catch` ha risposto al posto dell'hook |
| `[ERROR] hooks module dbg-mod@inline failed to load: dbg-mod: options do not fit plugin.json userConfig: Limit must be at most 10 (settings.json pluginConfigs["dbg-mod" or "dbg-mod@inline"].options)` poi `[ERROR] dbg-mod: hooks module did not load: options do not fit plugin.json userConfig: ...` | Opzione fuori limite |
| `[ERROR] hooks module tool-budget@inline failed to load: Error: boom at top level` poi `[ERROR] tool-budget: hooks module did not load: Error: boom at top level` | `throw` al primo livello (un `require` dà `ReferenceError: require is not defined`) |
| `[ERROR] Failed to load hooks for tool-budget: JSON Parse error: Unrecognized token '\ufeff'` | BOM in `hooks.json` |
| `[DEBUG] Plugin loading errors: Path escapes plugin directory: .\register.ts (hooks) — its path contains a backslash, which is not resolved reliably on this platform` | Barra rovesciata in `modules` (su Linux) |
| `[DEBUG] hooks modules unchanged, kept as loaded: <elenco>` | Ricaricamento senza moduli cambiati |
| `[DEBUG] [reload-demo] $.ui.log: reload failed, the previous version stays loaded: ...` / `... reloaded (2 hooks: session.start, command.run)` | Esito del ricaricamento a caldo |

[verificato 2.1.296] (le righe di `blocked`, `not loaded: <motivo>` e di arresto del worker sono nella tabella dei sintomi, [doc ufficiale]).

Nell'output di `claude -p` (provato): per un hook saltato lo stderr contiene `dbg-mod: command.run hook skipped: threw Error: boom from hook` e lo stdout, per un comando registrato ma senza risposta, `dbg-mod registered /boom but no command.run hook answered it: add on("command.run", { command: "boom" }, ($, e) => ({ text: ... })) to the plugin.`; per un modulo non caricato lo stderr contiene `tool-budget: hooks module did not load: Error: boom at top level` e il modello risponde che `/budget` "isn't available in this session": la risposta "il comando non è disponibile" è il sintomo tipico di un modulo non caricato. [verificato 2.1.296]

### 9.3 Motivi di rifiuto (`not loaded`) e messaggi del guardiano integrato

Nel log: `hooks module <id> not loaded: <motivo>`. [doc ufficiale]

| Il motivo inizia con | Significato |
| :- | :- |
| `hooks modules are turned off for installed plugins in this process` | Anthropic ha spento da remoto i mod installati |
| `disableAllHooks in managed settings` | L'organizzazione ha spento gli hook dei plugin installati |
| `only managed plugins and built-in plugins run` | `allowManagedHooksOnly` attivo, o `disableAllHooks` in un file non gestito |
| `installed plugins that are not managed load no hooks module in this mode (--bare)` | Avvio con `--bare` |
| `another plugin of that name loads first` | Due plugin con lo stesso nome; vince il gestito o il primo caricato |

Guardiano (macchine gestite o utenti Team/Enterprise): `mods are limited to your organization's by policy (allowManagedModsOnly)`; `tried to lift a deny rule in your settings` (un hook `tool.check` ha approvato ciò che una regola `deny` rifiuta: la chiamata resta negata); `the deny rules in your settings could not be checked for this call, so it is refused`. Dettagli e prove nel documento di sicurezza [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md).

### 9.4 Strumenti di traccia dentro la mod

- `$.ui.log(testo, { to: 'debug' })`: scrive nel log di debug la riga `[<plugin>] $.ui.log (to debug): <testo>`; senza il secondo argomento aggiunge una riga attenuata al transcript. È il primitivo supportato per tracciare. `console` esiste nel modulo ma la sua destinazione non è documentata. [verificato 2.1.296]
- `next.trace`: dopo `await next(e)` elenca, vicino per primo, ciò che si è risolto sotto l'hook sull'ultima chiamata a `next`. Ogni voce ha `index` (0 = più esterno), `plugin` (`"engine"` per il nucleo), `tier`, `event`, `outcome` (`returned`, `passed`, `skipped`, `kept`, `expired`, `caught`, `rejected`), `reason` se saltata, `ms` (tempo proprio, escluse le chiamate a `next`), `chunks`, `received`, `returned`. È dato congelato; vuoto prima di `next`. [verificato 2.1.296]
- `performance.now()` esiste nel modulo per misurare il lavoro proprio. [verificato 2.1.296]

Esempio provato (`prompt.submit` con una vera richiesta `claude -p "Reply with the single word: ok"`):

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('prompt.submit', async ($, e, next) => {
    const t0 = performance.now()
    const result = await next(e)
    const own = Math.round(performance.now() - t0)
    const rows = next.trace.map(t => `${t.index}:${t.plugin}:${t.outcome}:${Math.round(t.ms)}ms`)
    $.ui.log(`prompt.submit passed ${own}ms; trace=${rows.join(' | ')}`, { to: 'debug' })
    return result
  }).catch(($, e, next) => (next.called ? next(e) : { drop: 'dbg-trace: guard failed' }))
}
```

Riga nel log: `[dbg-trace] $.ui.log (to debug): prompt.submit passed 94ms; trace=1:engine:returned:93ms` seguita da `hooks module dbg-trace@inline prompt.submit settled in 169.6ms (worker hop, next() included)`. `validate` ha elencato `gating hook with .catch: prompt.submit`. [verificato 2.1.296]

### 9.5 Tabella sintomo, causa, rimedio

| Sintomo | Causa | Come verificare | Rimedio |
| :- | :- | :- | :- |
| `/x` "non è disponibile" (in `-p` lo dice il modello) | Modulo non caricato | Riga `did not load` su stderr o nel log | Correggere il motivo indicato; `validate` e `test` prima |
| `validate` passa e non c'è la riga `hooks:` | `hooks.json` senza `modules` o chiave scritta male | `validate` | Aggiungere `"modules": ["./register.ts"]` |
| Nessuna riga `mods active` con il nome nel pannello `/plugin` | Modulo non caricato | Log `not loaded: <motivo>` | Tabella del paragrafo 9.3 |
| `options do not fit plugin.json userConfig: ...` | Valore fuori limite o `required` mancante | Il testo finisce con la voce di `pluginConfigs` da correggere | Correggere la voce; limiti permissivi nel manifest |
| `<mod>: <evento> hook skipped: threw Error: ...` | L'hook ha lanciato | Riga `hook failed: ... errorKind=...` | Correggere; `try/catch` attorno a ciò che può fallire; per le guardie `.catch` |
| `... skipped: ran past its 10s budget` | L'hook non risolve (promessa mai risolta, attesa su `$` bloccata) | `settled in 10011.7ms` | Aggiungere un tempo limite alle attese; spostare il lavoro lento fuori dalla via calda |
| `<plugin> registered /x but no command.run hook answered it` | Comando registrato senza hook, o con hook saltato | stdout di `-p` | Aggiungere `on('command.run', { command: 'x' }, ...)` o guardare la riga `skipped` |
| Un `deny` "dal nulla" | Un `.catch` fail-closed ha risposto al posto di un hook che ha lanciato | `grep "hook failed"` e `its .catch answered` | Trovare la causa del `throw` |
| Le modifiche non hanno effetto | Si sta eseguendo la copia installata, in cache per versione | `claude plugin list` (`Version`, `Read from`) | Sviluppare con `--plugin-dir`, o alzare la versione e `claude plugin update` più `/reload-plugins` |
| Una variabile ricomincia da zero dopo una modifica | Le variabili di modulo ripartono ad ogni ricaricamento | | `$.state` o `$.store` |
| Lo stato è azzerato dopo `/clear`, `/resume`, `/branch` | `$.state` si azzera e `session.start` non scatta di nuovo | | Ripristino da `$.store` in `classic.SessionStart` più ripristino pigro (P16 in doc 11) |
| `"/focus" refused: it is the built-in /focus` | `$.command.register` con nome già preso; il `throw` salta il resto di `session.start` | | Registrare i comandi per ultimi, oppure `try/catch`; nomi propri |
| `on("session.start") is registered twice without a matcher` | Stesso evento due volte senza matcher | `validate` | Un solo hook o matcher diversi |
| Riquadro o banda vuoti, o con il contenuto normale di Claude Code | L'albero restituito non valida | Transcript `<plugin>: ui.render (<Pane>) refused: <motivo>; the engine drew its own`; log `ui.render (<Component>): a hook returned a tree that does not validate` | Correggere la prop o l'elemento; [05_ui_rendering.md](05_ui_rendering.md) |
| `$.ui.open` gira e non compare nulla | Chiamata non da azione utente e terminale più stretto di 144 colonne | | Aprire da un comando o da un pulsante; controllare `isPlaced` |
| I tasti del riquadro non rispondono | Il riquadro non ha il focus | | Ctrl+X poi Tab, clic, oppure aprire con `focus: true` da un comando |
| Funziona nel terminale e non nel Desktop | Elemento o sito non disponibile lì | | Tabelle delle superfici in doc 05 |
| Modalità auto: `a hook changed this call's input after the model wrote it` | Un hook `tool.call` o `turn.step` (o `PreToolUse`) ha riscritto l'input dopo la revisione del classificatore | | Non riscrivere l'input, o uscire dalla modalità auto |
| `<mod> was unloaded: it crashed the hooks worker` | Un ciclo che non fa mai `await` ha bloccato il worker condiviso | | `await` tra blocchi di lavoro; niente `while` senza uscita |
| `hooks: mods that run in the hooks worker are off for this session: it crashed 3 times` | Tre arresti senza colpevole: tutte le mod non incluse sono scaricate | | `/reload-plugins` le ricarica |
| Niente si carica in una cartella mai aperta | Prompt di fiducia non risposto | | Avviare `claude` interattivo nella cartella |
| Nessun plugin installato carica | `--safe-mode` o `--bare` | | Rimuovere il flag |
| `0 hooks` in `/reload-plugins` o `Hooks (0)` in `claude plugin details` con la mod funzionante | I contatori contano gli hook classici, non quelli di modulo | `validate` (riga `hooks:`) | Nessuno: normale |
| `Path escapes plugin directory: .\register.ts (hooks) ...` | Barra rovesciata in `modules` | | `"./register.ts"` |
| `JSON Parse error: Unrecognized token '\ufeff'` | BOM in `hooks.json` | | Salvare senza BOM |

[verificato 2.1.296] per le righe provate; il resto [doc ufficiale] (pagina troubleshoot).

### 9.6 Che cosa chiedere a un utente Windows per riprodurre

`claude --version`; l'uscita di `claude plugin validate <cartella>` e di `claude plugin test <cartella>`; le righe di un log `claude --debug-file C:\dev\mod.log --plugin-dir C:\dev\my-mod` che contengono `<nome>@inline`, `hook failed`, `did not load`, `skipped`. [dedotto]

---

## 10. Prestazioni e budget

### 10.1 Limiti documentati

| Limite | Valore | Fonte |
| :- | :- | :- |
| Tempo proprio di un hook per evento (non conta il tempo dentro `next` né in chiamate `$` diverse da `$.clock.sleep`) | 10 s; oltre: `ran past its 10s budget`, hook saltato | [doc ufficiale]; taglio osservato a 10011,7 ms [verificato 2.1.296] |
| Gestore `.catch` | 1 s | [doc ufficiale] |
| Tutti gli hook di `session.end` insieme | 1,5 s (vincolo unico di orologio, letto da `next.budget`; a quel punto `next.signal` abortisce) | `.d.ts` [verificato 2.1.296] |
| `$.process.run` | 30 s di default, 10 min al massimo | [doc ufficiale] |
| `$.fs.read`/`write` | 4 MiB a file | [doc ufficiale] |
| `$.store` | 4 MiB di JSON in tutto | [doc ufficiale] |
| `$.session.messages()` | Ultime 4.096 voci | [doc ufficiale] |
| `$.ui.invalidate` | Ridisegni a 10 al secondo (30 per riquadro visibile e banda), chiamate coalizzate | [doc ufficiale] |
| Un test di `claude plugin test` | 5000 ms (`timeoutMs`) | [verificato 2.1.296] |
| Attesa di `mock.clock` tenuta oltre il budget di un hook | 10 s di tempo reale, poi lasciata andare | `.d.ts` [verificato 2.1.296] |
| Worker | Condiviso da tutte le mod installate | [doc ufficiale] |

I limiti numerici complessivi sono anche nel paragrafo dedicato di [01_panoramica_architettura.md](01_panoramica_architettura.md).

### 10.2 Misure

| Misura | Valore | Condizioni |
| :- | :- | :- |
| `claude plugin validate .` su `tool-budget` | 0,97 s, 0,97 s, 1,10 s | Linux, 3 esecuzioni |
| `claude plugin test .` (5 test, 2 file) | 0,78 s, 1,01 s, 0,86 s (l'uscita riporta `Ran 5 tests across 2 files. [0.92s]`) | Linux, 3 esecuzioni |
| `tsc -p .` (TypeScript 6.0.3) | 1,79 s, 1,86 s | Linux |
| `claude -p "/budget" --plugin-dir .` | 2,10 s, 2,14 s | Linux |
| `claude -p "/cost"` senza mod | 2,29 s, 2,22 s | Linux: nessuna differenza di avvio misurabile con il mod |
| Passaggio `session.start` di una mod | 45,9 ms, 51,1 ms, 52,6 ms (`settled in`, include il giro nel worker) | `-p`, primo avvio |
| Passaggio `command.run` che risponde da solo | 3,8 ms a 13,5 ms | `-p` |
| Catena `tool.call`, una chiamata annidata ripetuta 200 volte | media 4,39 ms, mediana 4 ms, p95 8 ms, massimo 36 ms con una mod; media 5,22 ms con altre due mod (una che passa `next(e)`, una che attende `$.fs.exists`) | Linux, `$.tool.call` sollevata da dentro una mod, ordine di grandezza e non benchmark [verificato 2.1.296] (misura della ricerca allegata) |
| `prompt.submit` con una vera richiesta | 169,6 ms (`settled in`, include `next()`), di cui 94 ms misurati con `performance.now()` attorno a `next` | Linux, una richiesta |

[verificato 2.1.296]. Il `settled in` di un evento che arriva a uno strumento vero (Bash) include il tempo dello strumento (decine o centinaia di ms) e quindi non misura il costo dell'hook.

### 10.3 Regole di budget

- Il costo fisso di un hook è il giro nel worker: pochi millisecondi per passaggio. Il lavoro proprio di un hook sincrono sulla via calda (`tool.call`, `prompt.submit`) deve restare nell'ordine dei microsecondi: confronti, tabelle già calcolate, nessun ciclo sui dati di sessione. [dedotto]
- Non attendere `$.process.run`, `$.http.fetch` o `$.model.complete` dentro `tool.call` o `prompt.submit`: il loro tempo non conta nei 10 s, ma trattiene il turno dell'utente; il lavoro lento si sposta in `$.clock.after/every` e si legge dalla cache (variabile di modulo, `$.state`, `$.store`). [dedotto]
- Il worker è unico: un ciclo sincrono lungo ritarda tutte le mod; spezzare il lavoro con `await` tra blocchi; mai un `while` senza uscita. Un blocco si osserva solo dal taglio a 10 s o dallo scarico della mod. [dedotto] da [doc ufficiale]
- Cache limitate (LRU o dimensione fissa); dati grandi e durevoli in `$.store` entro 4 MiB. [dedotto]
- Ridisegni: derivare una chiave di vista economica e chiamare `$.ui.invalidate` solo se cambia; alberi poco profondi (limite 32) e testo entro 100.000 caratteri in totale per disegno (la web dice 10.000 per figlio: vince la build); il disegno è funzione pura di `$.state`. [dedotto] da [doc ufficiale]
- Misurare: `settled in` per l'evento intero; `next.trace[].ms` per il tempo proprio di ogni anello; `performance.now()` per il proprio lavoro.
- Il costo di avvio di `claude plugin validate/test` (circa 1 s ciascuno) rende normale eseguirli entrambi ad ogni salvataggio nel ciclo A del paragrafo 8.5.

---

## 11. Checklist

Prima di ogni commit:

1. `claude plugin validate --strict .` pulito (oppure, per mod senza `version` voluta, solo gli avvisi attesi).
2. Cancello `gatingHooks`: nessun hook di sicurezza senza `.catch`, o ragione scritta.
3. `claude plugin test .`: tutti i test verdi; ogni guardia ha i tre test (consente, rifiuta, `.catch`).
4. `tsc -p .` pulito, con `include` che copra ogni cartella di sorgenti.
5. `claude -p "/ping" --plugin-dir . --debug-file mod.log` risponde; `grep -E "did not load|hook failed|\[ERROR\]" mod.log | grep -v Datadog` vuoto.
6. Nessun `console.log` residuo; le tracce passano da `$.ui.log(..., { to: 'debug' })`.

Prima di rilasciare:

7. I valori di confine di ogni limite e di ogni opzione hanno un test.
8. Il test della policy o dell'interazione con altri plugin (livello 3) esiste dove serve.
9. Provata una sessione interattiva con `--plugin-dir` per disegno e tasti, se la mod disegna.
10. Provata la perdita volontaria di un test (rompere il codice, vedere un rosso).
11. Il README dice la versione di Claude Code provata e la riga di installazione (vedi [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)).
12. Dopo ogni aggiornamento di Claude Code, rigenerare i tipi e rieseguire i livelli 0, 1, 2, 4.

---

## 12. Lacune e punti da verificare

### 12.1 Lacune

- Nulla è stato eseguito su Windows: `claude plugin validate`, `claude plugin test`, i log con percorsi `C:\...`, `Get-Content ... -Wait | Select-String`, e il comportamento del figlio di `claude plugin test` sono verificati solo su Linux. Vedere [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md).
- Le righe attenuate del transcript, la domanda "Enable hot reloading for this session?" e le mod in `~/.claude/dev-mods` non sono state osservate (richiedono una sessione interattiva): il testo e la regola di comparsa sono [doc ufficiale], l'equivalente osservato è `ui_log` e il log di debug.
- Non riprodotti: `allowManagedModsOnly`, `sec-default`, il prompt di fiducia, lo spegnimento remoto, l'arresto del worker (`was unloaded`, `crashed 3 times`).
- Il testo esatto della riga per un risultato di forma sbagliata (`returned the wrong shape`) non è stato catturato; la documentazione dice solo che l'hook è saltato.
- Il filtro `--debug <categoria>` non ha ridotto le righe dei mod: le categorie utili per i mod non sono note.
- Non misurati: memoria e CPU del worker, costo di ridisegno per alberi grandi, latenza di hook che usano `$.http.fetch` o `$.model.complete`; le misure di latenza `tool.call` sono quelle della ricerca allegata, su un ciclo annidato Linux.
- Non provati: `claude plugin eval` (casi di valutazione con prompt e grader; esegue il plugin sulla macchina), `claude plugin details` oltre al fatto che conta `Hooks (0)` per gli hook di modulo.
- Il kit non è stato provato per `$.ui.mount` in questa passata (solo lettura del `.d.ts` e dei documenti 05 e 11).
- Un `expect` fallito dentro uno stub: letto nel `.d.ts`, non eseguito.
- Se `claude plugin test` su Windows sia sensibile al BOM in `register.ts` o ai fine riga: non provato.

### 12.2 Divergenze documentazione web / build

| Punto | Documentazione web o note | Build 2.1.296 (vince) |
| :- | :- | :- |
| Simboli di `validate` | `✔` e `❯` | `√`, `×`, `‼`, `>` |
| `toBeLessThan` nel kit | Doc 11 P14 (da fonti web): non disponibile | Disponibile con tutta la famiglia di confronti numerici |
| Messaggio dello stub sbagliato | `returned neither { value } nor { deny }` | Anche `returned something that is not a result object` per un valore nudo |
| Righe di `validate` | Solo `hooks:` e `calls:` | Anche `answers its own command:`, `gating hook with/without .catch:`, `env reads:`/`env writes:`, `state reads:`/`state writes:`, `state of other plugins, not checked` |
| `include` del tsconfig generato | Nota precedente: solo `hooks` e `types` | `../../hooks`, `../../types`, `../../tests` |
| Hook classici e contatore di `/reload-plugins` | Non detto | `0 hooks` anche con una mod di moduli attiva |
| BOM in `register.ts` | Ipotesi di lavoro iniziale: fatale anche qui | Su Linux `validate`, `test` e `claude -p` riescono; fatale solo in `hooks.json`. Su Windows non provato |

---

## 13. Riferimenti incrociati

- [01_panoramica_architettura.md](01_panoramica_architettura.md): modello, limiti numerici, analisi statica in sintesi.
- [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md): struttura, errori di manifest e `userConfig`, tipi e tsconfig (paragrafi 6, 8, 13, 16).
- [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md): eventi, `next`, `.catch`, re-ingressi, `next.trace`.
- [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md): firme di `$` da stubbare nei test.
- [05_ui_rendering.md](05_ui_rendering.md): `$.ui.mount`, elementi per superficie, rifiuti di disegno.
- [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md): `$.state`, `$.store`, contratti.
- [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md): lettura di `validate` come cancello, mod di policy, percorsi protetti.
- [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md): bundling, marketplace, Windows (BOM, backslash, CRLF), rilascio.
- [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md): versioni e script di compatibilità.
- [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md): P14 test ostili, P16 ripristino dello stato, pitfall PF-47 a PF-57.
- [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md): suite di test di mod reali.
- [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md): fonti.
- Esempi eseguibili in `../esempi/` (`01-policy-guard`, `02-flightdeck`, `03-tools-agents-broker`, `04-prompt-orchestrator`, `05-noun-platform`, `base`).
