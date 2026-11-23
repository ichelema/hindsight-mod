# 16 - Cheatsheet operativo per scrivere una mod

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: i documenti 01-11 di questa KB (ogni riga rimanda al file che la dimostra); `types/claude-code.d.ts`, `reference.md` ed `examples/` della skill `plugin-authoring` 2.1.296 (percorso locale `/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/`); lo scheletro `../esempi/base/00-scheletro-minimo/`. Le firme `Register`, `next.called`, `$.fs.stat(path, { resolve: true })`, `e.props.hasSurvey` e `e.props.bodyColumns` sono state riverificate sul d.ts il 2026-10-10. Questo file non introduce fatti nuovi: se una riga diverge da un documento numerato, vale il documento numerato.

**Leggimi prima**

- A cosa serve: scheda da tenere aperta mentre si scrive una mod; riassume in due o tre schermate scheletro, regole, mappa "voglio fare X", limiti, comandi ed errori.
- Quando leggerlo: dopo 01 e prima di aprire gli altri file; poi ogni volta che si inizia o si rivede un hook.
- Non sostituisce i documenti: per il perché di una regola seguire il numero del file a destra.

Legenda: [verificato 2.1.296] eseguito o dichiarato nel d.ts della build; [doc ufficiale] solo nelle pagine web "as of v2.1.287" o nel CHANGELOG; [dedotto] inferenza della KB.

## Indice

1. Scheletro minimo
2. Le 25 regole non negoziabili
3. Voglio fare X: evento, API, documento
4. Limiti
5. Comandi di verifica
6. Errori frequenti
7. Lacune e punti da verificare
8. Riferimenti incrociati

## 1. Scheletro minimo

Tre file; la versione completa, con contratto e test, è in `../esempi/base/00-scheletro-minimo/` (validata, 3 test verdi). Struttura: [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md). [verificato 2.1.296]

```text
mia-mod/
  .claude-plugin/plugin.json
  hooks/hooks.json
  hooks/register.ts
  types/index.d.ts        (contratto di PluginState, se la mod usa stato)
  tests/mia-mod.test.ts
```

`.claude-plugin/plugin.json` (il `name` non può iniziare per `claude-`, `anthropic-`, `anthropics-`, `cc-plugin-`):

```json
{
  "name": "mia-mod",
  "version": "0.1.0",
  "description": "Cosa fa la mod",
  "author": { "name": "Nome" },
  "types": "./types/index.d.ts"
}
```

`hooks/hooks.json` (un solo percorso, relativo a questo file, barre dritte, file senza BOM):

```json
{ "modules": ["./register.ts"] }
```

`hooks/register.ts` (guardia fail-closed più comando slash):

```ts
import type { Register } from 'claude-code'

export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'ping', description: 'Risponde pong' })
    return next(e)
  })
  on('command.run', { command: 'ping' }, () => ({ text: 'pong' }))
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    if (/rm\s+-rf\s+\//.test(e.command)) return { deny: 'mia-mod: comando negato' }
    return next(e)
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'mia-mod: guardia fallita' }))
}
```

Provarla su Windows: `claude --plugin-dir "C:\percorso\mia-mod"`. Se si aggiunge stato, dichiarare `interface PluginState { 'mia-mod': { ... } }` nel contratto (06).

## 2. Le 25 regole non negoziabili

Validator statico (la stessa analisi gira nel loader: un modulo rifiutato da `validate` non si carica):

1. `modules` è un array con UN solo percorso, relativo a `hooks.json`, scritto `./register.ts`. Due voci: errore. Backslash: `validate` passa ma il caricamento fallisce. [verificato 2.1.296] (02)
2. Il nome evento in `on()` è una stringa letterale, l'hook è una funzione letterale (o il nome di una), e c'è al massimo un `on` senza matcher per evento e per plugin. [verificato 2.1.296] (03, 07)
3. `$` non si lega, non si destruttura, non si passa, non si legge con accesso calcolato o opzionale; un noun non è un valore (`const ui = $.ui` è rifiutato). Scrivere sempre la chiamata intera `$.noun.metodo(...)`. [verificato 2.1.296] (04, 11 PF-01/PF-02)
4. Niente `import()` dinamico e niente pacchetti npm: si importano solo file relativi dentro la cartella del plugin e `claude-code`. Se serve una libreria, bundle in un file (bun). [verificato 2.1.296] (02, 09)
5. `register` si esporta come `export const register`, con funzione; ogni `atom` ha `plugin` e `key` letterali e il `plugin` coincide con il `name` del manifest. [verificato 2.1.296] (06)
6. Ogni valore di `$.state` è dichiarato in `interface PluginState` del contratto indicato da `"types"`; altrimenti `<plugin>.<chiave> is not declared`. [verificato 2.1.296] (06)

Budget e catena:

7. Un hook ha 10 s di tempo proprio (il clock si ferma dentro `next` e dentro le chiamate `$`, tranne `$.clock.sleep`); `.catch` 1 s e senza chiamate `$`; tutti i `session.end` insieme 1,5 s; `lingerMs` 5 s. [verificato 2.1.296] (01 par. 9, 03)
8. Un hook che lancia, sfora il budget o restituisce una forma sbagliata è SALTATO (fail-open). Ogni hook che può rifiutare (`tool.call`, `tool.check`, `prompt.submit`, `prompt.mention`, `config.set`, `agent.spawn`, `plugin.register`, `command.run`, op event) ha un `.catch` fail-closed, oppure la scelta fail-open è scritta. [verificato 2.1.296] (03 par. 1.9, 08)
9. Si giudica PRIMA di `next(e)`: un `{ deny }` dopo che `next` ha risposto non annulla il tool e su `config.set`, `state.set`, `env.set`, `agent.spawn`, `prompt.submit` fa fallire l'hook. `next` si chiama al più una volta. [verificato 2.1.296] (03 par. 10, 11 PF-32)
10. `e` è congelato: si riscrive con una copia passata a `next`. In modalità auto non si riscrive l'input dopo la revisione del classificatore (`a hook changed this call's input after the model wrote it`). [verificato 2.1.296] [doc ufficiale] (03, 08)

Uso di `$`:

11. Tutto ciò che tocca `$` sta in UN file adapter; la logica è in funzioni pure da dati a dati, testabili senza motore. `$` non attraversa un `import`. [verificato 2.1.296] (11 P1)
12. `$.process.run` non usa shell: `argv` come array, `--` davanti ai percorsi, eseguibili veri (su Windows `node`, `git`, non gli shim `.cmd`). Ogni attesa lunga è una gara con una scadenza. (04, 09, 11)
13. Per i percorsi: allow-list su `realPath` (`$.fs.stat(p, { resolve: true })`), non deny-list di grafie; gestire `\`, `/`, lettere di unità, UNC e maiuscole. [verificato 2.1.296] (03 R6, 09 par. 9)
14. Tool, comandi, agenti e timer si registrano in `session.start` (idempotente); i nomi usano lettere, cifre, `_`, `-` fino a 64 caratteri; il nome di un built-in è rifiutato. [doc ufficiale] [verificato 2.1.296] (03, 04)

Stato:

15. Nessuno stato importante in variabili di modulo (ripartono a ogni hot reload). `$.state` per ciò che il disegno legge; `$.store` per ciò che deve sopravvivere (4 MiB in tutto, `get`+`set` non atomico, una chiave per elemento, campo di versione e `migrate` che non lancia). [verificato 2.1.296] (06)
16. `/clear`, `/resume`, `/branch` azzerano `$.state` senza rilanciare `session.start`: il ripristino dallo store si aggancia anche a `classic.SessionStart` con `source` `clear`, `resume`, `fork`. (06 par. 2.5-2.6)
17. Solo il proprietario scrive un valore di stato. Un noun custom nasce in un solo hook `engine.create` (senza `.catch` né chiamate `$`), con contratto `.d.ts` autosufficiente; chi lo usa lo elenca in `dependencies`. [verificato 2.1.296] (06 par. 6)

UI:

18. `ui.render` è una funzione pura: nessuna I/O e nessuna scrittura di stato (`state.set: denied`); legge con `read`, restituisce `next(e)` se non ha nulla da mostrare. [verificato 2.1.296] (05, 06)
19. Gli elementi si prendono da `$.ui.resolve(e)`; il corpo di pane e banda si dimensiona su `e.props.bodyColumns`; albero al massimo 32 livelli e 100.000 caratteri; un ramo per superficie (il mobile non ha `Input` né `Select`). [verificato 2.1.296] (05)
20. Banda `AbovePrompt`: avvolgere `await next(e)` e cedere su `e.props.hasSurvey`; pane: gestire `{ isPlaced: false, reason }`; ogni `Button` ha una `key`. [verificato 2.1.296] (05 par. 6-7)
21. Il ridisegno è fuso a 10/s (30/s per pane e banda visibili): niente `invalidate` in ciclo; animazioni con `Raster` e `$.ui.blit` o con un `Client`. [verificato 2.1.296] (05 par. 9)

Sicurezza:

22. Chiedere la superficie `$` minima e lasciarla leggibile a `calls:`; mai scaricare codice per eseguirlo; non leggere segreti inutili (`$.session.authorize()` invece di leggere la chiave); redigere i segreti nei log. `$.http.fetch` insieme a `$.process.run` è la combinazione ad alto rischio. [verificato 2.1.296] [terze parti] (08 par. 9, 12)
23. Una mod utente non è la guardia più esterna. La posizione di `sec-default` tra i tier è un punto aperto (web: per primo; d.ts: `builtin` al quarto posto di `prepend`, `user`, `append`, `builtin`, `core`): non basare la sicurezza su un ordine, sondare con `next.origin.tier` e `next.trace`. [dedotto] (01, 03, 08, 10)

Windows:

24. File UTF-8 senza BOM; nei JSON e nei `source` barre dritte con `./`; i confronti sui percorsi non spezzano solo su `/`; il tool di shell può essere `Bash` o `PowerShell` (matcher `/^(Bash|PowerShell)$/`). [verificato 2.1.296] (09 par. 8)
25. Provare su Windows nativo, non solo in WSL; citare i percorsi con spazi; per sviluppare usare `--plugin-dir` (la copia installata è in cache per versione: senza alzare `version` non cambia nulla). Nessuna prova della KB è stata eseguita su Windows. [dedotto] (09, 07 par. 8)

## 3. Voglio fare X: evento, API, documento

Tabella completa nel paragrafo 3.5 di [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md); qui i casi più frequenti. I nomi evento sono quelli del d.ts. [verificato 2.1.296]

| Voglio fare | Evento o API | Come | Documento |
| :- | :- | :- | :- |
| Bloccare o riscrivere un tool | `tool.call` con `.catch` | `{ deny }`, oppure `next({ ...e, campo })` | 03 R1-R2, 08 |
| Rispondere io a un tool senza eseguirlo | `tool.call` | `{ result }` senza `next` (bypassa i permessi) | 03 R3, 08 |
| Esporre un tool al modello | `$.tool.register` in `session.start` + `tool.call` | matcher `{ tool: 'mcp__<plugin>__<name>' }`; `isDeferred` per ToolSearch | 04, 03 R3 |
| Cambiare solo allow/ask/deny | `tool.check` | `{ decision }` | 03 R7 |
| Leggere o riscrivere l'output di un tool | `tool.call` dopo `await next(e)` | nuovo `{ result }` | 03 R4 |
| Valutare o riscrivere il prompt | `prompt.submit` | `next({ ...e, text })`, `{ drop }`, `context` | 03 R8 |
| Cambiare il system prompt | `prompt.section`, `prompt.compose`, `prompt.context` | `{ text: null }` per togliere | 03 R9 |
| Aggiungere un comando slash | `session.start` + `command.run` | `$.command.register`; matcher `{ command: 'nome' }` | 03 R15 |
| Controllare i subagenti | `agent.spawn`, `agent.offer` | `{ deny }`, `{ isOffered: false }` | 03 R13 |
| Contare token e cambiare modello | `turn.step` (generatore) | `yield* next(e)`, `result.usage` | 03 par. 7, R14 |
| Reagire a Stop, Notification, ecc. | `classic.<Evento>` | stesso `on`, nomi con prefisso `classic.` | 03 par. 4 |
| Sorvegliare un altro mod | op event (`fs.write`, `http.fetch`, `process.run`, `env.set`) | `{ deny }`, con `.catch` | 03 R11, 08 |
| Salvare all'uscita | `session.end` | 1,5 s, leggere `next.budget.remainingMs` | 03 par. 8, 06 |
| Disegnare un pane o una banda | `ui.render` con `Pane` o `AbovePrompt`; `$.ui.open` | elementi da `$.ui.resolve(e)` | 05 |
| Ricordare dati nella sessione | `$.state` con `atom`, `read`, `update` | contratto `PluginState` | 06 par. 2-3 |
| Persistere tra sessioni | `$.store` | versione e `migrate`, una chiave per elemento | 06 par. 4-5 |
| Offrire una API ad altri plugin | `engine.create` + contratto + `dependencies` | noun custom | 06 par. 6, esempi/05 |
| Chiamare il modello | `$.model.complete`, `$.model.classify`, `fork` | scadenza e `maxTokens` | 04, 11 P11 |
| Chiedere conferma a una persona | `$.ui.ask` | politica per sessione `-p` | 05 par. 11, 11 P10 |
| Impostare una scelta dell'utente | `userConfig` in `plugin.json` | letta da `options` | 02 par. 9, 06 par. 7 |
| Rifiutare altri mod | `plugin.register` | `{ refuse }` | 08 par. 5 |

## 4. Limiti

Fonte unica: paragrafo 9 di [01_panoramica_architettura.md](01_panoramica_architettura.md). Affidabilità: [verificato 2.1.296] salvo dove indicato.

| Limite | Valore |
| :- | :- |
| Tempo proprio di un hook | 10 s per dispatch |
| Gestore `.catch` | 1 s, senza chiamate `$` |
| `lingerMs` | 5 s dopo l'abort di `next.signal` |
| Tutti i `session.end` | 1,5 s [doc ufficiale] |
| `$.store` | 4 MiB di JSON in tutto [doc ufficiale] |
| `$.fs.read`, `$.fs.write`, `$.http.fetch`, `$.process.run` (per stream) | 4 MiB [doc ufficiale] |
| `$.process.run` | 30 s di default, 10 min al massimo [doc ufficiale] |
| Ridisegno | 10 al secondo; 30 per pane e banda visibili |
| Profondità dell'albero UI | 32 livelli |
| Testo disegnato da un albero | 100.000 caratteri in totale (la web dice 10.000: vince la build) |
| `Client` | 20.000 nodi |
| Pane aperto senza richiesta | da 144 colonne (110 dopo la prima apertura manuale) [doc ufficiale] |
| `context` di un risultato | 100.000 caratteri per voce, 200.000 in tutto |
| Un test di `claude plugin test` | 5 s (`timeoutMs`) |
| Versione minima | terminale 2.1.287, Desktop 2.1.286 [doc ufficiale] |
| Eventi | 46 engine, 33 classic, 62 op; 79 tool tipizzati; 21 noun di `$` |

## 5. Comandi di verifica

Dettaglio, codici di uscita e messaggi in [07_test_validazione_debug.md](07_test_validazione_debug.md). Ordine di lavoro: `validate`, `test`, `tsc`, poi una sessione vera. [verificato 2.1.296]

```text
claude plugin validate <cartella>            analisi statica; stampa le righe "hooks:" e "calls:"
claude plugin validate --strict <cartella>   gli avvisi diventano errori (uscita 1)
claude plugin validate --json <cartella>     rapporto JSON con l'elenco gatingHooks
claude plugin test <cartella>                esegue ogni *.test.ts nel motore (accetta cartelle, mai file)
tsc -p <cartella>                            controlla i tipi (richiede .claude-plugin/types/ della propria build)
claude --plugin-dir "<cartella>" --debug-file mod.log
claude -p "/ping" --plugin-dir <cartella> --debug-file mod.log
```

Ciclo breve: `validate` (circa 1 s), `test` (circa 0,9 s), `tsc` (circa 1,8 s). Dopo ogni prova in sessione cercare nel log `did not load`, `hook failed`, `skipped`, `[ERROR]`. Un hook che lancia è saltato e il test può passare lo stesso: asserire sul risultato osservabile e leggere il blocco `the engine reported:`. I tipi si generano solo in una sessione che sorveglia la cartella (non in `-p`); in CI tenere una copia del `claude-code.d.ts` della propria build (07 par. 5).

## 6. Errori frequenti

Messaggi esatti, con la coda comune `; $ is always spelled $.noun.event(...) at the call site, ...` omessa. Catalogo completo in 07 par. 3.4 e 9.5, 02 par. 16, 11 par. 4. [verificato 2.1.296]

| Messaggio | Causa | Rimedio |
| :- | :- | :- |
| ``root: hooks.json must have `hooks` (the hook matchers) or `modules` (hooks modules), or both`` | `modules` assente o vuoto | `"modules": ["./register.ts"]` |
| ``modules: hooks.json `modules` names one hooks module per plugin; a second entry is refused`` | Due voci in `modules` | Una sola; espandere con `import` relativi |
| `Path escapes plugin directory: .\register.ts (hooks) ...` | Backslash in `modules` (`validate` passa) | `"./register.ts"` |
| `json: Invalid JSON syntax: JSON Parse error: Unrecognized token ''. At runtime this breaks the entire plugin load.` | BOM in `hooks.json` | Salvare UTF-8 senza BOM |
| `name: Plugin name "claude-budget" is reserved: ...` | Nome con prefisso riservato | Nome che descrive la funzione |
| `the event name passed to on() is not a string literal` | Nome evento calcolato | Stringa letterale |
| `"tool.calls" is not an event` | Evento inesistente | Controllare il nome in 03 |
| `on("session.start") is registered twice without a matcher; the first is at <file>:7` | Doppio `on` senza matcher | Un solo hook o matcher diversi |
| `$ itself is bound to a name (bound, passed, spread, returned or read)` | `const x = $` | Chiamata intera `$.noun.metodo(...)` |
| `$.ui is used as a value (a noun of $ bound, passed or read)` | `const ui = $.ui` | `$.ui.metodo(...)` per esteso |
| `$ is passed to "helper", imported from "./lib/core.js": $ is followed only into a function declared in this same file, never across an import` | `$` passato a funzione importata | Passare un oggetto host costruito nell'hook |
| ``cannot import "lodash" (from hooks/register.ts): a hooks module imports its own files by relative path and "claude-code", nothing else`` | Pacchetto npm | Bundle in un file |
| `<plugin>.<chiave> is not declared: the manifest's types contract must name it in interface PluginState ...` | Stato non dichiarato, o `types` mancante nel manifest | Dichiarare in `types/index.d.ts` e aggiungere `"types"` |
| `$.state.set refers to <plugin>.<chiave>, which <owner> owns: only a value's owner writes it ...` | `plugin` dell'`atom` diverso dal `name` del manifest | Allineare `plugin:` al `name` |
| `<mod>: <evento> hook skipped: threw Error: ...` | L'hook ha lanciato | Correggere; per le guardie aggiungere `.catch` |
| `... skipped: ran past its 10s budget` | Attesa che non risolve | Scadenza sulle attese, lavoro lento fuori dalla via calda |
| `<plugin> registered /x but no command.run hook answered it` | Comando senza hook (o hook saltato) | `on('command.run', { command: 'x' }, ...)` |
| `state.set: denied: it was made while ui.render is being dispatched, and drawing is pure ...` | Scrittura di stato dentro il render | Scrivere da `onPress`, da un altro evento o da un timer |
| `ui.render (<Component>) refused: <reason>; the engine drew its own` | Albero non valido | Correggere prop o elemento (05 par. 14) |
| `a hook changed this call's input after the model wrote it` | Riscrittura dell'input in modalità auto | Non riscrivere, o uscire dalla modalità auto |
| `<mod> was unloaded: it crashed the hooks worker` | Ciclo senza `await` | `await` tra blocchi di lavoro |

Sintomo senza messaggio: la guardia "non blocca mai" quando è rotta (hook saltato, fail-open) significa `.catch` mancante; un `deny` "dal nulla" è un `.catch` che ha risposto al posto di un hook che ha lanciato (`grep "hook failed"`). `0 hooks` o `Hooks (0)` in `/reload-plugins` o `claude plugin details` con la mod funzionante è normale: contano solo gli hook classici.

## 7. Lacune e punti da verificare

- Nessuna regola di questa scheda è stata provata su Windows nativo; le regole 24 e 25 poggiano su prove Linux dei difetti nati su Windows e sulla documentazione (09).
- La posizione di `sec-default` tra i tier (regola 23) resta aperta: web contro d.ts, ipotesi `prependPlugins` non provata.
- Le cifre dei limiti riflettono la build 2.1.296; le pagine web "as of v2.1.287" sono più vecchie e più strette (testo 10.000 contro 100.000 caratteri).
- La scheda condensa e può omettere eccezioni: per ogni regola va letto il paragrafo citato.
- La tabella degli errori è un sottoinsieme; i messaggi dei nuovi rilasci vanno ricontrollati con la procedura del file 14.

## 8. Riferimenti incrociati

- Mappa e limiti: [01_panoramica_architettura.md](01_panoramica_architettura.md)
- Struttura del plugin: [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md)
- Eventi e ricette: [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md)
- API `$`: [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md)
- Interfaccia: [05_ui_rendering.md](05_ui_rendering.md)
- Stato e noun: [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md)
- Comandi e debug: [07_test_validazione_debug.md](07_test_validazione_debug.md)
- Sicurezza: [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md)
- Windows e consegna: [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)
- Compatibilità: [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md)
- Pattern e pitfall: [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md)
- Glossario: [15_glossario.md](15_glossario.md)
- Esempi eseguibili: [../esempi/base/00-scheletro-minimo/](../esempi/base/00-scheletro-minimo/), [../esempi/](../esempi/)
