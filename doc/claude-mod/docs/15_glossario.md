# 15 - Glossario italiano/inglese

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: i documenti 01-14 di questa KB (ogni voce rimanda al file che la tratta); `types/claude-code.d.ts` e `reference.md` della skill `plugin-authoring` 2.1.296 (percorso locale `/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/`), usati per ricontrollare i nomi di `Register`, `TIERS`, `StateRef`, `isDeferred`, `isPlaced`; documentazione web code.claude.com "as of v2.1.287" per le definizioni di mod, tier e impostazioni gestite.

**Leggimi prima**

- A cosa serve: dà una definizione breve e un rimando per ogni termine tecnico usato nella KB, in italiano con l'equivalente inglese (i nomi di API, eventi e messaggi restano in inglese).
- Quando leggerlo: quando un termine non è chiaro, e in particolare prima di 03 (tier, matcher, `next`) e di 05 (surface, pane, band).
- Le definizioni sono volutamente corte: per i dettagli e per i marcatori di affidabilità seguire il rimando.

Legenda: [verificato 2.1.296] controllato sul d.ts o eseguito; [doc ufficiale] solo nelle pagine web o nel CHANGELOG; [dedotto] convenzione o inferenza della KB. Dove una voce non ha marcatore la definizione è descrittiva e il marcatore sta nel documento di rimando.

## Indice

1. Come usare il glossario
2. Termini generali e architettura
3. Eventi, catena e hook
4. Oggetto `$`, stato e contratti
5. Interfaccia
6. Test, validazione e distribuzione
7. Sicurezza e governance
8. Pattern ricorrenti
9. Lacune e punti da verificare
10. Riferimenti incrociati

## 1. Come usare il glossario

Le voci sono in ordine logico per area, poi alfabetico per termine inglese. Formato: termine inglese, equivalente italiano, definizione, rimando (numero del documento e, quando utile, il paragrafo). Un termine in `codice` è un identificatore reale; un termine in corsivo italiano è solo una convenzione della KB. I numeri sono quelli verificati: 46 engine event, 33 classic event, 62 op event, 79 tool tipizzati, 21 noun di `$` (01, 03, 04).

## 2. Termini generali e architettura

| Termine | Italiano | Definizione | Dove |
| :- | :- | :- | :- |
| mod | mod (modifica) | Plugin che usa funzioni TypeScript o JavaScript per cambiare l'interfaccia o il comportamento di Claude Code. Attivo di default dalla 2.1.287. [doc ufficiale] | 01 par. 2 |
| hooks module | modulo hooks | File `.ts`, `.tsx` o `.js` nominato da `modules` in `hooks/hooks.json`; esporta `register(on, options)`. Un solo modulo per plugin, con `import` relativi per espandersi. [verificato 2.1.296] | 02 par. 4-5 |
| plugin | plugin | Cartella con `.claude-plugin/plugin.json`; può contenere skill, comandi, agenti, hook classici e un modulo hooks. Una mod è un plugin che ha `modules`. | 02 par. 2 |
| manifest | manifest | Il file `.claude-plugin/plugin.json`: `name`, `version`, `description`, `author`, `types`, `userConfig`, `dependencies`. | 02 par. 3 |
| `register` | funzione di registrazione | `export const register: Register = (on, options) => {...}`; chiama `on(...)` per ogni hook. Gira a ogni caricamento e ricaricamento. [verificato 2.1.296] | 02 par. 5 |
| `on` | registratore di hook | Funzione ricevuta da `register`: `on('evento', matcher?, hook)`. Il nome evento deve essere una stringa letterale. | 03 par. 1.1 |
| `options` | opzioni | Valori di `userConfig` dell'utente, passati a `register` come secondo argomento. | 02 par. 9, 06 par. 7 |
| `userConfig` | configurazione utente | Campi del manifest (tipo, titolo, default, limiti, `sensitive`) che l'utente compila; non va confusa con lo stato. | 02 par. 9 |
| `dependencies` | dipendenze | Elenco dei plugin da cui una mod dipende, per esempio il provider di un noun; influenza anche l'ordine di caricamento. | 02 par. 10 |
| marketplace | marketplace | Catalogo (`marketplace.json`) da cui si installano plugin con `claude plugin install`. | 09 par. 2-3 |
| `--plugin-dir` | cartella di sviluppo | Opzione che carica un plugin da una cartella (id `<nome>@inline`) con ricaricamento a caldo; è il ciclo di sviluppo normale. | 07 par. 8, 09 par. 7 |
| built-in mod | mod integrata | Mod distribuita nel binario (`agents-md`, `diff`, `sec-default`, `telemetry`, `you-should-know`, più il plugin senza codice `plugin-authoring`); id `@builtin`. | 01 par. 8, 12 par. 2 |
| surface | superficie | Dove l'interfaccia viene disegnata: `terminal`, `desktop`, `mobile`, `vscode` (valore di `e.surface`). La web ne descrive due. [verificato 2.1.296] | 01 par. 6, 05 par. 3 |
| headless (`-p`) | modalità non interattiva | Esecuzione `claude -p` o SDK: niente interfaccia, niente prompt a persone; i `$.ui.ask` vanno gestiti con una politica. | 07, 11 P10 |
| hot reload | ricaricamento a caldo | Il salvataggio di un file ricarica il modulo: le variabili di modulo e i timer si perdono, `$.state` e `$.store` restano. | 07 par. 8 |
| budget | budget di tempo | Tempo proprio di un hook: 10 s per dispatch; `.catch` 1 s; `session.end` 1,5 s in tutto; `lingerMs` 5 s. [verificato 2.1.296] | 01 par. 9, 03 par. 1.7 |

## 3. Eventi, catena e hook

| Termine | Italiano | Definizione | Dove |
| :- | :- | :- | :- |
| middleware chain | catena middleware | Sequenza di hook per ogni evento: il primo è il più esterno, vede l'evento per primo e il risultato per ultimo. | 01 par. 4, 03 par. 1 |
| hook | hook | Funzione `($, e, next)` registrata con `on`; può osservare (`next(e)`), riscrivere (`next({ ...e, campo })`) o rispondere senza `next`. | 03 par. 1.2 |
| classic hook | hook classico | Hook di comando o HTTP delle impostazioni e di `hooks.json` (processo esterno, JSON su stdin); distinto dall'hook di modulo. | 01 par. 5 |
| engine event | engine event | Evento del motore agganciabile con `on` (46: `tool.call`, `prompt.submit`, `turn.step`, `ui.render`, `session.start`...). [verificato 2.1.296] | 03 par. 3 |
| classic event | classic event | Evento `classic.<Nome>` che rispecchia un evento degli hook classici (33: `classic.PreToolUse`, `classic.SessionStart`...). [verificato 2.1.296] | 03 par. 4 |
| op event | op event | Evento di operazione: uno per ogni metodo di `$` che non è già un engine event (62: `fs.read`, `http.fetch`, `ui.toast`...); permette di sorvegliare le chiamate `$` di un altro mod. [verificato 2.1.296] | 03 par. 5 |
| noun event | evento di noun | Evento `<noun>.<metodo>` dei noun aggiunti dai plugin a `$`. | 03 par. 5.3 |
| typed tool | tool tipizzato | Uno dei 79 tool built-in del d.ts di riferimento, per cui `e.tool === 'Bash'` restringe il tipo di `e`. | 03 par. 6 |
| matcher | matcher | Secondo argomento di `on`: parziale di `e` a qualsiasi profondità (valore esatto, RegExp, array = uno qualunque, oggetto = parziale). `*` e le negazioni non selezionano `telemetry.*`. | 03 par. 2 |
| `next` | `next` | Terzo argomento di un hook: passa l'evento agli hook più interni e restituisce il loro risultato; proprietà `called`, `signal`, `budget`, `to`, `trace`, `origin`. Si chiama al più una volta. | 03 par. 1.3 |
| `next.to` | `next.to` | Salto verso un tier più interno, riservato ai plugin di `prependPlugins` e `appendPlugins`. | 03, 08 par. 3 |
| tier | tier (livello) | Posizione nella catena: `prepend`, `user`, `append`, `builtin`, `core` (`TIERS`), dal più esterno. La posizione di `sec-default` tra i tier è un punto aperto: web per primo, d.ts `builtin` al quarto posto. [dedotto] | 01 par. 4, 03 par. 1.5, 08, 10 |
| `deny` / `ask` / `drop` | rifiuto / domanda / scarto | Risposte che rifiutano: `{ deny }` (tool, config, agente), `{ ask }` (permesso classico), `{ drop }` (prompt). Contano solo se restituiti prima di `next`. | 03 par. 1.8 |
| `.catch` | gestore di guasto | Gestore agganciato a una registrazione, 1 s, senza chiamate `$`, che risponde quando l'hook lancia o sfora; idioma fail-closed: `next.called ? next(e) : { deny }`. | 03 par. 1.9, 08 par. 8 |
| fail-closed / fail-open | fallire chiuso / aperto | Un hook rotto è SALTATO (fail-open) per default; con `.catch` che nega si ottiene fail-closed. | 03 par. 1.8-1.9 |
| streaming hook | hook in streaming | Hook di `turn.step` o `process.spawn`: `async function*` che produce i chunk e restituisce il risultato. | 03 par. 7 |
| `session.start` | avvio di sessione | Evento in cui si registrano tool, comandi, agenti e timer; deve essere idempotente; non scatta dopo `/clear`, `/resume`, `/branch`. | 03 par. 8, 06 |
| `classic.SessionStart` | avvio classico | Evento con `source` (`startup`, `clear`, `resume`, `fork`...) usato per ripristinare lo stato dopo `/clear`, `/resume`, `/branch`. | 06 par. 2.6 |
| managed PreToolUse | PreToolUse gestito | Hook di `settings` dell'organizzazione; blocco definitivo che precede i mod. | 03 par. 1.6, 08 par. 6 |

## 4. Oggetto `$`, stato e contratti

| Termine | Italiano | Definizione | Dove |
| :- | :- | :- | :- |
| `$` | oggetto `$` | Interfaccia che l'engine passa a ogni hook: 21 noun (`ui`, `fs`, `store`, `state`, `model`, `process`, `http`, `tool`, `command`...). Ogni chiamata è un evento. | 04 par. 1 |
| noun | noun (nome di `$`) | Un namespace di `$` come `$.fs`; i plugin ne aggiungono con `engine.create`. | 04, 06 par. 6 |
| `engine.create` | creazione di `$` | Hook che costruisce `$` e permette di aggiungere un noun custom; uno per plugin, senza `.catch` né chiamate `$`. | 06 par. 6 |
| contract | contratto | File `.d.ts` autosufficiente (`"types"` nel manifest) che dichiara `PluginState` e i noun custom fondendoli in `EngineInterface`. | 06 par. 2.7, 6.3 |
| `PluginState` | tipo dello stato | Interfaccia, nel contratto, che elenca i valori di `$.state` per plugin e chiave. | 06 par. 2.7 |
| `$.state` | stato di sessione | Valori versionati, reattivi, tenuti dall'host per la sessione; solo il proprietario scrive. Si azzerano con `/clear`. | 06 par. 2 |
| `$.store` | store persistente | JSON su disco condiviso tra sessioni, 4 MiB in tutto, `get`+`set` non atomico. | 06 par. 4 |
| `atom` / `read` / `update` | atom, lettura, aggiornamento | Helper reattivi: `atom({ plugin, key } as const, iniziale)`, `read($, atom)` (iscrive il disegno), `update($, atom, fn)`. Più `derive`, `memberOf`, `StateFamily`. | 06 par. 3 |
| `ifVersion` | versione attesa | Parametro di scrittura per l'aggiornamento condizionale (CAS) di un valore di stato. | 06 par. 2, 11 P2 |
| scan / `calls:` | scansione / elenco delle chiamate | Righe di `claude plugin validate` che elencano gli eventi agganciati e le chiamate `$` trovate nel sorgente. | 07 par. 3.2, 08 par. 2.4 |
| deferred tool | tool differito | Tool registrato con `isDeferred` (predefinito): il modello vede solo il nome e carica lo schema tramite ToolSearch; `isDeferred: false` mette lo schema subito. [verificato 2.1.296] | 04 par. 2 (`tool`) |
| `realPath` | percorso reale | Campo di `$.fs.stat(path, { resolve: true })`: dove atterra il percorso dopo link e alias; base delle guardie di percorsi. | 04, 09 par. 9 |

## 5. Interfaccia

| Termine | Italiano | Definizione | Dove |
| :- | :- | :- | :- |
| `ui.render` | evento di disegno | Evento il cui hook restituisce un albero di elementi (o `next(e)`); deve essere puro: niente I/O né scritture di stato. | 05 par. 1 |
| element | elemento | Componente da `$.ui.resolve(e)` (15 componenti, tra cui `Box`, `Text`, `Button`, `Input`, `Select`, `Code`, `Markdown`, `Svg`, `Raster`, `Image`, `Client`). | 05 par. 2 |
| pane | riquadro (pane) | Pannello laterale aperto con `$.ui.open`; da 144 colonne se non richiesto dall'utente (110 dopo la prima apertura manuale); `{ isPlaced }` dice se è stato mostrato. | 05 par. 6 |
| band | banda (`AbovePrompt`) | Fascia sopra il prompt; si avvolge `await next(e)` per non cancellare gli altri mod e si cede su `hasSurvey`. | 05 par. 7 |
| `bodyColumns` | colonne del corpo | Larghezza utile in cui un `Pane` o `AbovePrompt` disegna; su cui dimensionare l'albero. | 05 par. 6-7 |
| `Client` | modulo client | Modulo eseguito sul thread di disegno, con stato proprio; non su vscode e mobile; tetto 20.000 nodi. | 05 par. 9.2 |
| fold (coalescenza) | fusione dei ridisegni | Le richieste di ridisegno più ravvicinate di 10 al secondo (30 per pane e banda visibili) si fondono. | 05 par. 9 |
| toast / status | avviso / stato | Messaggi brevi (`$.ui.toast`, `$.ui.status`, `$.ui.notify`); il toast dura 4 s salvo `timeoutMs`. | 05 par. 11 |

## 6. Test, validazione e distribuzione

| Termine | Italiano | Definizione | Dove |
| :- | :- | :- | :- |
| validator | validatore statico | `claude plugin validate`: legge il sorgente senza eseguirlo; la stessa analisi gira nel loader. Esce con 0 o 1; `--strict` trasforma gli avvisi in errori. | 07 par. 3 |
| `gatingHooks` | hook che possono rifiutare | Elenco del rapporto JSON di `validate` con `hasCatch` per ogni hook che può rifiutare. | 07 par. 3.3, 08 |
| test kit | kit di test | `claude plugin test` con `claude-code/testing`: esegue i `*.test.ts` nel motore con eventi finti (`on`, `mock.*`, `tier`). Un hook che lancia è saltato e il test può passare lo stesso. | 07 par. 4 |
| generated types | tipi generati | `.claude-plugin/types/` scritto dal motore solo per cartelle che la sessione sorveglia; base di `tsc -p`. | 02 par. 8, 07 par. 5 |
| `tsc -p` | controllo dei tipi | Compilazione senza emissione con il tsconfig esteso da `.claude-plugin/types/tsconfig.json`; non vede le chiavi di `options`. | 07 par. 5 |
| bundling | bundle in un file | Produzione di un solo file con bun quando servono librerie npm; `register` deve restare una dichiarazione `function`/`const` di primo livello. | 09 par. 5 |
| BOM | BOM | Marca U+FEFF a inizio file; in `hooks.json` rompe il caricamento dell'intero plugin. | 09 par. 8.1 |

## 7. Sicurezza e governance

| Termine | Italiano | Definizione | Dove |
| :- | :- | :- | :- |
| `sec-default` | guardia integrata | Mod built-in dell'organizzazione che protegge hook gestiti, system prompt, istruzioni gestite, impostazioni e tool MCP gestiti; non si spegne. | 08 par. 3 |
| managed settings | impostazioni gestite | Impostazioni imposte dall'organizzazione (`allowManagedModsOnly`, `prependPlugins`, `appendPlugins`, `disableAllHooks`). | 08 par. 4 |
| policy mod | mod di policy | Mod che governa altre mod o tool (per esempio con `plugin.register` e op event). | 08 par. 5 |
| trust prompt | richiesta di fiducia | Prompt alla prima apertura di una cartella che carica codice di mod. | 08 par. 2 |
| prompt injection | prompt injection | Testo non fidato (output di tool, file) che prova a dare istruzioni al modello; `e` e gli argomenti di tool sono dati non fidati. | 08 par. 11 |

## 8. Pattern ricorrenti

| Termine | Italiano | Definizione | Dove |
| :- | :- | :- | :- |
| pure core + adapter | nucleo puro e adattatore | Tutta la logica in funzioni da dati a dati; un solo file tocca `$` (l'adapter) e passa un oggetto host. | 11 P1 |
| host binder | host costruito nell'hook | Oggetto di funzioni freccia costruito dentro l'hook a partire da `$`, perché il validatore non segue `$` attraverso un `import`. | 11 P1 |
| ledger | registro di audit | Registro versionato in `$.store` (una chiave per elemento) con migrazione di schema. | 11 P13, esempi/01 |
| mirror | istantanea per il `.catch` | Copia della decisione di policy tenuta pronta perché il `.catch` (1 s, senza `$`) possa decidere. | 11 P12 |
| sidecar daemon | daemon laterale | Processo locale avviato con `$.process.run` e raggiunto con `$.http.fetch` per ciò che il modulo non può fare (SQLite, file watcher). | 11 P6 |
| scheletro | scheletro minimo | Mod di partenza con guardia, comando e stato: `../esempi/base/00-scheletro-minimo/`. | 16, esempi/base |

## 9. Lacune e punti da verificare

- Le definizioni sono sintesi: dove una voce e il documento di rimando divergono vale il documento.
- I rimandi ai paragrafi seguono la numerazione dei file al 2026-10-10; se un file viene riorganizzato vanno ricontrollati.
- La posizione di `sec-default` tra i tier resta non risolta (web per primo, d.ts `builtin` al quarto posto) e la voce `tier` la riporta come [dedotto].
- Alcuni termini italiani (nucleo puro, adattatore, fusione dei ridisegni) sono convenzioni della KB e non compaiono nella documentazione ufficiale.
- L'elenco dei componenti, dei tier e dei noun segue il d.ts 2.1.296 e cambia con le build: controllare con la procedura del file 14.

## 10. Riferimenti incrociati

- Architettura e limiti: [01_panoramica_architettura.md](01_panoramica_architettura.md)
- Struttura del plugin: [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md)
- Eventi: [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md)
- `$`: [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md)
- Interfaccia: [05_ui_rendering.md](05_ui_rendering.md)
- Stato e noun: [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md)
- Test: [07_test_validazione_debug.md](07_test_validazione_debug.md)
- Sicurezza: [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md)
- Packaging e Windows: [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)
- Compatibilità: [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md)
- Pattern: [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md)
- Repository: [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md)
- Idee: [13_idee_per_mod_complesse.md](13_idee_per_mod_complesse.md)
- Fonti: [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md)
- Scheda operativa: [16_cheatsheet.md](16_cheatsheet.md)
