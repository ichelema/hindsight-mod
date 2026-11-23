# 10 - Changelog e compatibilità

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: `appendice_note_ricerca_EN/01_official_docs.md`, `02_events_and_hooks.md`, `03_dollar_api_namespaces.md`, `04_ui_rendering.md`, `05_announcements_changelog_ecosystem.md` (fonte principale per cronologia, issue e fonti di terzi), `06_community_examples.md`, `07_practices_testing_security_windows.md`; skill `plugin-authoring` della build 2.1.296; prove eseguite su 2.1.296 (`claude plugin --help`, `validate`, `test`, sonda di nomi API, generazione dei tipi in headless, script di compatibilità).

**Leggimi prima**

- A cosa serve: cronologia 2.1.287-2.1.296, differenze tra documentazione web e build, versioni minime e matrice di compatibilità.
- Quando leggerlo: quando una cosa documentata non funziona, quando si cambia versione di Claude Code, o prima di rilasciare una mod che deve girare su più build.
- Prerequisiti: 01. In caso di divergenza vince la build 2.1.296.

Legenda dell'affidabilità:

| Etichetta | Significato |
| :- | :- |
| [verificato 2.1.296] | Eseguito sulla build 2.1.296, oppure dichiarato nel `claude-code.d.ts` / `reference.md` della build |
| [doc ufficiale] | CHANGELOG di `anthropics/claude-code`, documentazione web code.claude.com ("as of v2.1.287"), articolo di lancio, issue e repository pubblici |
| [dedotto] | Inferenza non provata |

Le righe del CHANGELOG sono parafrasi della nota 05 (che ha scaricato il file grezzo e le date dalla pagina changelog della documentazione); il file grezzo non riporta date. Ultima versione nel CHANGELOG al 2026-10-10: 2.1.296 (nessuna voce 2.1.297).

## Indice

1. [In breve](#1-in-breve)
2. [Cronologia versione per versione 2.1.287-2.1.296](#2-cronologia-versione-per-versione-21287-21296)
3. [Funzioni e versione minima](#3-funzioni-e-versione-minima)
4. [Cambiamenti che possono rompere o irrigidire un mod esistente](#4-cambiamenti-che-possono-rompere-o-irrigidire-un-mod-esistente)
5. [Cronologia precedente al lancio e comandi CLI](#5-cronologia-precedente-al-lancio-e-comandi-cli)
6. [Divergenze tra documentazione web e build 2.1.296](#6-divergenze-tra-documentazione-web-e-build-21296)
7. [Issue aperte rilevanti](#7-issue-aperte-rilevanti)
8. [Strategia di compatibilità](#8-strategia-di-compatibilità)
9. [Valutazione delle fonti di terzi](#9-valutazione-delle-fonti-di-terzi)
10. [Lacune e punti da verificare](#10-lacune-e-punti-da-verificare)
11. [Riferimenti incrociati](#11-riferimenti-incrociati)

---

## 1. In breve

- I mod sono nati il 2026-10-01 con la 2.1.287. Fino al 2026-10-09 (2.1.296) sono usciti dieci rilasci; otto hanno voci sui mod (2.1.291 e 2.1.294 no). Il testo della nota 05 dice "nove su dieci" ma la sua tabella ne mostra otto: vale la tabella. [doc ufficiale]
- La superficie API cresce a ogni rilascio (`$.ui.selection`, `agent.spawn` per teammate, `ceiling` e `agentId` su `tool.check`, `prompt.autocomplete`, `isDeferred`, `$.ui.notify`) e molte correzioni riguardano il rapporto tra mod utente, guard e plugin dell'organizzazione. [doc ufficiale]
- Tre cambiamenti possono rompere mod esistenti: moduli che leggono `$.state` tramite una `var` di primo livello ridichiarata o riassegnata sono rifiutati (2.1.292); un `expect` fallito dentro un hook di un test ora fa fallire `claude plugin test` (2.1.292); i file dei tipi non sono più scritti in `-p`/SDK (2.1.295). [doc ufficiale]
- Il d.ts scritto dalla build vince su ogni pagina web e su questa documentazione. Le pagine web sono "as of v2.1.287": tra web e build ci sono almeno quaranta divergenze catalogate (paragrafo 6). [verificato 2.1.296]
- Strategia consigliata: leggere sempre i tipi della propria build, dichiarare la versione provata, tenere un'istantanea dell'output di `validate` e rieseguire `validate`, `test` e `tsc -p` a ogni aggiornamento (paragrafo 8, con script verificato).

---

## 2. Cronologia versione per versione 2.1.287-2.1.296

Date dalla pagina changelog della documentazione: 2.1.296 il 9 ottobre; 2.1.295 e 2.1.294 l'8; 2.1.293 il 7; 2.1.292 e 2.1.291 il 6; 2.1.290 il 5; 2.1.289 il 3; 2.1.288 il 2; 2.1.287 l'1 ottobre; 2.1.286 il 30 settembre. [doc ufficiale]

### 2.1 Tabella riassuntiva

| Versione (data) | API / eventi aggiunti | Correzioni (mod) | Cambiamenti di comportamento / breaking | CLI `claude plugin ...` |
| :- | :- | :- | :- | :- |
| 2.1.287 (1 ott) | Lancio di Claude Mods; mod integrato `you-should-know`. Solo nelle docs: mod attivi di default, `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS` ignorata, `CLAUDE_CODE_PLUGIN_DIR_WATCH` | Reload sovrapposto al download di `--plugin-url` all'avvio corrompeva l'archivio in cache | Migliorati errori dei marketplace ed elenchi dei plugin | nessuna voce specifica |
| 2.1.288 (2 ott) | `$.ui.selection()` | Bottone di un mod che eseguiva l'azione di un altro dopo il riavvio; sessioni fullscreen che uscivano con errore fatale; pane vuoto con `Code` con diff non analizzabile; `tool.call` rompeva Bash e ricerca file nei sub-agent in worktree; sessioni in background chiuse da un reload; `--plugin-dir` senza "Configure options" | nessuno | `plugin test` non segnala più "spento da remoto" per un'impostazione salvata vecchia |
| 2.1.289 (3 ott) | `agent.spawn` per teammate; un agent id su tutti gli eventi dei plugin; stati idle e waiting in `$.agent.list()`; (docs) `ui.fault` | Mod installati che non caricavano nella prima sessione dopo un upgrade; regola `deny`/`ask` su parte annidata di comando composto non reggeva sopra l'approvazione di un mod su macchine gestite; valore di `ui.render` che faceva lanciare una riga chiudeva la sessione; un `Client` fallito ora fallisce da solo e solleva `ui.fault`; molte correzioni di pane, link, bordi e regioni a altezza zero; plugin utente che riscriveva le descrizioni degli strumenti di sign-in di un server MCP gestito | Messaggio più chiaro per l'autore quando una banda o un pane non si disegna (nomina il mod) | `validate` non salta più un plugin con manifest di marketplace nella stessa cartella, né fallisce il plugin di un marketplace Anthropic, e con `--json` elenca un `plugin.json` pulito; `list`/`eval`/`update` non mostrano più la copia vecchia di un plugin da cartella locale; hot reload per `--plugin-dir` con symlink |
| 2.1.290 (5 ott) | `serverToolUses` sul risultato di `turn.step`; `agentId` su `tool.check`; `ceiling` su domanda e verdetto di `tool.check`; tipi `ThemeKey` e `Color` | Hook con `.catch` scaricato (e `.catch` saltato) se teneva occupato il worker; risultato di `turn.step` con una chiamata scartata da fallback del modello; mod scaricato senza messaggio dopo reload fallito; `prompt.submit` che scarta dopo `next(e)` ignorato in silenzio; pane e banda ridisegnati all'infinito; **un mod utente poteva far scaricare un plugin dell'organizzazione o far saltare un controllo al guard (ora viene scaricato il mod utente)**; mod spenti per chi usa gateway senza account; testo multilinea non latino lungo che bloccava i ridisegni; `answer` vuota su `turn.complete` per sub-agent in auto mode | Testo lungo negli hook ora troncato e registrato invece che rifiutato; formula del rifiuto di `$.process.spawn` quando un altro mod nega dopo l'esecuzione del figlio; `plugin update` su plugin da directory stampa solo il motivo; la skill `plugin-authoring` stampa il comando di installazione e lo scrive nel README | `validate` elenca ogni hook registrato su un sito che può rifiutare e se ha `.catch` (`gatingHooks` in `--json`); `validate`/caricamento non rifiutano più un modulo che destruttura un'opzione con nome uguale a una funzione di primo livello; `plugin test` non rifiuta di partire dopo un upgrade per un'impostazione salvata vecchia |
| 2.1.291 (6 ott) | nessuna | nessuna (due correzioni di regressioni non dei mod) | nessuno | nessuna |
| 2.1.292 (6 ott) | Evento `prompt.autocomplete`; prompt caching su `$.model.complete` (`cache: true` su un blocco di testo); workflow agent nell'hook `agent.spawn` (con run e indice) | Un `deny` dopo `next(e)` su `config.set`/`state.set`/`env.set`/`agent.spawn` ora è riportato come fallimento per nome; hook con `.catch` saltato per chiamate fatte sotto la `$` di un altro mod; avvio accodato due volte alla sostituzione del worker; hook che chiamava `next(e)` e poi falliva in un turno interrotto lasciava passare la chiamata (ora rifiutata); caricamento lento con molte chiamate `$.state`; `tool.check` `allow` su un tool che richiede la risposta dell'utente saltava il dialog; drop e deny ignorati se il motivo supera 4096 caratteri; `tool.call` ora vede gli argomenti dopo la riparazione di parametri con nome sbagliato; **plugin dell'organizzazione scaricato se restituiva un nome `$` aggiunto da un mod utente (ora il mod viene scaricato)**; **una cache manomessa delle managed settings poteva spegnere o spodestare il plugin di policy**; chiamate a tool e interfaccia durante il riavvio del worker giravano senza hook di permesso né altri plugin; motivi di `deny` nascosti nelle righe Write/Edit/Read | Tag `<system-reminder>` nell'output degli hook escapati; nomi di agent limitati a 256 caratteri; **`plugin test` ora fallisce se un `expect` in un hook registrato dal test fallisce o se il motore rifiuta uno stub (prima passava in silenzio)** | `validate` non elenca più matcher e valori di state che il motore legge altrove; **moduli che leggono `$.state` tramite `var` di primo livello ridichiarata o riassegnata sono rifiutati**; `plugin install --marketplace <source>` |
| 2.1.293 (7 ott) | `isDeferred` su `$.tool.register` (`false` elenca lo schema del tool fin dall'inizio invece che dietro la ricerca); `mock.session` | Hook su `classic.*` saltati mentre il worker si riavvia | nessuno | `plugin test` falliva per mod che chiamano `$.session.append`; (fuori dai mod: `plugin eval` con Docker Desktop) |
| 2.1.294 (8 ott) | nessuna per i mod | Solo settings hook `prompt`/`agent` scritti in linguaggio naturale che lasciavano passare ciò che dovevano bloccare | nessuno | nessuna |
| 2.1.295 (8 ott) | `$.ui.notify` (notifica nativa che nomina il canale mittente); figli (stringhe, `Text`) in un `Button`; `onFailure: "block"` per settings hook comando e HTTP | Chiamate fatte da un mod durante un reload nel riavvio del worker non scavalcano più il `.catch` di un altro mod (rifiutate); input di tool molto annidato troncato in silenzio per un hook (il guard poteva passare contenuto non visto); moduli molto annidati con stack overflow; `plugin test` che passava un hook `session.append` che toglie blocchi tool-call/result/thinking che una sessione vera conserva; hot reload che perdeva salvataggi durante `/reload-plugins` o a ridosso del reload; domanda di hot reload ripetuta a ogni turno dopo un'approvazione senza risposta; prompt riscritto o scartato da `prompt.submit` ancora salvato come digitato nella cronologia; hot reload spento per la sessione quando un host SDK chiudeva la domanda (ora chiesta fino a 3 volte); sessioni cloud bloccate da un hook `session.receive` che chiedeva un permesso; `/model`, `/fast`, `/output-style`, canale di aggiornamento e tema che salvavano senza consultare l'hook `config.set` di un plugin; hook di plugin sincronizzati da claude.ai con errore di cartella mancante; un plugin con interfacce molto grandi che faceva scaricare un altro plugin se il worker si bloccava; **una cache manomessa delle managed settings faceva contare come gestito un plugin personale**; opzioni di plugin chiamate `constructor` o `prototype` | Il messaggio di "negato dopo l'esecuzione" ora dice che il tool è girato e un plugin ne ha trattenuto il risultato; i toast dei mod dell'organizzazione compaiono prima degli altri; **i file `.claude-plugin/types/` non sono più scritti in una cartella `--plugin-dir` in sessioni `-p`/SDK (solo dove un mod è in sviluppo)**; la skill `plugin-authoring` non dice più a sessioni senza terminale di eseguire comandi di terminale | `validate` aggiunge un avviso se il README non ha la riga di installazione (non cambia mai il codice di uscita, nemmeno con `--strict`) e nomina riga, causa e rimedio di una `var` di primo livello rifiutata; avviso su `plugin install/enable/disable` e `marketplace add` se il file di settings di destinazione non carica |
| 2.1.296 (9 ott) | nota in `/plugin` per un plugin i cui hook sono esclusi perché un altro plugin abilitato ha lo stesso nome | Esc o interruzione durante un hook `UserPromptSubmit` o un `prompt.submit` terminava sessioni headless, cancellava il prompt o lasciava passare il prompt non controllato; `$.agent.register` non riesce più da un hook ancora in corso dopo che il mod è stato ricaricato o rimosso; `$.http.fetch` rifiutava `HEAD` se `Content-Length` superava il limite di 4 MiB; i metodi `$` serviti da un plugin giravano nella cwd della sessione principale invece che in quella dell'agent chiamante; hook `SessionStart` di un plugin caricato in ritardo saltati se un plugin con lo stesso nome era già girato; marketplace e segreti di plugin chiamati `constructor`/`prototype` | nessuno specifico | `marketplace add` rifiuta chiaramente nomi come `constructor` |

Tutte le righe: [doc ufficiale] (CHANGELOG di `anthropics/claude-code`). Presenza nella build 2.1.296 delle funzioni elencate come aggiunte: verificata per `prompt.autocomplete`, `ui.fault`, `prompt.mention`, `session.measure`, `$.ui.selection`, `$.ui.notify`, `$.session.surfaces`, `$.session.version`, `$.tool.register` con `isDeferred`, `$.model.complete` con blocchi `cache`, `mock.session` e `claude plugin install --marketplace`. [verificato 2.1.296]

### 2.2 Come leggere questa cronologia

- Cadenza di circa un rilascio al giorno, con concentrazione delle correzioni sul rapporto "mod utente contro organizzazione/guard" (2.1.289, 2.1.290, 2.1.292, 2.1.295). I PR pubblici di `sec-default` (#97334, #97688, #99137, #99540 aperti) sono coerenti, ma la mappa PR-rilascio non è dichiarata. [dedotto]
- Il CHANGELOG riporta il lancio in sole due righe: per ricostruire l'API vale il d.ts della build, non il CHANGELOG. [doc ufficiale]
- Alcune aggiunte (`$.ui.selection`, `isDeferred`, `session.append`) corrispondono a richieste del thread pre-lancio #91870: il nesso causale non è confermato. [dedotto]
- Le righe "classic.*" sono fragili: 2.1.293 ha corretto hook `classic.*` saltati durante un riavvio del worker, e la issue aperta #100869 segnala che `classic.*` non arriva affatto al modulo sulla 2.1.295 (paragrafo 7). [doc ufficiale]

---

## 3. Funzioni e versione minima

Un hook su un evento che non esiste nella build installata fa fallire `validate` con `"<evento>" is not an event` e il mod non carica: la versione minima di un mod è la maggiore tra quelle delle funzioni che usa. Tabella basata sul CHANGELOG (le funzioni non elencate esistono dal lancio 2.1.287 o la loro data non è nel CHANGELOG): [doc ufficiale]

| Funzione | Versione minima | Presente in 2.1.296 |
| :- | :- | :- |
| Mod, `register(on, options)`, eventi principali | 2.1.287 (Desktop 2.1.286) | sì |
| `$.ui.selection()` | 2.1.288 | sì [verificato 2.1.296] |
| `agent.spawn` per teammate, agent id sugli eventi, stati idle e waiting in `$.agent.list()` | 2.1.289 | sì |
| `ui.fault` | 2.1.289 (docs) | sì [verificato 2.1.296] |
| `serverToolUses` su `turn.step`; `agentId` e `ceiling` su `tool.check`; tipi `ThemeKey` e `Color` | 2.1.290 | sì |
| `gatingHooks` in `validate --json` e righe `gating hook with/without .catch:` | 2.1.290 | sì [verificato 2.1.296] |
| `prompt.autocomplete`; `cache: true` in `$.model.complete`; workflow agent in `agent.spawn`; `claude plugin install --marketplace` | 2.1.292 | sì [verificato 2.1.296] |
| `isDeferred` in `$.tool.register`; `mock.session` | 2.1.293 | sì [verificato 2.1.296] |
| `$.ui.notify`; figli di `Button`; `onFailure: "block"` nei settings hook | 2.1.295 | sì [verificato 2.1.296] per `$.ui.notify` |
| Nota in `/plugin` per plugin con nome duplicato | 2.1.296 | sì |
| `prompt.mention`, `session.append`, `session.measure`, `$.session.surfaces`, `$.session.version` | data non riportata dal CHANGELOG | sì [verificato 2.1.296] |
| Attributo `userConfig` `options` (stringhe) | 2.1.271 | sì |
| `CLAUDE_CODE_PLUGIN_DIRS` | 2.1.280 | sì |
| `CLAUDE_CODE_PLUGIN_DIR_WATCH` | 2.1.287 | sì |

---

## 4. Cambiamenti che possono rompere o irrigidire un mod esistente

| Versione | Cambiamento | Sintomo in un mod esistente | Azione |
| :- | :- | :- | :- |
| 2.1.290 | Un drop di `prompt.submit` pronunciato dopo `next(e)` è riportato come fallimento per nome (prima ignorato in silenzio) | Riga di fallimento che nomina il mod | Decidere prima di chiamare `next(e)` |
| 2.1.292 | Un `deny` dopo `next(e)` su `config.set`, `state.set`, `env.set`, `agent.spawn` è riportato come fallito per nome | Come sopra | Idem |
| 2.1.292 | Moduli che leggono `$.state` tramite `var` di primo livello ridichiarata o riassegnata sono rifiutati (messaggio migliorato in 2.1.295: nomina riga, causa e rimedio) | Il mod non carica | Usare `const` o dichiarazioni non riassegnate; `{ plugin, key }` letterali nel file che le usa |
| 2.1.292 | `claude plugin test` fallisce se un `expect` dentro un hook registrato dal test fallisce o se il motore rifiuta uno stub | Test che prima passavano ora falliscono | Correggere le asserzioni o gli stub: erano errori nascosti |
| 2.1.292 | Tag `<system-reminder>` nell'output degli hook sono escapati; nomi di agent limitati a 256 caratteri | Testo con quei tag cambia | Non emettere tag di sistema dagli hook |
| 2.1.292 | `tool.call` vede gli argomenti dopo la riparazione di parametri con nome sbagliato | Un guard su un nome di parametro può ora vedere il nome corretto | Ritestare i guard sui parametri |
| 2.1.292 | `tool.check` `allow` su un tool che richiede la risposta dell'utente non salta più il dialog | Un mod che contava sull'approvazione automatica ora vede il dialog | Nulla da fare: è una correzione |
| 2.1.295 | Chiamate fatte durante un reload non scavalcano il `.catch` di un altro mod (rifiutate) | Chiamate `$` rifiutate subito dopo un reload se esiste un guard di un altro mod | Non fare chiamate `$` nel reload; ritentare |
| 2.1.295 | I file `.claude-plugin/types/` non sono più scritti in sessioni `-p`/SDK con `--plugin-dir` | CI che faceva `tsc -p` dopo `claude -p` non trova i tipi (issue #100837, #100736) | Paragrafo 8.2 |
| 2.1.295 | `config.set` consultato anche per `/model`, `/fast`, `/output-style`, canale di aggiornamento e tema | Un hook `config.set` che nega ora blocca anche questi | Controllare che il rifiuto sia voluto |
| 2.1.295 | Calcoli di `plugin test` su `session.append` più severi | Test che passavano con un hook che toglie blocchi tool-call/result/thinking ora falliscono | Non togliere i blocchi che una sessione vera conserva |
| 2.1.290 e 2.1.292 | Un mod utente non può far scaricare un plugin dell'organizzazione; viene scaricato il mod utente | Mod utente scaricato su macchine gestite | Non restituire da `engine.create` nomi già usati dall'organizzazione |

---

## 5. Cronologia precedente al lancio e comandi CLI

### 5.1 Cronologia (versioni dei comandi e delle variabili)

| Versione | Funzione | Fonte |
| :- | :- | :- |
| 2.0.12 | `/plugin validate` (primo comando di validazione) | [doc ufficiale] |
| 2.1.139 | `claude plugin details` | [doc ufficiale] |
| 2.1.145 | `claude plugin validate --strict` | [doc ufficiale] |
| 2.1.157 | `claude plugin init` | [doc ufficiale] |
| 2.1.259 | `claude plugin validate --json` | [doc ufficiale] |
| 2.1.260 | `/reload-plugins` in sessioni non interattive | [doc ufficiale] |
| 2.1.265 | Cartella di plugin con `--plugin-dir` | [doc ufficiale] |
| 2.1.269 | Righe `userConfig` in `/config`; `claude plugin eval` | [doc ufficiale] |
| 2.1.271 | `userConfig` con `options` per le stringhe | [doc ufficiale] |
| 2.1.275 | `/plugin install <plugin> --marketplace <source>` (dentro la sessione) | [doc ufficiale] |
| 2.1.280 | `CLAUDE_CODE_PLUGIN_DIRS` | [doc ufficiale] |
| 2.1.285 | `claude plugin configure <plugin>` | [doc ufficiale] |
| 2.1.270-2.1.286 | Accesso anticipato dei mod dietro `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS=1`; nessuna voce nel CHANGELOG | [doc ufficiale] |

Le voci del CHANGELOG da 2.1.280 a 2.1.286 non sono state recuperate dalla nota 01. Prima della 2.1.287 il CHANGELOG non contiene alcuna voce sui mod (ricerca di "hooks module", `FUNCTION_HOOKS`, "function hooks" senza risultati); un commento della 2.1.270 dice che `plugin test` non esisteva ancora. [doc ufficiale]

### 5.2 Sottocomandi `claude plugin` nella build 2.1.296

`configure`, `details`, `disable`, `enable`, `eval`, `init|new`, `install|i`, `list`, `marketplace`, `prune|autoremove`, `tag`, `test`, `uninstall|remove`, `update`, `validate`. [verificato 2.1.296] Non esiste un sottocomando `claude mods`. [verificato 2.1.296]

| Comando | Per i mod |
| :- | :- |
| `claude plugin validate <path> [--strict] [--json]` | Righe `hooks:`, `calls:`, `env reads/writes:`, `state reads/writes:`, `gating hook with/without .catch:`; `--json` con `gatingHooks` |
| `claude plugin test [dir]` | Esegue `*.test.ts(x)`; esce con 1 al primo fallimento; 5 s per test |
| `claude plugin details <name>` | Inventario dei componenti e costo token; per un mod con hook di funzione mostra `Hooks (0)` |
| `claude plugin init <name>` | Crea una skeleton in `~/.claude/skills/<name>/`; non è uno scaffold di mod (`<name>@skills-dir`) |
| `claude plugin install <plugin> [--marketplace <source>] [--config k=v] [-s scope] [-y]` | Installa; `--marketplace` aggiunge il marketplace se manca |
| `claude plugin tag [path]` | Crea un tag git `{name}--v{version}` e verifica che `plugin.json` e la voce di marketplace concordino |
| `claude plugin eval [target]` | Esegue suite di valutazione; avvisa di valutare solo plugin fidati |
| `claude plugin prune` | Rimuove dipendenze installate in automatico e non più necessarie |

---

## 6. Divergenze tra documentazione web e build 2.1.296

Le pagine web dei mod sono stampate "as of v2.1.287". Il d.ts della build dice "Written by Claude Code 2.1.296", e la pagina "Create a mod" stessa dice di fidarsi dei file generati più di qualunque pagina. Regola: vince la build. Colonna "Fonte": numero della nota di ricerca. [verificato 2.1.296]

### 6.1 Eventi e catena

| # | Tema | Documentazione web | Build 2.1.296 | Cosa fare | Nota |
| :- | :- | :- | :- | :- | :- |
| 1 | Eventi | Tabelle senza `ui.fault`, `prompt.autocomplete`, `prompt.mention` | Presenti nel d.ts; `prompt.mention` è un evento di tipo gating | Un guard sui percorsi deve coprire anche `prompt.mention` con `.catch` che nega | 02 |
| 2 | Tipo di fallimento | `next.error.kind` è `throw` o `timeout` | `HookFailure.kind` = `throw`, `timeout`, `re-entry` (con `cause: 'lent'`) | Gestire `re-entry` nel `.catch` (non chiamare `$` lì) | 02, 03 |
| 3 | Budget | 10 s hook, 1 s `.catch`, 1.5 s `session.end` | In più `lingerMs: 5_000` (quanto un hook può continuare dopo l'abort di `next.signal`) | Non lasciare lavoro in corso dopo l'abort | 02 |
| 4 | `ui.close` | Elencato fra gli eventi dell'interfaccia | Evento "op" (`{ value: void } o { deny }`) con `origin.kind` `plugin`, `person` o `unload` | Trattarlo come chiamata `$` | 02 |
| 5 | Eventi "op" | Tabelle dei metodi senza `ui.selection`, `ui.notify`, `session.surface` | Presenti come eventi | Possono essere intercettati | 02 |
| 6 | `session.start` | "Non dopo `/clear`, `/resume`, `/branch`" | "Never `/clear`"; si ripete su abilitazione, riavvio del worker, reload dei moduli cambiati (tutti se uno aggancia `engine.create`/`plugin.register`) | Copiare lo stato da `$.store` a `$.state` in `classic.SessionStart` con `{ source: ['clear','resume','fork'] }` | 02, 01 |
| 7 | Tier | Quattro gruppi (guard + prepend + altri mod dell'organizzazione; utente; append; altri built-in) più "un mod gira prima dei mod che elenca in `dependencies`" | Cinque tier `prepend`, `user`, `append`, `builtin`, `core`; il d.ts non menziona l'ordinamento per `dependencies` | Non dipendere dall'ordine di `dependencies` oltre la documentazione; posizione di `sec-default` non risolta (web: per primo; d.ts: `builtin` al quarto posto; ipotesi `prependPlugins` non provata) | 02 |
| 8 | `tool.describe` | "Una volta per tool, al primo invio" | Due volte per un tool MCP dietro la ricerca (testo breve poi quello caricato); `isDeferred` | Rendere la risposta stabile (la cache del prompt) | 02 |
| 9 | `session.measure` | "Dopo ogni turno e quando cambia la percentuale usata di un limite del piano" | "Dopo ogni turno del thread principale e quando una finestra di rate-limit si sposta di un punto intero" | Non assumere frequenza fissa | 02 |
| 10 | `next.to` | Solo un mod in `prependPlugins` o `appendPlugins` | "Un hook gestito": `prepend` può nominare `append`, `builtin`, `core`; `append` solo `core` | Coerente | 02 |

### 6.2 API `$`

| # | Tema | Documentazione web | Build 2.1.296 | Cosa fare | Nota |
| :- | :- | :- | :- | :- | :- |
| 11 | `$.ui` | `resolve, invalidate, open, close, panes, focus, scroll, toast, status, log, notice, ask, copy, blit` | In più `notify` e `selection` | Usarli solo da 2.1.288 (`selection`) e 2.1.295 (`notify`) | 03, 04 |
| 12 | `$.session.surface` | Non nella tabella | Deprecato: usare `surfaces()` | Usare `surfaces()` | 03 |
| 13 | `$.fs.list` | Voci `{ name, kind, size, isLink }` | In più `mtimeMs` | Ordinare per `mtimeMs` senza `stat` | 03 |
| 14 | `$.store` | Posizione `~/.claude/plugins/store/`, scadenza `cleanupPeriodDays`, condiviso da tutte le sessioni | Il d.ts dice solo "kept between sessions and hot reloads" | Fidarsi della documentazione web su posizione e condivisione (testimoniato anche da ctx-handoff) | 03, 06 |
| 15 | Vita di `$.state` | Si azzera a `/clear`, `/resume`, `/branch` | Il d.ts dice solo "for the session, survives a hot reload" | Trattare lo stato come azzerato in quei casi | 03 |
| 16 | `$.ui.ask` | Righe "Chat about this" e rifiuto in quel caso | Il d.ts: rifiuta se chiuso e in `-p` | Prevedere il rifiuto e una politica headless | 03 |
| 17 | Timer | "Niente `setTimeout`" | `setTimeout`, `setInterval`, `clearTimeout` esistono e funzionano | Usare comunque `$.clock` (si ferma al reload) | 07 (sonda `/globals`), 01, 03 |

### 6.3 Interfaccia e rendering

| # | Tema | Documentazione web | Build 2.1.296 | Cosa fare | Nota |
| :- | :- | :- | :- | :- | :- |
| 18 | Superfici | Due (`terminal`, `desktop`) | Quattro (`terminal`, `desktop`, `mobile`, `vscode`); `Svg` su desktop/vscode/mobile; `Input`/`Select` anche su vscode; `Client` solo terminale e desktop | Ramificare sulle quattro; non assumere che vscode/mobile disegnino (#99401) | 04, 01 |
| 19 | Limiti di testo | 10000 caratteri per `Text`, `Code`, `Markdown` | 100000 in totale per disegno; solo nomi, chiavi e id restano a 10000 | Usare 100000 come limite totale | 04 |
| 20 | Larghezza del pane | Tenere la prima riga più corta di due celle per il segno di chiusura | `bodyColumns` è già libero dai segni del motore (segno di chiusura su una riga del telaio, banda meno cinque colonne a destra) | Il consiglio è obsoleto | 04 |
| 21 | `scroll.bodyRows` inline | Conta solo le righe visibili | È le righe della stanza, non quelle visibili; inline il telaio si adatta all'albero | Usare la definizione della build | 04 |
| 22 | Elemento mancante nella superficie | "Claude Code disegna la sua versione del sito" | Un elemento omesso disegna un frammento; chiamare un costruttore mancante produce una colonna vuota che valida; un nodo costruito a mano di `Svg`/`Raster`/`Image` è rifiutato | Non contare sul ripiego del motore | 04 |
| 23 | Eventi dell'interfaccia | `ui.render`, `ui.resolve`, `ui.press/input/select`, `ui.focus/scroll`, `ui.close`, `ui.message` | In più `ui.fault`, `ui.open`, `ui.panes`, `ui.invalidate`, `ui.blit`, `ui.copy`, `ui.log`, `ui.toast`, `ui.notify` | Sono intercettabili | 04 |
| 24 | Props di `Button` | `key, label, onPress, hotkey, plain, dimColor, autoFocus, action` | In più `variant` (`primary`/`secondary`), `role` (`dismiss`), `hover`, figli (stringhe, `Text`, dal 2.1.295) | | 04 |
| 25 | `holdToasts` | "Trattiene i toast fino alla chiusura del pane" | "Finché il pane è quello mostrato la superficie trattiene ogni toast transitorio" | | 04 |
| 26 | Frequenza di ridisegno | 30 al secondo per pane e banda visibili | "Trenta nel terminale per il pane mostrato, la banda espansa e l'hint del prompt" | | 04 |
| 27 | Stato di un disegno | Tutorial con variabili di modulo e `$.ui.invalidate` | "State a drawing draws from belongs in `$.state`, not a module variable (a hot reload loses those)" | Usare `$.state` | 04 |
| 28 | JSX | Una frase | Globali `h` e `Fragment`, namespace `JSX`, chiavi `tsconfig`, regola del pragma | Non dichiarare né importare `h`/`Fragment` | 04 |
| 29 | Maniglia di `$.ui.mount` nei test | `press, input, select, find, unmount` | In più `drawn, findAll, key, pointer, post, advance, resize, redraw`; superfici di montaggio anche `vscode` e `mobile` | | 04, 01 |
| 30 | Props dei siti | `AssistantMessage` "il testo della risposta" | Props esatte (`isFirstOfReply`, `isSummary`, `onScreen`, ...) | Leggere il d.ts | 04 |

### 6.4 File, comandi e pacchetti

| # | Tema | Documentazione / repository | Build 2.1.296 | Cosa fare | Nota |
| :- | :- | :- | :- | :- | :- |
| 31 | Scrittura dei tipi | "Scritti a ogni caricamento da `--plugin-dir`" | Dal 2.1.295 solo dove un mod è in sviluppo; mai in `-p`/SDK | Paragrafo 8.2 | 01, 05 |
| 32 | `/plugin-types` | Il README del repository e l'intestazione del d.ts lo nominano | Le pagine web non lo menzionano; i tipi si scrivono da soli | Ignorarlo | 01 |
| 33 | README del repository | "Hooks modules load only where function hooks are enabled" | I mod sono attivi di default dal 2.1.287 | Il README è obsoleto | 01 |
| 34 | `mods/types/claude-code.d.ts` nel repository | Firmato 2.1.271 (nota 01) o 2.1.277 (nota 06), 13186 righe | La build scrive 2.1.296 | Mai usare la copia del repository per la revisione | 01, 06 |
| 35 | Simboli di `validate` | Documentazione con `✔` e `❯` | `√` e `>` | Confrontare le parole, non i simboli | 07 |
| 36 | `modules` | "Un array con un solo percorso" | Una seconda voce è rifiutata: ``modules: hooks.json `modules` names one hooks module per plugin; a second entry is refused`` | Una voce e `import` relativi | 01, verificato |
| 37 | Campo `types` del manifest | Assente dalla tabella dei campi di `manifest-reference`, documentato nella pagina interface, nell'intestazione del d.ts e nel manifest di `telemetry` | Accettato | | 01 |
| 38 | `claude plugin init` | Pagine che lo citano come scaffold | Crea `~/.claude/skills/<name>/` (non un mod) | Non usarlo per un mod | 01, verificato |
| 39 | Prefissi riservati | Documentazione generica | Rifiutati i nomi che iniziano per `claude-`, `anthropic-`, `anthropics-`, `cc-plugin-`, i nomi `claude`, `anthropic`, `anthropics`, `claude-code`, `claude-mods` e "official" accanto a "claude"/"anthropic" | Scegliere un nome neutro | 07 |
| 40 | Versione Desktop | L'articolo di lancio non dà numeri di versione | Il minimo del Desktop (2.1.286) è solo nella documentazione | | 01, 05 |

---

## 7. Issue aperte rilevanti

Stato al 2026-10-10 (repository `anthropics/claude-code`). Per #91870, #99401, #100575, #100843 e #100869 la nota 05 ha letto la pagina; le altre voci vengono da elenchi di ricerca (titolo, etichette, data) e possono essere troncate. [doc ufficiale]

### 7.1 Bug e regressioni

| Issue | Data / versione | Sintomo | Impatto per chi scrive un mod |
| :- | :- | :- | :- |
| #100869 | 2026-10-09, 2.1.295, bug | Gli eventi `classic.*` (`classic.Stop`, `classic.PreToolUse`, `classic.Notification`, `classic.PermissionRequest`) non arrivano mai a un modulo hooks, mentre i settings hook scattano e `validate` accetta l'hook | Tenere un settings hook come rete di sicurezza (il workaround del segnalante) |
| #100575 | 2026-10-08, 2.1.294 | In auto mode una `$.tool.call` annidata di un plugin è rifiutata se non c'è una regola allow che corrisponda; stessa classe di #99214 per `$.mcp.call` | Un mod che orchestra tool in auto mode ha bisogno di regole allow |
| #100843 | 2026-10-09, 2.1.295, Windows | Il built-in `you-should-know` non esegue mai i suoi controlli nella tab Code di Desktop, mentre in terminale funziona | Atteso: i mod di sessione laterale su Windows Desktop possono non girare |
| #99401 | 2026-10-04, `platform:vscode`, 2.1.288 | Il pannello chat di VS Code non disegna `AbovePrompt`/`Pane`; `$.session.surfaces()` restituisce `[]`; `$.ui.open` dichiara "placed" senza mostrare | Prevedere il ripiego su `$.ui.log` o sul testo di un comando |
| #100837 | 2026-10-09, Windows, regressione | La 2.1.295 non scrive più `.claude-plugin/types/` in caricamento headless | CI che faceva `tsc -p` dopo `claude -p` (paragrafo 8.2) |
| #100736 | | Richiesta di un modo headless per scrivere i tipi in CI | Idem |
| #100938 | 2026-10-09, regressione | Un prompt scartato da `prompt.submit` torna nella casella dopo un testo riempito da un hook | Attenzione agli hook `prompt.fill` combinati con `prompt.submit` |
| #100929 | | `claude plugin test` fallisce per la `$.ui.focus` del plugin stesso ("no implementation for ui.focus") | Fornire uno stub `ui.focus` nei test |
| #100926 | | `$.config.list()`/`set` non mostrano le righe `userConfig` del plugin finché non si esegue `/reload-plugins` | Ricaricare dopo l'installazione |
| #100443 | | `prompt.edit` non scatta per un incolla compresso | Non contare su `prompt.edit` per il testo incollato |
| #100699 | | Un fork spawnato da un plugin non riusa mai la cache del prompt del genitore | Costo pieno per `$.model.fork` da un plugin |

### 7.2 Superfici e interfaccia (solo titolo)

#99265 Desktop disegna la banda `AbovePrompt` di un mod in una sola chat per volta; #99449 pane fissi o con scorrimento indipendente su Desktop; #99502 consegnare i tasti freccia a un pane o `Client` con il focus; #100202 permettere a un mod di portare in vista il pane Browser di Desktop; #100418 (iOS) motivo di scarto del plugin, `ui.log` e toast non mostrati nell'app mobile via Remote Control; #100797 Desktop ricostruisce un `Svg` invariato a ogni ridisegno di `AbovePrompt`; #100654, #100637, #100651 bug di puntatore, `Client`, `Raster` e pressione di pane nel terminale. [doc ufficiale]

### 7.3 Richieste di funzioni

#100916, #100917, #100918 supporto ai workflow agent in `agent.spawn`, `turn.complete`, `$.agent.list()` (2.1.292 ha dato i workflow agent a `agent.spawn`); #100801 e #100802 controllo dei font; #100789 una riga di banda per plugin; #100794 e #100798 pane su Desktop; #100766 separare le scritture di cache da 5 minuti e da 1 ora nell'uso di `turn.step`; #100756 icona su `Button`; #100847 sito di rendering `PromptAttachment`. [doc ufficiale]

### 7.4 Limiti pre-lancio riportati in #91870 (versioni 2.1.270-2.1.282, forse già risolti)

Un modulo collega al massimo 512 file; fail-open sul timeout (richieste di `failMode`); comandi di `$.command.register` rifiutati su Remote Control; nessun evento al superamento delle soglie di rate-limit; `$.session.usage()` perde `tokens` dopo un'interruzione; `$.ui.log` unico canale di log (riga visibile); un mod in `~/.claude/skills/` che non si ricaricava a caldo. Parte è stata affrontata (`.catch`, `$.ui.log(..., { to: 'debug' })`, `session.measure`): per voce non confermato. [doc ufficiale]

### 7.5 Numeri

Totali delle ricerche GitHub, non verificati a mano: 83 issue aperte con etichetta `area:plugins` che contengono "mod" create dal 2026-10-01; 87 risultati per "mods" nello stesso periodo; 31 issue aperte per "hooks module"; 198 risultati per la frase `register(on` dal 2026-09-01. [doc ufficiale]

---

## 8. Strategia di compatibilità

### 8.1 Principi

1. La fonte di verità è il d.ts scritto dalla build che esegue il mod. Anthropic stessa dice che gli eventi e i metodi possono cambiare tra rilasci e che i file generati prevalgono su qualunque pagina. [doc ufficiale]
2. Un mod dichiara nel README la versione di Claude Code provata e l'output completo di `claude plugin validate`. [doc ufficiale]
3. La versione minima dipende dagli eventi e dalle chiamate usati (paragrafo 3): un evento ignoto fa fallire il caricamento, non lo degrada. Per supportare più versioni, tenere versioni separate del mod (tag `{name}--v{version}` con `claude plugin tag`) invece di rami condizionali. [dedotto]
4. Un `$.session.version()` è disponibile a runtime per scegliere comportamenti; non può però nascondere un nome di evento ignoto, perché i nomi di `on()` sono letterali analizzati prima di eseguire. [verificato 2.1.296 per i letterali; dedotto per la conclusione]
5. Le fonti di terzi (README del repository, pagine web, articoli) non sostituiscono il d.ts: vedi paragrafo 6.

### 8.2 Ottenere il d.ts della propria build

Dal 2.1.295 `.claude-plugin/types/` è scritto solo dove un mod è in sviluppo (sessione che ricarica a caldo) e non in `-p`/SDK. Ricetta headless verificata su 2.1.296: [verificato 2.1.296]

```bash
echo '{"type":"user","message":{"role":"user","content":"/ping"}}' > in.jsonl
CLAUDE_CODE_PLUGIN_DIR_WATCH=1 claude -p --input-format stream-json \
  --output-format stream-json --verbose --plugin-dir ./mio-mod < in.jsonl
tsc -p ./mio-mod        # usa il tsconfig che il motore aggiunge alla radice del mod
```

Effetti osservati: creati `.claude-plugin/types/claude-code/`, `claude-code-tools/`, `claude-code-mcp/`, `.claude-plugin/types/tsconfig.json` e un `.gitignore`, più un `tsconfig.json` alla radice che estende quello generato; il turno `/ping` non raggiunge il modello (`num_turns` 0, costo 0). La prima riga di `claude-code/index.d.ts` dice `// Written by Claude Code 2.1.296.`. Con quel `tsconfig`, `hooks/register.ts` di un mod compila pulito (inclusa la restrizione di `e.command` su `Bash`), mentre i test scritti nello stile della documentazione falliscono il controllo stretto (stub `{ value: undefined }` per `command.register`, `$.command.run` senza `origin` e `presentation`): o si tipizzano i test, o si esclude `tests` dall'`include`. [verificato 2.1.296]

Alternative: il d.ts incluso nella skill `plugin-authoring` della build (il percorso varia per installazione; su Windows non è stato rilevato), una sessione di sviluppo interattiva con `--plugin-dir`. Non usare la copia in `mods/types/claude-code.d.ts` del repository. [dedotto per il percorso su Windows]

### 8.3 Controllo di compatibilità in CI (script verificato)

Script `compat-check.sh` (Linux, macOS, Git Bash; richiede `jq`): controlla la versione minima, `validate --strict`, i guard senza `.catch`, la superficie API contro un'istantanea (le righe `>` di `validate`) e infine i test. Provato su 2.1.296: riesce con un mod pulito, esce con 3 per un guard senza `.catch` e con 4 se la superficie API cambia. [verificato 2.1.296]

```bash
#!/usr/bin/env bash
# Uso: compat-check.sh <cartella-del-mod> [--update]
set -euo pipefail
mod="${1:?cartella del mod}"; snap="$mod/tests/validate.snapshot.txt"
min="2.1.296"                                  # versione minima provata
have="$(claude --version | awk '{print $1}')"
if [ "$(printf '%s\n%s\n' "$min" "$have" | sort -V | head -n1)" != "$min" ]; then
  echo "Claude Code $have e' piu' vecchio di $min" >&2; exit 2
fi
claude plugin validate "$mod" --strict > /dev/null          # 1. forma del manifest e del modulo
bad="$(claude plugin validate "$mod" --json | jq -r '.contents[].gatingHooks[] | select(.hasCatch | not) | .hook')"
if [ -n "$bad" ]; then echo "guard senza .catch:"; echo "$bad"; exit 3; fi   # 2. guard fail-open
claude plugin validate "$mod" | grep '^  > ' | sed 's/^  > //' > "$mod/.validate.now"   # 3. superficie API
if [ "${2:-}" = "--update" ]; then mv "$mod/.validate.now" "$snap"; echo "snapshot aggiornato"; exit 0; fi
if ! diff -u "$snap" "$mod/.validate.now"; then echo "superficie API cambiata: rivedere" >&2; rm -f "$mod/.validate.now"; exit 4; fi
echo "superficie API invariata"; rm -f "$mod/.validate.now"
claude plugin test "$mod"                                      # 4. test di regressione
```

Note: i guard di sola osservazione su chiamate `$` (come un audit di `fs.write`) compaiono come "senza `.catch`" e farebbero fallire il passo 2: aggiungere un elenco di eccezioni motivate. Non eseguito su Windows; l'equivalente PowerShell di `jq` è nel documento 08. [dedotto]

### 8.4 Test di regressione da avere

| Test | Perché |
| :- | :- |
| Un comando di fumo `/<mod>-ping` con test | Prova che il modulo è stato caricato dopo ogni upgrade |
| Per ogni guard: un test del rifiuto e uno del percorso `.catch` (stub che lancia) | Un hook che lancia viene saltato e il test può comunque passare: asserire sul risultato osservabile |
| Istantanea delle righe di `validate` (script sopra) | Rende visibili le modifiche all'API usata (`via`, nuovi `calls:`, nuovi `hooks:`) |
| `tsc -p` con i tipi della propria build | Prende i cambi di forma di `e` e dei risultati |
| Prova di caricamento senza il mod: `claude plugin test` in una cartella vuota | Dice se i mod possono caricare (`no hooks module to load`) |
| Prova su ogni superficie in uso (CLI e Desktop), perché il Desktop incorpora la propria versione (`/status` nella tab Code) | I due possono avere versioni diverse |
| Test dei disegni con `$.ui.mount` per `terminal` e `desktop` (e, se serve, `vscode` e `mobile`) | Verifica la validità dell'albero (non il disegno reale) |

### 8.5 Quando aggiornare Claude Code

1. Leggere il CHANGELOG delle versioni intermedie per le righe "mod" e per quelle di indurimento (paragrafi 2 e 4).
2. Provare con `claude --plugin-dir` su una sessione di prova prima di far passare l'auto-update; per un mod di sicurezza rieseguire i test di rifiuto.
3. Eseguire lo script di compatibilità e rivedere la differenza dell'istantanea.
4. Se un hook su `classic.*` è importante, tenere un settings hook come rete di sicurezza finché #100869 non è chiusa.
5. Per le dipendenze di terzi (mod che richiedono altri mod), fissare la versione con `dependencies` e i tag `{name}--v{version}`.

---

## 9. Valutazione delle fonti di terzi

### 9.1 Affermazioni verificate

| Affermazione | Fonte di terzi | Verdetto | Prova |
| :- | :- | :- | :- |
| Mod introdotti il 2026-10-01 con la 2.1.287, attivi di default | AI Weekly, The New Stack, TechJack, rotecodefraktion, StationX, DevelopersDigest | Verificata | CHANGELOG, changelog della documentazione, pagina overview |
| Terminale 2.1.287+, Desktop 2.1.286+ | DevelopersDigest | Verificata | Pagina overview |
| "Attivi di default dalla 2.1.287 in CLI e app Desktop" | The New Stack | Verificata con sfumatura (il minimo del Desktop è 2.1.286) | Pagina overview |
| Il concetto è stato proposto su GitHub il 3 settembre e dopo sei giorni deciso come Claude Mods | The New Stack | Verificata | Issue #91870 (3 settembre, aggiornamento 9 settembre) |
| `sec-default` carica per Team/Enterprise e blocca azioni rischiose come l'override delle regole `deny` | AI Weekly | Verificata, incompleta: carica anche su qualunque macchina con managed settings; per chiave API/Bedrock/Vertex/Foundry solo con managed settings | Pagina admin |
| L'utente può spegnere `sec-default` in locale? | AI Weekly (domanda aperta) | Risposta ufficiale: no | Pagine overview e admin |
| Diff, agents.md e telemetria sono diventati mod al lancio | AI Weekly | Verificata (anche `sec-default`, `plugin-authoring`, You should know) | Pagina overview |
| `.js`/`.ts` caricati direttamente, `--safe-mode` non spegne i built-in, i mod non ridisegnano il prompt di permesso, il sandbox non copre i processi del mod, in VS Code e `-p` gli hook girano ma nulla si disegna | rotecodefraktion | Verificata | Pagine create e overview |
| Limite di hook 10 s, `.catch` 1 s, tre arresti non attribuibili scaricano tutti i mod non built-in, Anthropic può spegnere i mod da remoto, cartella `~/.claude/dev-mods/<session-id>/` | StationX | Verificata | Pagine reference, troubleshoot, create |
| Un hook che lancia è "saltato in silenzio" e compare anche una riga nel transcript | OneWave | Parzialmente giusto: una riga che nomina mod ed evento compare nel transcript solo in sessioni che ricaricano a caldo una cartella di plugin, altrove solo nel log di debug | Pagina troubleshoot |
| I mod "non sono sandboxed, vedono ogni prompt" (rischio di supply chain) | AI Weekly, StationX, DevelopersDigest | Coerente con la documentazione ufficiale | Pagine overview e admin |
| Un guard a pattern lascia passare `git push origin +main`, `find build -delete`, `$(...)`, alias, `bash -c`, `eval`, `xargs rm` | rotecodefraktion, DevelopersDigest, tutorial Blast Radius | Coerente: Anthropic dice che i controlli sul testo del comando sono un promemoria | Pagina eventi |
| Conservare i classic hook come ripiego per le organizzazioni | 4SAPI (via AI Weekly) | Coerente (framing d'opinione) | Pagina admin |

### 9.2 Affermazioni errate o non verificate

| Affermazione | Fonte | Verdetto | Motivo |
| :- | :- | :- | :- |
| L'evento che intercetta il prompt si chiama `UserPromptSubmit` | TechJack Solutions | Errata per i mod | L'evento mod è `prompt.submit`; `UserPromptSubmit` è l'evento dei settings hook, raggiungibile in un mod solo come `classic.UserPromptSubmit` |
| I gestori sono comandi, endpoint HTTP, chiamate MCP, prompt LLM o sub-agent | TechJack Solutions | Errata per i mod | È la famiglia dei settings hook; i gestori dei mod sono funzioni JS/TS in-process |
| `prompt.edit` ha un limite di 50 ms | StationX | Non verificata | Non compare nella tabella dei limiti |
| L'anteprima è durata dal 3 al 14 settembre dietro un flag | StationX | Probabilmente inesatta o incompleta | Il flag esisteva dal 9 settembre e la discussione riporta versioni fino a 2.1.282; Anthropic non dà una data di fine |
| Il rapporto di Pluto Security del 22 settembre ha trovato quattro lacune di fiducia su 2.1.274 | StationX, Capital & Compute | Non riprodotto; fonte primaria raggiungibile e letta il 2026-10-10 (Ehud Melzer, Pluto Research, 2026-09-22, test su 2.1.274 pre-release) | Vedi documento 08, paragrafo 12 |
| Catalogo community di 1.740 mod il 2026-10-04 (359 il 2 ottobre); conteggi di directory (75/72/45/155) | StationX, Capital & Compute | Istantanee non verificate | Nessuna fonte Anthropic |
| Token Weather passa da Clear al 18% di 200k token a Showers al 67% e Storm all'81% | The New Stack | Cifre non verificate | Il tutorial collegato descrive gli stati e "Compact soon" al 90% o più |
| Addy Osmani ha scritto il post di lancio | The New Stack | Non risolta | La pagina del lancio non ha firma; Osmani è confermato solo come autore del tutorial su claude.dev |
| "I mod sono soprattutto visibilità, non nuove capacità" | DevelopersDigest | Opinione | Anthropic dice che i mod possono cambiare prompt, chiamate a tool e turni, cosa che i settings hook fanno solo in parte |
| Un hook che lancia si "salta" e allo stesso tempo scrive una riga nel transcript | OneWave | Contraddizione interna (vedi 9.1) | |
| Il dominio `claude.dev` appare non ufficiale | Più fonti | Non risolto | L'articolo di lancio lo collega come guida di costruzione, ma la proprietà del dominio non è confermata |

### 9.3 Fonti lette e valutazione sintetica

| Fonte | Data e autore | Valutazione |
| :- | :- | :- |
| The New Stack | 2026-10-02, Paul Sawers | Notizia con citazioni di Anthropic (post su X e blog di lancio); dichiara che il proprietario Insight Partners investe in Anthropic; in gran parte coerente con la documentazione |
| AI Weekly | 2026-10-02, aggiornato 10-03, Alexis Dufresne | Sintesi accurata del lancio; opinione editoriale sul rischio di supply chain; il "coverage cluster" è di seconda mano |
| rotecodefraktion.de | 2026-10-04, David Krcek | Prova pratica di un guard su 2.1.288 con `claude -p`; non ha provato pane né hot reload |
| TechJack Solutions | 2026-10-04, senza firma | Breve, con errori di fatto (paragrafo 9.2) |
| StationX | 2026-10-04 (modificato 10-05), Nathan House | Guida lunga di un venditore; molte affermazioni coincidono con la documentazione; diverse cifre non verificate |
| OneWave AI | 2026-10-02 | Marketing di consulenza; incoerente sugli hook saltati |
| Capital & Compute | 2026-10-02, aggiornato 10-04 | Elenco curato di mod; la scansione del 17 settembre è su 2.1.274 quindi superata; conteggi non verificati |
| DevelopersDigest | 2026-10-06 | Riformula fedelmente la documentazione; aggiunge opinione |
| Non lette | pasqualepillitteri.it (robots), stevekinney.com, it-connect.fr/.tech, aicodex.to, aicatchup.com, braindetox.kr, ssdnodes.com, livedoor news (JA), storie Medium | Non valutate (la nota 06 ha poi letto la pagina del corso di Steve Kinney e quella di paddo.dev) |

Verdetto generale: il valore informativo tecnico nuovo delle fonti di terzi è basso; sono utili le prove pratiche di bypass dei guard a pattern (rotecodefraktion) e gli elenchi di difetti reali di autori (paddo.dev, ctx-handoff, README di Blast Radius) letti nella nota 06. Nessun thread di Hacker News, Reddit o dev.to è stato aperto. [doc ufficiale] [dedotto]

---

## 10. Lacune e punti da verificare

- Le voci del CHANGELOG da 2.1.280 a 2.1.286 e il momento in cui `validate` e `test` hanno cominciato a stampare le righe sui mod non sono documentati. [doc ufficiale]
- Le date 2.1.288-2.1.296 vengono dalla resa del sito di documentazione tramite uno strumento di sintesi; il CHANGELOG grezzo non ha date. Il testo di sintesi della nota 05 ("nove rilasci su dieci toccano i mod") contraddice la sua tabella (otto): qui vale la tabella.
- Mappa PR-rilascio per `sec-default`: non dichiarata.
- La nota 05 non ha potuto usare `gh` né le API `repos/...`: i corpi delle issue sono stati letti su github.com solo per #91870, #99401, #100575, #100843 e #100869. Le risposte dei manutentori e gli stati dopo il 2026-10-10 sono ignoti.
- Il d.ts del repository è firmato 2.1.271 (nota 01) o 2.1.277 (nota 06): non riconciliato; in ogni caso più vecchio della 2.1.296.
- Se `--marketplace` di `claude plugin install` (2.1.292, verificato presente) si sovrappone alla voce 2.1.275 `/plugin install ... --marketplace` (dentro la sessione): due comandi diversi; la nota 01 e la nota 05 le attribuiscono a versioni diverse.
- Nessuna dichiarazione di Anthropic su disegno in VS Code o mobile, né una roadmap dei mod oltre "spostare altre funzioni integrate".
- Percorso del d.ts della skill su Windows: non rilevato.
- Lo script di compatibilità non è stato eseguito su Windows.
- Le cifre di ecosistema (1.740 / 2.959 mod, conteggi di directory) sono istantanee non verificate.
- L'ultima verifica di riferimento è sulla build 2.1.296: per le versioni successive rieseguire le prove del paragrafo 8.

## 11. Riferimenti incrociati

- [01_panoramica_architettura.md](01_panoramica_architettura.md): modello, superfici, quando i mod sono disattivati, limiti.
- [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md): manifest, `userConfig`, `dependencies`, `types`.
- [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md): eventi e vocabolari di rifiuto.
- [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md): API `$` e versioni.
- [05_ui_rendering.md](05_ui_rendering.md): siti, elementi, superfici.
- [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md): `$.state`, `$.store`.
- [07_test_validazione_debug.md](07_test_validazione_debug.md): `validate`, `test`, `tsc -p`.
- [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md): indurimento del guard, mod di policy, Pluto Security.
- [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md): marketplace, tag di versione, Windows.
- [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md): pattern e trappole.
- [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md): repository, report di compatibilità di terzi (`API-COMPATIBILITY.md`, `docs/compat.md`).
- [13_idee_per_mod_complesse.md](13_idee_per_mod_complesse.md): idee.
- [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md): fonti.
- Esempi: `../esempi/`.
