# 13 - Idee per mod complesse

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: note di ricerca EN `06_community_examples.md` (sezioni 4 e 5: idee costruite o proposte, prior art), `05_announcements_changelog_ecosystem.md` (CHANGELOG 2.1.287-2.1.296, issue aperte), `07_practices_testing_security_windows.md` (pratiche, sicurezza, Windows); skill bundled `plugin-authoring` della 2.1.296 (`reference.md` 215 righe, `types/claude-code.d.ts` 21.537 righe, usato per ogni firma di evento e di metodo `$` citata); file 11 e 12 di questa KB (pattern P1-P16, pitfall PF-01...PF-70, schede dei repository); esempi eseguibili in `../esempi/`; esperimenti propri del 2026-10-10 sulla build 2.1.296 (quattro plugin di prova, validati con `claude plugin validate`, `tsc -p` e `claude plugin test`, descritti nella sezione 1.5).

**Leggimi prima**

- A cosa serve: banco di idee per mod molto complesse, ciascuna con problema, eventi e API, architettura, rischi, test e stima.
- Quando leggerlo: quando bisogna scegliere o dimensionare un progetto; non è un riferimento tecnico.
- Prerequisiti: 01-04 e 11. Le idee sono [dedotto]: verificare ogni API sul d.ts prima di usarla.

Scopo: offrire a un agente AI un banco di idee per mod "molto complesse", ciascuna già tradotta in problema, eventi e API, architettura, rischi, test e stima di complessità, così che la scelta e l'avvio del progetto non richiedano nuova ricerca. Le idee sono mie sintesi (marcatore [dedotto]) costruite su evidenze di repository reali (marcatore [osservato nel repo X]) e su API verificate; nessuna è presentata come esistente se non lo è. Nessun codice di repository della community è riprodotto: gli esempi sono originali, brevi (massimo 40 righe) e verificati sulla 2.1.296 dove indicato.

## Indice

1. Come leggere le schede (struttura, scala di complessità, marcatori, quando NON usare una mod, esperimenti)
2. Matrice sinottica delle idee
3. Le idee
   - I-01 Motore di policy dichiarativo con registro di audit
   - I-02 Verificatore "definition of done"
   - I-03 Flight recorder con replay ed export OpenTelemetry
   - I-04 Supervisore multi-agente con budget di spawn
   - I-05 Governor di costo consapevole della cache
   - I-06 Memoria tipizzata con evidenza
   - I-07 Broker di capacità richiamabile dal modello
   - I-08 Mod che fornisce un noun (piattaforma)
   - I-09 Firewall di supply chain e di prompt injection
   - I-10 Harness di compatibilità e benchmark
   - I-11 Compagno di governance di `sec-default` (ammissione delle mod)
   - I-12 Mod con daemon sidecar
   - I-13 Orchestratore di prompt e contesto
   - I-14 Coach di contesto e compattazione
   - I-15 Casella agente-umano e hub di approvazioni
   - I-16 Skin di trascrizione e viste per riga
4. Combinare le idee: dipendenze, ordine di costruzione, un plugin o più plugin
5. Come scegliere e come partire
6. Lacune e punti da verificare
7. Riferimenti incrociati

---

## 1. Come leggere le schede

### 1.1 Struttura di ogni idea

Ogni idea ha una tabella "Scheda" e cinque blocchi, sempre nello stesso ordine:

| Blocco | Contenuto |
|---|---|
| Scheda | Complessità (classe e righe attese), esiste già?, esempio vicino in `../esempi/`, repository di confronto (file 12), pattern (file 11) |
| Problema | Che cosa non funziona oggi e perché una mod è lo strumento giusto |
| Eventi, API e UI | Gli eventi da agganciare (con il vocabolario di rifiuto giusto), i metodi `$` e le superfici |
| Architettura proposta | Moduli puri, adapter, stato, flusso di una chiamata, modalità |
| Rischi | Rischi tecnici e di sicurezza, con rimando ai pitfall PF-xx del file 11 |
| Test | Che cosa provare con `claude plugin test`, `claude plugin validate`, `tsc -p` |

La stima di complessità è sempre in fondo alla scheda e dichiara su che cosa si basa.

### 1.2 Scala di complessità (metodo dichiarato)

Non stimo giorni di lavoro. Stimo righe di sorgente non di test e numero di moduli, per confronto con i repository misurati nel file 12 (mio conteggio del 2026-10-10: righe di file `.ts/.tsx/.js/.mjs` non di test, esclusi `.d.ts`, `node_modules`, `docs`, fixture). [dedotto]

| Classe | Righe di sorgente attese | Forma tipica | Comparabili misurati (file 12) |
|---|---|---|---|
| S | fino a circa 800 | un adapter e 2-4 moduli puri, uno o due eventi gating | modwall 660; harness-scope 809; ccseats 305 |
| M | circa 800-2.500 | adapter, 6-10 moduli puri, stato in `$.state`, una banda o un pannello | context-diet 1.638; flightdeck 1.713; agent-usage-guard 2.747 (limite alto) |
| L | circa 2.500-6.000 | più superfici, persistenza in `$.store`, regole configurabili | devtools 4.336; ctx-handoff 5.950; ultramod 6.337 (limite alto) |
| XL | oltre circa 6.000, oppure un processo esterno, oppure più plugin | più plugin o daemon, distribuzione in organizzazione | rabe 8.248; code-modernization 9.696; lcm 57.943 (un prodotto intero) |

Le righe di test, nei repository misurati, stanno tra 0,25 e 1,14 volte quelle di sorgente (flightdeck 422/1.713; code-modernization 2.503/9.696; usage-guard 1.213/2.747; devtools 2.313/4.336; ctx-handoff 3.581/5.950; rabe 9.315/8.248; ultramod 7.245/6.337): per una mod con gate e policy pianificare almeno 0,5 volte il sorgente in test. [dedotto da cifre del file 12]

Ogni scheda indica anche una "prima iterazione" (MVP) più piccola: costruire quella, in modalità di sola osservazione, prima di imporre qualcosa.

### 1.3 Marcatori di affidabilità

| Marcatore | Significato |
|---|---|
| [verificato 2.1.296] | Eseguito da me sulla build 2.1.296 (Linux) il 2026-10-10. Su Windows non ho eseguito nulla. |
| [doc ufficiale] | Scritto nelle pagine `code.claude.com/docs/en/plugins/mods/*`, nel CHANGELOG, nella skill bundled o nel `claude-code.d.ts` della 2.1.296; letto, non rieseguito. |
| [osservato nel repo X] | Letto nel codice o nei documenti del repository X (clone del 2026-10-10); non rieseguito. |
| [terze parti] | Affermazione di blog, fornitori o README, non riprodotta. |
| [dedotto] | Inferenza mia, coerente con le fonti ma non provata. Le architetture proposte di questo file sono [dedotto] salvo diversa indicazione. |

Se due fonti divergono vince la build 2.1.296 (d.ts bundled e comportamento misurato), poi la skill bundled, poi la documentazione online, poi i repository, infine i blog.

### 1.4 Quando NON usare una mod

Prima di partire da una delle idee verifica che un meccanismo più semplice non basti. [doc ufficiale, confronto della pagina `mods/overview` e della pagina `mods/events`]

| Esigenza | Meccanismo più semplice |
|---|---|
| Consentire o negare un comando fisso | Regola di permesso, per esempio `Bash(npm test)`: nessun codice. Usa `tool.check` solo se la decisione dipende da stato vivo. |
| Bloccare, consentire o registrare con uno script che hai già | Hook di settings (comando, HTTP, prompt): vale su tutte le superfici, anche VS Code. Dalla 2.1.295 hanno `onFailure: "block"` (fail-closed). |
| Dare conoscenza o procedure al modello | Skill (o `CLAUDE.md` per fatti sempre attivi) |
| Far raggiungere al modello un sistema esterno | Server MCP (una mod può comunque aggiungere un tool in-process con `$.tool.register`) |
| Una policy che DEVE essere finale e non aggirabile | Impostazioni gestite: `PreToolUse` gestiti, regole `deny`, `allowManagedModsOnly`. Una mod utente non può essere l'unico strato (file 08). |
| Voce, formato o ruolo delle risposte | Output style |

Una mod serve quando occorre disegnare UI, tenere stato in-process, riscrivere o rispondere a un evento, o osservare le chiamate `$` di altre mod.

### 1.5 Esperimenti propri su cui si appoggiano gli esempi di questo file

Ho scritto quattro plugin di prova (cartella di lavoro `kb13`, non pubblicata) e li ho passati a `claude plugin validate`, `tsc -p` (con il `tsconfig.json` generato dal motore) e `claude plugin test` sulla 2.1.296. [verificato 2.1.296]

| Plugin di prova | Idea | Che cosa è stato provato | Esito |
|---|---|---|---|
| `kb13-done` | I-02 | `validate` (hook `tool.call`, `turn.complete`, `prompt.submit`; chiamate `$.prompt.submit`, `$.state.get/set`, `$.ui.toast`), `tsc`, 2 test (nucleo puro; l'adapter che invia un promemoria con `$.prompt.submit` dopo `Edit` e `turn.complete`) | 2 pass |
| `kb13-cost` | I-05 | `validate` (generatore `async function*` su `turn.step`, `yield* next(...)`), `tsc`, 4 test (3 sul pianificatore puro, 1 sull'anello del registratore di I-03) | 4 pass |
| `kb13-fw` | I-09 | `validate` (hook con `.catch` su `session.append{door=tool-result}` e `tool.call{tool=Bash}`), `tsc`, 4 test (redazione, estrazione dei pacchetti, rifiuto senza risposta, passaggio con allow-list) | 4 pass |
| `kb13-gov` | I-11 | `validate`, `tsc`, 2 test; l'integrazione usa un plugin inline in un test con `tier('prepend')`: `sneaky: refused by kb13-gov: sneaky was not admitted: runs code and reaches the network (process.run, http.fetch)...` | 2 pass |

Limiti: il comportamento in una sessione interattiva reale (per esempio il turno che parte dopo `$.prompt.submit`, o il disegno di un pannello) non è stato eseguito; i test usano gli stub del kit. Su Windows non ho eseguito nulla.

---

## 2. Matrice sinottica delle idee

Legenda complessità: S, M, L, XL (sezione 1.2); tra parentesi la prima iterazione (MVP). "Esiste già?" indica se ho visto qualcosa di comparabile in un repository (file 12): sì, parziale, non visto.

| ID | Idea | Eventi chiave | API `$` chiave | UI | Rischio principale | Complessità | Esempio vicino |
|---|---|---|---|---|---|---|---|
| I-01 | Policy dichiarativa con audit | `tool.check`, `tool.call`, op `fs.*`/`process.*`, `config.set`, `agent.spawn` | `$.settings.read`, `$.fs.stat`, `$.store`, `$.ui.ask`, `$.tool.check` | Pane "perché negato", `/policy` | Fail-open e aggiramento testuale (PF-31, PF-35) | L (M) - parziale | `01-policy-guard` |
| I-02 | Verificatore "definition of done" | `tool.call` (osserva), `turn.complete`, `prompt.submit`, `classic.Stop` | `$.prompt.submit`, `$.model.classify`, `$.process.run`, `$.state` | Banda con esito | Cicli di promemoria, euristiche (PF-35, PF-39) | M (S) - parziale | `01-policy-guard` (nucleo puro) |
| I-03 | Flight recorder, replay, OTel | `tool.call`, `tool.check`, `turn.*`, `agent.spawn`, `session.measure`, `telemetry.*` | `$.state`, `$.fs.write`, `$.http.fetch`, `$.clock` | Pane, banda, sparkline `Raster` | Privacy dei dettagli, redraw (PF-21) | L (S) - parziale | `02-flightdeck` |
| I-04 | Supervisore multi-agente | `agent.offer`, `agent.spawn`, `tool.call`/`turn.*` con `agentId`, `classic.Subagent*` | `$.agent.register/spawn/list`, `$.process.run` (worktree), `$.session.send` | Corsie, banda | Spawn da timer non intercettabili (PF-34) | XL (M) - parziale | `03-tools-agents-broker` |
| I-05 | Governor di costo cache-aware | `session.measure`, `turn.step`, `turn.complete`, `agent.spawn`, `prompt.submit` | `$.session.usage`, `$.state`, `$.store` | Banda budget, `/budget` | Cambiare modello rompe la cache (PF-58) | M - parziale | `02-flightdeck` |
| I-06 | Memoria tipizzata con evidenza | `session.start`, `prompt.context`, `turn.complete`, `session.compact`, `classic.SessionStart` | `$.model.complete`, `$.store`, `$.tool.register`, `$.session.messages` | Pane note | Avvelenamento della memoria, race su `$.store` (PF-26) | L (M) - parziale | `03-tools-agents-broker` |
| I-07 | Broker di capacità per il modello | `tool.call` (nomi propri), `tool.describe`, `session.start`, `turn.start/complete` | `$.tool.register`, `$.agent.register`, `$.ui.ask`, `$.store` | Pane audit, `/broker` | Confused deputy via tool (P7) | M/L - parziale | `03-tools-agents-broker` |
| I-08 | Noun di piattaforma | `engine.create`, `<noun>.<metodo>` | `types`, `dependencies`, `$.store` | `/vault` | Versionamento del contratto | M - esiste | `05-noun-platform` |
| I-09 | Firewall supply chain e injection | `tool.call{Bash}`, `session.append{door}`, `session.receive` | `$.http.fetch`, `$.model.classify`, `$.ui.ask` | Dialoghi | Pattern aggirabili, egress di rete (PF-35) | M/L - parziale | `01-policy-guard`, `03-tools-agents-broker` |
| I-10 | Harness di compatibilità | tutti (sonda) | CLI `validate --json`/`test`, `tsc -p`, `$.store` | Report | d.ts non scritto in CI (PF-53) | M - parziale | tutti i `tests/` |
| I-11 | Governance di `sec-default` | `plugin.register` | `$.settings.read`, `$.fs.read`, `$.http.fetch` | Log | Fail-open dell'ammissione (PF-43) | S/M (S) - parziale | `01-policy-guard` |
| I-12 | Mod con daemon | `session.start`, `tool.call`, `turn.complete`, `session.end` | `$.process.run`, `$.http.fetch` | Stato daemon | `.cmd` su Windows (PF-66), exec + rete | XL - esiste | nessuno (P6) |
| I-13 | Orchestratore di prompt e contesto | `prompt.compose/section/context/submit/autocomplete/mention` | `$.fs.read`, `$.prompt.fill`, `$.command.register` | Autocomplete, `/macro` | Cache del prompt e riscritture (PF-28, PF-42) | M - parziale | `04-prompt-orchestrator` |
| I-14 | Coach di contesto e compattazione | `session.measure`, `session.compact`, `classic.PreCompact` | `$.session.usage`, `$.session.messages`, `$.model.complete` | Banda, toast | Perdere informazione, budget (PF-15) | L - parziale | `04-prompt-orchestrator`, `02-flightdeck` |
| I-15 | Casella agente-umano e approvazioni | `tool.call` (tool propri), `tool.check`, `session.receive` | `$.tool.register`, `$.ui.notify`, `$.prompt.submit`, `$.store` | Pane, banda contatore | `asUser: true` = impersonificazione | M - esiste | `03-tools-agents-broker` |
| I-16 | Skin di trascrizione | `ui.render` (`ToolUse`, `UserMessage`, `CommandOutput`...) | `$.ui.resolve`, `$.ui.mount` (test) | Righe per superficie | Prestazioni, differenze di superficie (P9) | L - esiste | `02-flightdeck` (viste) |

---

## 3. Le idee

Convenzioni valide per tutte le schede:

- Il nucleo è puro (nessun `$`, nessun orologio, nessun I/O) e l'adapter è l'unico file che tocca `$` (P1, file 11). Lo stato che deve sopravvivere sta in `$.state` (sessione) e `$.store` (oltre la sessione).
- Ogni hook che può rifiutare dichiara la propria postura di fallimento: `.catch` fail-closed oppure fail-open per scelta documentata (regole d'oro 2 e 3 del file 11).
- Ogni funzione che impone qualcosa nasce con due modalità, `observe` (calcola, registra, non cambia nulla) ed `enforce`: la modalità `observe` è la prima iterazione.
- Windows: percorsi sempre con barre in avanti nei file di configurazione, `$.process.run` senza shell (nessun `.cmd`: PF-66), nessun BOM in `hooks/hooks.json` (PF-09). Dove l'idea tocca percorsi o processi lo ripeto nei rischi. Nulla è stato eseguito su Windows.

### I-01 Motore di policy dichiarativo con registro di audit

| Voce | Valore |
|---|---|
| Complessità | L (circa 3.000-5.000 righe di sorgente); MVP M (circa 1.200-1.800: classi di percorso, analisi della shell, registro) |
| Esiste già? | Parziale: `sec-default` (policy di organizzazione, 720 righe), devtools (regole e simulazione), usage-guard (scala di rifiuti), ultramod (guardie su shell e segreti), yash-gadodia (regole di `CLAUDE.md` come guardie). Nessun repository letto combina linguaggio di regole, simulazione e audit spiegabile [dedotto da nota 06] |
| Esempio vicino | [../esempi/01-policy-guard/](../esempi/01-policy-guard/) (nucleo puro in `hooks/core/`, ledger, contratto di stato) |
| Confronto / pattern | File 12: 2.1 (`sec-default`), 3.3, 3.5, 3.7; file 11: P1, P3, P4, P10, P12, P14, P15 |

**Problema.** Le regole scritte in prosa (`CLAUDE.md`) non sono imposte; le regole `deny` valgono per le chiamate di Claude ma non per `$.fs` e `$.process` di una mod [doc ufficiale, pagina `admin`]; una guardia fatta di espressioni regolari sul testo di un comando è "a reminder for Claude, not a security boundary" [doc ufficiale, pagina `events`]. Serve un posto unico dove le regole sono dati, ogni decisione è spiegabile ("quale regola, perché, in che modalità") e si può simulare una regola nuova su chiamate registrate prima di imporla.

**Eventi, API e UI.**
- `tool.check` (verdetto `{ decision: 'allow' | 'ask' | 'deny', reason }`; `e.agentId`, `e.ceiling`, `next.origin`): la decisione di permesso. Il rifiuto qui è `{ decision: 'deny' }` anche dentro `.catch`. [doc ufficiale]
- `tool.call` (rifiuto `{ deny }`): riscrittura degli argomenti o rifiuto; qui si giudica PRIMA di `next(e)`.
- Eventi di operazione (ogni metodo `$` è un evento): `fs.write`, `process.run`, `http.fetch`, `env.set`, `tool.call`, `mcp.call` permettono di vedere le chiamate che fanno le ALTRE mod (campo `via` nell'esempio `01-policy-guard`). [doc ufficiale, nota 02]
- `config.set` (`{ deny }`), `agent.spawn` (`{ deny }`), `prompt.submit` (`{ drop }`), `plugin.register` (`{ refuse }`, vedi I-11).
- `$.settings.read` (compresa `{ source: 'policy' }`), `$.fs.stat(path, { resolve: true })` per `realPath`, `$.tool.check` per l'anteprima di un verdetto (come fa devtools), `$.store` per il ledger, `$.ui.ask` per i verdetti `ask`, `$.ui.open` per il pannello, `$.command.register` per `/policy`.

**Architettura proposta.**
- Nucleo puro: (1) `compile(rules)` da JSON versionato a insieme di predicati; (2) `facts(call, ctx)` che normalizza la chiamata (comando di shell scomposto, percorsi risolti, classe di percorso); (3) `decide(rules, facts) -> { effect, rule, matched, trace }`; (4) `ledgerAppend()` con anello e conteggi. Nessuna regola esegue codice: sono dati (effetto, condizioni, motivo).
- Adapter: passi a facciata (P3). Il passo `check` è fail-closed (`.catch` con istantanea "mirror" delle regole compilate, P12); il passo `watch` (ledger, contatori, UI) è fail-open. Verdetti `ask` con politica headless dichiarata (P10: senza interfaccia si nega o si consente per scelta di configurazione, mai per caso).
- Modalità: `audit` registra `would` (che cosa avrebbe deciso) senza imporre; `enforce` impone. Il registro conserva `decision`, `would`, `rule`, `matched`, `reason`, `evidence`, `flags`, come nel contratto di `01-policy-guard/types/index.d.ts` [osservato negli esempi].
- Percorsi: allow-list su `realPath` rispetto a una radice risolta nello stesso modo (P15); una deny-list di grafie è solo "best effort" [doc ufficiale, skill bundled].
- Regole in un file `rules.json` con `schema` e `revision`; rilettura su `session.start` e su comando; un errore di caricamento lascia attivo il set precedente.
- UI: pannello a due colonne (ultime decisioni, dettaglio "chi ha negato e perché") e riga di stato; fallback a banda se `isPlaced` è falso (P9).

**Rischi.**
- Fail-open: una guardia che lancia, scade o risponde con forma errata viene saltata (PF-31). Rimedio: `.catch` su ogni hook gating; in CI asserire dall'output di `claude plugin validate --json` che ogni elemento di `gatingHooks` ha `hasCatch` vero.
- Un `deny` dopo `next(e)` su `config.set`, `state.set`, `env.set`, `agent.spawn` è un guasto dell'hook (PF-32); giudicare prima.
- Controlli sul testo del comando aggirabili da `$(...)`, alias, `bash -c`, `eval`, `xargs`, script (PF-35): la policy non è una sandbox; dichiararlo nel README e nel pannello.
- Una mod utente non può essere la guardia più esterna: `sec-default` e i plugin `prependPlugins` dell'organizzazione girano prima e "cannot be stopped from seeing an event by a later one" [doc ufficiale]; dove sta davvero un plugin `builtin` nel tier è ambiguo (PF-44).
- Kill switch remoto e carico del worker: se le mod sono spente la tua guardia non c'è (PF-46); tre crash non attribuibili scaricano tutte le mod non built-in (PF-17).
- Modifica dell'input dopo la revisione del classificatore dell'auto mode: la chiamata viene rifiutata (PF-33).
- Windows: maiuscole/minuscole, `\\?\`, lettere di unità e percorsi UNC non provati (P15 è [dedotto] per Windows); `$.process.run` senza shell.

**Test.**
- Tabella di casi (chiamata, effetto atteso) in un file JSON, eseguita con `claude plugin test` sul nucleo puro e, per l'adapter, con `tier('prepend')` e plugin inline.
- Test ostili (P14): `$(...)`, `bash -c`, percorso con `..`, collegamento simbolico, nome con maiuscole diverse, argomenti oltre `maxArgChars`, regola che lancia durante la valutazione (deve negare tramite mirror), modalità headless.
- `claude plugin validate --json` in CI: `gatingHooks` tutti con `.catch`; `tsc -p` sul `tsconfig.json` generato.

**Stima.** L: ultramod (6.337 righe, di cui 1.416 per l'analisi della shell) e devtools (4.336) sono i confronti; senza analisi della shell completa e senza interfaccia di authoring si scende a M. [dedotto]

### I-02 Verificatore "definition of done"

| Voce | Valore |
|---|---|
| Complessità | M (circa 1.000-2.200 righe); MVP S (circa 400-700: osserva `Edit`/`Write` e test lanciati, promemoria limitati) |
| Esiste già? | Parziale: ultramod `receipts` (segnala "tests pass" senza un test passato dopo l'ultima modifica), ctx-handoff (blocco unico su `classic.Stop`, dichiarato non verificato su sessione reale dall'autore), yash-gadodia `deploy-verify` e `merge-gate`, code-modernization (verdetti da script) |
| Esempio vicino | [../esempi/01-policy-guard/](../esempi/01-policy-guard/) (nucleo puro e `.catch`), esempio di questo file (sezione 1.5) |
| Confronto / pattern | File 12: 3.4, 3.5, 3.1; file 11: P1, P4, P5 |

**Problema.** Il modello dichiara "fatto" dopo avere modificato file senza avere eseguito test o build, oppure afferma che i test passano senza averli lanciati. Una regola in `CLAUDE.md` non lo impedisce; un controllo vivo sì.

**Eventi, API e UI.**
- `tool.call` (solo osservazione: chiamare `next(e)` e poi leggere l'esito; `res.deny` o `res.isError` indicano un fallimento) per accumulare "prove": file modificati (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`), comandi di test eseguiti e il loro esito.
- `turn.complete` (`e.reason === 'answer'`, `e.agentId` assente per il ciclo principale, `e.answer` con il testo finale): il momento del giudizio. Il risultato è `{ text }`: NON può rifiutare né forzare un altro turno. [doc ufficiale, d.ts]
- Per forzare un altro turno: `$.prompt.submit({ text })` (parte un turno proprio quando la sessione è inattiva; si lancia senza `await` e con `.catch`, perché la promessa si risolve all'inizio di quel turno), oppure `classic.Stop` con blocco (vedi rischi), oppure un promemoria nel risultato di un tool (`context` di `tool.call`, letto dal modello dopo il risultato).
- Giudice opzionale: `$.model.classify(e.answer, ['claims-done', 'no-claim'])` (un'unica chiamata di completamento con il modello piccolo di default; restituisce l'etichetta o `undefined`).
- `prompt.submit` per azzerare il contatore quando scrive una persona (`e.origin.kind !== 'plugin'`).
- UI: una banda `AbovePrompt` con l'esito ("tests: green since last edit" / "N files changed, no passing test").

**Architettura proposta.**
- Nucleo puro: `afterTool(state, tool, command, failed) -> state`; `judge(state, maxNudges) -> ok | nudge | give-up`; `claims(answerText) -> boolean` (euristiche in italiano e inglese, configurabili); contratto del progetto in un file (`.claude/done.json`: comandi di verifica, percorsi che contano).
- Due livelli. Livello A, solo osservazione: conta come "verificato" solo un comando di test lanciato dal modello dopo l'ultima modifica e andato a buon fine. Livello B, verifica attiva: la mod lancia il comando di verifica con `$.process.run` (30 s di default, 10 minuti al massimo) e riporta l'esito al modello nel promemoria. Il livello B costa tempo e va attivato per progetto.
- Limiti ai promemoria: contatore in `$.state` (`nudges`), azzerato da un prompt umano; oltre `maxNudges` si smette e si mostra un toast (mai cicli infiniti).
- Cache sicura: non toccare modello o effort in `turn.step` (PF-58).
- Esempio verificato: `kb13-done` (sezione 1.5) con il nucleo e l'adapter seguenti.

```ts
// hooks/core/judge.ts - puro: nessun `$`, nessun orologio, nessun I/O
import type { DoneState } from '../../types'

export const FRESH: DoneState = { dirty: false, verified: false, nudges: 0 }
export type Outcome =
  | { kind: 'ok' }
  | { kind: 'nudge'; text: string }
  | { kind: 'give-up'; reason: string }

const WRITERS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const TEST_CMD = /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|\bpytest\b|\bgo\s+test\b|\bcargo\s+test\b/

export function afterTool(s: DoneState, tool: string, command: string, failed: boolean): DoneState {
  if (WRITERS.has(tool)) return { ...s, dirty: true, verified: false }
  if (tool === 'Bash' && TEST_CMD.test(command) && !failed) return { ...s, dirty: false, verified: true }
  return s
}

export function judge(s: DoneState, maxNudges: number): Outcome {
  if (!s.dirty || s.verified) return { kind: 'ok' }
  if (s.nudges >= maxNudges) return { kind: 'give-up', reason: `files changed, no passing test run after ${s.nudges} reminders` }
  return { kind: 'nudge', text: 'Files changed since the last passing test run. Run the tests and report the result before you say you are done.' }
}
```

```ts
// hooks/register.ts - l'unico file che tocca `$` (stato dichiarato in types/index.d.ts)
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import { FRESH, afterTool, judge } from './core/judge'

const done = atom({ plugin: 'kb13-done', key: 'done' } as const, FRESH)

export const register: Register = (on, options) => {
  on('tool.call', async ($, e, next) => {
    const res = await next(e)
    const command = e.tool === 'Bash' ? String(e.command ?? '') : ''
    const failed = res.deny !== undefined || res.isError === true
    await update($, done, s => afterTool(s, String(e.tool), command, failed))
    return res
  })

  on('turn.complete', async ($, e, next) => {
    const out = await next(e)
    if (e.agentId !== undefined || e.reason !== 'answer') return out
    const verdict = judge(await read($, done), Number(options.maxNudges))
    if (verdict.kind === 'nudge') {
      await update($, done, s => ({ ...s, nudges: s.nudges + 1 }))
      $.prompt.submit({ text: verdict.text }).catch(() => undefined)
    } else if (verdict.kind === 'give-up') {
      $.ui.toast(verdict.reason)
    }
    return out
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind !== 'plugin') await update($, done, s => ({ ...s, nudges: 0 }))
    return next(e)
  })
}
```

**Rischi.**
- Cicli di promemoria: sempre un tetto e un azzeramento chiaro; un promemoria è un turno che costa token.
- `classic.Stop` con `block`: fa partire un altro turno e mostra "Stop hook error occurred" (PF-39); bloccare una sola volta con un flag in `$.state`. Inoltre i `classic.*` possono non arrivare al modulo sulla 2.1.295 (issue #100869, aperta, PF-40): tenere un hook di settings come rete di sicurezza.
- Il riconoscimento dei comandi di test è un'euristica sul testo (PF-35): `echo "npm test"` lo inganna. Per un esito affidabile usare il livello B (la mod lancia il comando) oppure leggere un artefatto scritto da uno script (come fa code-modernization con `VERIFICATION.json`).
- Falsi positivi su attività che non richiedono test (documentazione): permettere per progetto `paths` che contano e un comando `/done off`.
- Sub-agenti: le loro modifiche contano come modifiche della sessione, ma `turn.complete` di un subagente non deve far partire promemoria (`e.agentId` assente per il principale).
- Windows: i comandi di test con `.cmd` (per esempio `npm.cmd`) non sono avviabili da `$.process.run` senza shell (PF-66); nel livello B usare `['node', 'C:/.../script.js']` oppure `powershell` con argomenti espliciti. [doc ufficiale per il limite; la soluzione è dedotta]

**Test.**
- Tabella su `afterTool` e `judge` (puri). Con il kit: stub di `tool.call`, `$.tool.call({ tool: 'Edit', ... })` seguito da `$.turn.complete({ answer, reason: 'answer', ... })`, asserire che `prompt.submit` riceve esattamente un promemoria (provato nell'esperimento `kb13-done`).
- Ostili: comando di test dentro un `echo`, test lanciato ma fallito, due modifiche e un solo test, turno di subagente.
- Il comportamento reale del turno successivo a `$.prompt.submit` va provato in una sessione interattiva (non provato qui).

**Stima.** S per il livello A (il codice mostrato supera già il 60% del MVP); M con verifica attiva, contratto di progetto, banda e giudice del modello. [dedotto]

### I-03 Flight recorder con replay ed export OpenTelemetry

| Voce | Valore |
|---|---|
| Complessità | L (circa 3.000-5.000 righe); MVP S (circa 600-900: anello, contatori, export JSON) |
| Esiste già? | Parziale: autotel (una traccia per interazione, una span per dispatch, noun `$.autotel`), devtools (anello, schema di export, Markdown), flightdeck (timeline, p50/p95), Replay Theater (registra `Edit`/`Write` e ripercorre i diff) |
| Esempio vicino | [../esempi/02-flightdeck/](../esempi/02-flightdeck/) (anello, statistiche, banda, pannello, export di uno snapshot) |
| Confronto / pattern | File 12: 3.3, 3.8, scheda autotel (sezione 4), 2.2 (replay-theater); file 11: P2, P8, P13 |

**Problema.** Capire che cosa è successo in una sessione lunga (quali strumenti, quanto tempo, quanti rifiuti, quale costo, quale cache) e poterlo riesaminare o inviare a un collettore, senza modificare il comportamento.

**Eventi, API e UI.**
- Osservazione: `tool.call` (durata propria misurata attorno a `next(e)`; esito `deny`/`isError`), `tool.check` (verdetto e `ceiling`), `turn.start`, `turn.step` (generatore: `yield* next(e)`; `usage` e `stopReason` nel risultato; `serverToolUses` per strumenti eseguiti dall'API come l'advisor), `turn.complete` (`usage`, `durationMs`), `agent.spawn`, `session.measure` (contesto, `rateLimits`, `cost`), `session.compact`.
- Evitare l'iscrizione a `*`: ogni passaggio per il worker costa pochi millisecondi (misurato: media 4,4 ms con una mod, PF-22) e l'iscrizione è inutile se servono dieci eventi. [verificato 2.1.296, file 11]
- Telemetria: `telemetry.*` si aggancia per nome e `to: 'collector'` sceglie il flusso del collettore OpenTelemetry del cliente (`'anthropic'` è il flusso di Anthropic, su cui stanno i plugin integrati). [doc ufficiale, skill bundled]
- API: `$.state` (anello reattivo), `$.fs.write` (export, 4 MiB al massimo per file), `$.store` (preferenze e ultimo snapshot), `$.http.fetch` verso un collettore locale (OTLP su HTTP), `$.clock.now()` (mai `Date.now()`), `$.session.version()` nell'intestazione dell'export.
- UI: `ui.render` su `Pane` (timeline filtrabile, dettaglio, statistiche) e `AbovePrompt` (contatori); sparkline come un solo `Raster` (mai un `Box` per cella); in test `$.ui.mount` su più superfici.

**Architettura proposta.**
- Nucleo puro: `RecRow` normalizzata (sotto), `push()` con anello e conteggio degli scartati, statistiche (percentili, tassi di errore, throughput) come funzioni di una finestra scorrevole, `toExport()`, `toOtlp()` (mappatura riga -> span), redazione con livelli `none | summary | full` (come l'opzione `detail` di `02-flightdeck`).
- Adapter: gli hook di osservazione non modificano nulla (`next(e)` sempre), non lanciano (tutto in try/catch interno) e scrivono nello stato con un solo `update()` per evento (l'id nasce dentro la stessa scrittura che inserisce la riga, come nel contratto di `02-flightdeck`).
- Persistenza: scrivere l'anello su disco a `turn.complete` (non a `session.end`, che ha 1,5 s per tutti gli hook, PF-18). Replay: un pannello che legge un file di export e avanza con un timer (`$.clock.every`), senza ri-eseguire nulla.
- OpenTelemetry: due strade. (a) `$.http.fetch` verso un collettore locale con OTLP/HTTP; (b) esporre un noun (I-08) `$.recorder.mark()` perché altre mod emettano marche. Una traccia per interazione, da `prompt.submit` a `turn.complete`, con una span per chiamata di strumento, come fa autotel. [osservato nel repo jagreehal/autotel]
- Esempio di riga e di export (verificato con `tsc` e con un test sull'anello, plugin `kb13-cost`, sulla 2.1.296):

```ts
// hooks/core/rec.ts - puro
export const REC_SCHEMA = 'kb13.recorder/1' as const

export type RecKind = 'tool' | 'check' | 'step' | 'turn' | 'spawn' | 'measure' | 'mark'
export type RecRow = {
  seq: number              // monotono, assegnato dentro lo stesso update() che inserisce la riga
  at: number               // da $.clock.now(), mai Date.now()
  kind: RecKind
  name: string             // strumento, modello o marca
  agentId?: string
  ownMs?: number           // durata misurata attorno a next(e), non tempo di CPU
  verdict?: 'allow' | 'ask' | 'deny' | 'error'
  tokens?: { input: number; output: number; cacheRead: number; cacheWrite: number }
  note?: string            // gia' redatta e troncata
}
export type RecExport = {
  schema: typeof REC_SCHEMA
  claude: string           // da $.session.version()
  startedAt: number
  dropped: number          // righe uscite dall'anello
  rows: RecRow[]
}

export function push(ring: readonly RecRow[], row: Omit<RecRow, 'seq'>, seq: number, cap: number) {
  const next = [...ring, { ...row, seq }]
  const over = Math.max(0, next.length - cap)
  return { ring: next.slice(over), dropped: over }
}
```

**Rischi.**
- Privacy: comandi, percorsi e argomenti sono dati sensibili; il livello predefinito è `summary` (programma di Bash, nome del file, host), `full` solo su richiesta e con avviso nel pannello.
- Ridisegno: `$.ui.invalidate` è limitato a 10/s (30/s per pannello o banda visibili) e un albero la cui altezza cambia a ogni disegno si ridisegna senza fine (PF-21); `$.state.set` durante `ui.render` è vietato (PF-25).
- Limiti di dimensione: 4 MiB per `$.store` in totale e per file (PF-19): l'anello ha un tetto e il conteggio degli scartati è visibile.
- Eventi non visibili: i subagenti avviati da timer sfuggono a `tool.call`/`turn.step` (PF-34) e il kit non può sollevare una chiamata di strumento di un subagente (PF-51): il registratore deve dichiarare ciò che non vede.
- Un hook di osservazione lento ritarda tutto: nessuna I/O sincrona nel percorso caldo; la scrittura su disco va fuori dagli hook gating.
- Export OTel: `$.process.run` + `$.http.fetch` sono la combinazione che Pluto Security segnala come ad alto rischio [terze parti]; il registratore usa solo `$.http.fetch`, verso un host dichiarato in configurazione.

**Test.**
- Puri: anello (tetto, `dropped`), percentili, mappatura riga -> span, redazione per livello.
- Con il kit: stub di `tool.call` e `$.tool.call` ripetuti, asserire il contenuto dello stato; `$.ui.mount` su `['terminal', 'desktop']` con un ciclo (stesso corpo di test); `ui.find` è asincrono e va atteso (PF-49).
- Sonda di carico: 1.000 eventi in un test e verifica del tempo di `update()` (il tempo non deve crescere con la lunghezza dell'anello se l'anello è limitato).

**Stima.** L con replay, export OTLP e pannello a più viste (rabe: 8.248 righe con sette sorgenti; flightdeck: 1.713); S/M per l'anello più l'export JSON. [dedotto]

---

### I-04 Supervisore multi-agente con budget di spawn

| Voce | Valore |
|---|---|
| Complessità | XL (circa 6.000-10.000 righe, più worktree e pannello); MVP M (circa 1.500-2.500: gate di spawn, registro, banda) |
| Esiste già? | Parziale: agent-usage-guard (gate con prenotazione, fusibile, record dei pari tra sessioni), night-shift (lavoratore inattivo in un worktree per compito, tetti di spesa), swarm-mod (sciame da un pannello), rabe e flightdeck (cruscotti), human-in-the-loop (escalation all'umano) |
| Esempio vicino | [../esempi/03-tools-agents-broker/](../esempi/03-tools-agents-broker/) (subagent reviewer registrato con `$.agent.register`, registro dei lavori, tetti), [../esempi/02-flightdeck/](../esempi/02-flightdeck/) (tipi di agente nella timeline) |
| Confronto / pattern | File 12: 3.2, 3.7, scheda night-shift (sezione 4); file 11: P2, P4, P5, P10 |

**Problema.** Il modello può avviare molti subagenti in parallelo (anche workflow e teammate): senza un governo si perdono controllo del costo, isolamento dei file e visibilità. Servono un tetto di concorrenza e di spesa, un luogo isolato per ogni compito, un quadro vivo e un'escalation verso la persona.

**Eventi, API e UI.**
- `agent.offer` (rifiuto `{ isOffered: false }`): nasconde al modello un tipo di agente, mentre `$.agent.spawn` della mod continua a funzionare. [doc ufficiale, d.ts]
- `agent.spawn` (rifiuto `{ deny }`): il gate. Campi utili in `e`: `subagentType`, `provider`, `model` (riscrivibile; ignorato per i fork), `parentAgentId`, `background`, `fork`, `isTeammate`, `workflow { runId, agentIndex }` (un workflow si può solo rifiutare), `name`, `cwd` (riscrivibile: è la cartella in cui gira il subagente, quindi un worktree). [doc ufficiale, d.ts]
- Osservazione per agente: `tool.call`, `tool.check`, `turn.step` (con `agentId`), `turn.complete` (con `agentId` e `usage`), `classic.SubagentStart`, `classic.SubagentStop`. Un subagente avviato da `$.agent.spawn` della stessa mod "steps past that hook": la mod non vede le chiamate dei propri figli, tutte le altre mod sì; `turn.complete` invece lo vedono tutti, e la mod deve porsi da sola un limite. [doc ufficiale, d.ts]
- API: `$.agent.register` (tipo `<plugin>:<nome>` con prompt, strumenti, modello, `permissionMode`, `maxTurns`), `$.agent.spawn` (restituisce `{ model, agentId }`; la risposta è il `turn.complete` con quell'`agentId`), `$.agent.list()` (anche teammate, con stati inattivo e in attesa dalla 2.1.289), `$.process.run(['git', 'worktree', ...])`, `$.session.send` verso altre sessioni, `$.clock.every`, `$.store`.
- UI: corsie per agente (pannello), banda con contatori, pulsanti distruttivi legati al bersaglio e da armare (come in rabe).

**Architettura proposta.**
- Nucleo puro in stile usage-guard: ogni funzione prende stato, configurazione e `now` e restituisce un verdetto `allow | deny | drop | ask`; chiamate memorizzate come impronte, non come contenuto; scala di rifiuti con un fusibile per agente (P4). [osservato nel repo rbartoli/agent-usage-guard]
- Prenotazione atomica (P5): nel gate di `agent.spawn` verdetto e prenotazione avvengono nello stesso `update()` con `ifVersion`; poi `next(e)` in `try/finally` con rilascio. Così un lotto di cinque spawn contro un limite di quattro ne lascia passare esattamente quattro.
- Registro in `$.state` (P2) con un record per agente: `agentId`, tipo, stato, inizio, `usage` cumulato, worktree, esito. Viste pure sul registro.
- Isolamento: per i compiti scriventi creare un worktree con `$.process.run(['git', 'worktree', 'add', ...])` e riscrivere `cwd` in `agent.spawn`; pulizia a fine compito e all'avvio (worktree orfani). Il confronto è night-shift (un worktree per compito, branch, tetti di spesa, rapporto del mattino). [osservato nel repo mako-code/gobworks]
- Escalation: quando un agente raggiunge un tetto o un compito richiede una decisione umana, la richiesta va nella casella di I-15 invece di bloccare.
- Politica headless dichiarata: senza interfaccia non si può chiedere (P10); i tetti si applicano comunque.

**Rischi.**
- Gli spawn lanciati da un timer (`$.clock.after`, `$.clock.every`) non sono intercettati dagli hook di quel ciclo (PF-34, misurato da ctx-handoff): il gate deve valere anche per la mod stessa e dichiarare il limite.
- `deny` dopo `next(e)` su `agent.spawn` è un guasto dell'hook (PF-32); giudicare prima, rilasciare nel `finally`.
- Costi: ogni subagente parte con il proprio contesto; un fork eredita contesto e modello. Il tetto va su numero, profondità e spesa stimata (I-05).
- Worktree su Windows: percorsi lunghi, file bloccati da processi, cancellazione che fallisce [dedotto, non provato]; sempre barre in avanti e controllo dell'esito di `git`.
- Carico sul worker unico: ogni hook su `turn.step` e `tool.call` per tutti gli agenti passa dal worker condiviso (PF-22); tre crash non attribuibili scaricano tutte le mod non built-in (PF-17).
- Nomi agente limitati a 256 caratteri (2.1.292); i teammate con lo stesso nome ricevono un suffisso (`scout-2`).
- Workflow agent: si possono solo rifiutare, non riscrivere; richieste di supporto aperte (#100916, #100917, #100918). [terze parti: elenco issue, nota 05]

**Test.**
- Puri: scala di rifiuti, prenotazione/rilascio, fusibile; una "API finta" che esercita l'adapter (come `demo/scripted-api.ts` di usage-guard). [osservato nel repo]
- Con il kit: cinque `$.agent.spawn` paralleli con limite quattro; `agent.offer` che nasconde un tipo; `turn.complete` con `agentId` che chiude la prenotazione.
- Il kit non può sollevare la chiamata di strumento di un subagente né un controllo di permesso dentro una chiamata (PF-51): quella parte va nel nucleo puro e in una prova manuale.

**Stima.** XL: usage-guard (2.747) più rabe (8.248) più il lavoro sui worktree; M se ci si limita al gate, al registro e alla banda. [dedotto]

### I-05 Governor di costo consapevole della cache

| Voce | Valore |
|---|---|
| Complessità | M (circa 1.200-2.500 righe); MVP S (circa 400-700: misura e banda, modalità `observe`) |
| Esiste già? | Parziale: jev-router (instrada modello ed effort con "cache guard" e tetto), usage-guard (budget e spawn), cctop (previsione di esaurimento dei limiti), flightdeck e rabe (costo da tabella prezzi), aside (misure del costo dei fork) |
| Esempio vicino | [../esempi/02-flightdeck/](../esempi/02-flightdeck/) (contatori, finestra scorrevole), [../esempi/04-prompt-orchestrator/](../esempi/04-prompt-orchestrator/) (cache a validità mtime/dimensione) |
| Confronto / pattern | File 12: 3.7, scheda jev-router e aside (sezione 4), 3.2 (tabella prezzi); file 11: P4, P11 |

**Problema.** Il costo di una sessione dipende da cache, modello ed effort. Cambiare modello o effort a metà conversazione invalida la cache del prompt (misurato da ctx-handoff, PF-58), e un fork non riusa la cache del genitore secondo l'issue #100699 (aperta, PF-59). Serve un governor che prezzi l'azione prima di compierla e che sappia quando "risparmiare" costa di più.

**Eventi, API e UI.**
- `session.measure` (osservazione; `e.context`, `e.rateLimits` con `percentUsed`, `e.cost` assente dove l'host non tiene un registro, `e.changed`): scatta quando un'unità si muove.
- `turn.step` (generatore; `model` ed `effort` riscrivibili in discesa; il risultato porta `usage` e `stopReason`) e `turn.complete` (`usage`).
- `agent.spawn` (`model` riscrivibile; i fork ereditano), `prompt.submit` (avviso o rifiuto con `{ drop }` oltre un tetto).
- API: `$.session.usage()` (contesto, finestre di limite, costo; `{ breakdown: 'summary' }` stima in locale senza chiamate), `$.state`, `$.store`, `$.fs.read` per una tabella di prezzi in un file (come `pricesFile` di rabe: nessun prezzo nel codice), `$.ui.status`, `$.ui.toast`.
- `$.model.complete` con `cache: true` sull'ultimo blocco fisso quando la mod stessa chiama il modello (lettura di cache entro cinque minuti da `usage.cache_read_input_tokens`; su Bedrock, Vertex, Foundry o dietro un gateway la cache si ritrova solo se il prompt si apre allo stesso modo). [doc ufficiale, skill bundled]
- UI: banda con spesa, contesto e finestre di limite; `/budget` per soglie.

**Architettura proposta.**
- Nucleo puro: `costOf(usage, prices)`, `projectBurn(history, window)` (previsione di esaurimento), `planStep(facts) -> { model, changed, reason }`. La regola di fondo: nessun cambio di modello o effort se la cache è calda e il passo non è il primo di un turno dopo un periodo di inattività; sì per i subagenti (hanno una cache propria) e quando la cache è comunque fredda. [dedotto da PF-58]
- Modalità `observe` (predefinita) che registra il piano nel log di debug senza cambiare nulla, e `enforce`: prima si misura quante volte la regola scatterebbe e quanto risparmierebbe, poi si attiva.
- Soglie con isteresi (un toast per soglia, non a ogni misura) e dimenticanza del flag di chiusura dopo un intervallo (PF-62).
- Esempio verificato (`kb13-cost`, sezione 1.5): pianificatore puro e adapter con generatore.

```ts
// hooks/core/plan.ts - puro
export type Mode = 'observe' | 'enforce'
export type StepFacts = {
  model: string          // il modello gia' scelto dal motore per questo passo
  cheapModel: string     // alias economico da userConfig
  idleMs: number         // tempo dall'ultimo passo di questa conversazione
  coldAfterMs: number
  stepIndex: number
  isSubagent: boolean
  mode: Mode
}
export type Plan = { model: string; changed: boolean; reason: string }

// Cambiare modello (o effort) invalida la cache del prompt: ammesso solo se e'
// comunque fredda, o per un subagente (cache propria).
export function planStep(f: StepFacts): Plan {
  const keep = (reason: string): Plan => ({ model: f.model, changed: false, reason })
  if (f.model === f.cheapModel) return keep('already on the cheap model')
  if (f.mode === 'observe') return keep('observe mode: no change')
  if (f.isSubagent) return { model: f.cheapModel, changed: true, reason: 'subagent: own cache' }
  if (f.idleMs >= f.coldAfterMs && f.stepIndex === 0) {
    return { model: f.cheapModel, changed: true, reason: 'cache is cold anyway' }
  }
  return keep('cache is warm: switching would rewrite it')
}
```

```ts
// hooks/register.ts (estratto) - il generatore e' l'unica forma che carica su turn.step
on('turn.step', async function* ($, e, next) {
  const now = await $.clock.now()
  const plan = planStep({
    model: e.model, cheapModel: String(options.cheapModel),
    idleMs: lastStepAt === 0 ? Infinity : now - lastStepAt,
    coldAfterMs: Number(options.coldAfterSeconds) * 1000,
    stepIndex: e.index, isSubagent: e.agentId !== undefined, mode: options.mode as Mode,
  })
  lastStepAt = now // solo ottimizzazione: dopo una ricarica la cache si tratta come fredda
  $.ui.log(`step ${e.index}: ${plan.reason}`, { to: 'debug' })
  return yield* next(plan.changed ? { ...e, model: plan.model } : e)
})
```

**Rischi.**
- Cache: cambiare modello o effort in `turn.step` invalida la cache; la cache è per account (il primo turno su un altro account la riscrive). Misurare con `usage.cache_read_input_tokens` prima e dopo, non fidarsi di regole teoriche (PF-58, PF-59).
- Dati assenti: `usage` è `null` se la richiesta è fallita; `cost` manca dove l'host non tiene un registro; `rateLimits` è vuoto fuori da un abbonamento; il costo effettivo dipende da piani e gateway [doc ufficiale per i campi; il resto dedotto].
- Alias di modello contro identificatori completi, modelli bloccati: una riscrittura verso un modello non disponibile fa fallire la richiesta; verificare con una chiamata di prova all'avvio o fallback sul modello originale.
- Decisioni nel percorso caldo: `turn.step` passa per il worker a ogni richiesta; nessuna I/O lenta lì dentro (PF-22).
- Il tempo proprio di un hook è limitato a 10 s e il tempo dentro `$` non conta (tranne `$.clock.sleep`): non fare polling con `sleep` in un generatore (si paga ogni sleep dallo stesso budget).

**Test.**
- Tabella su `planStep` (provata: `kb13-cost`, 3 test); simulazioni di serie storiche di `usage` per `projectBurn`.
- Con il kit: `$.session.usage` non ha stub di default, quindi stub esplicito; clock finto per `idleMs` (`mock.clock` parte da 0, PF-50).
- Prova manuale in modalità `observe` su una sessione reale per contare le volte in cui `enforce` avrebbe agito.

**Stima.** M: jev-router (1.946 righe) e usage-guard (2.747) sono i confronti; la tabella prezzi e la banda aggiungono poco. [dedotto]

### I-06 Memoria tipizzata con evidenza

| Voce | Valore |
|---|---|
| Complessità | L (circa 3.000-6.000 righe); MVP M (circa 1.200-1.800: note per workspace, iniezione, verifica dell'evidenza) |
| Esiste già? | Parziale: ctx-handoff (memorie `user`, `feedback`, `project`, `reference` con evidenza verificata, scadenza dei fatti a 30 giorni), lcm (memoria a lungo termine con daemon), segmem (`hooks.ts` di 235 righe), workface (note modificabili dall'utente) |
| Esempio vicino | [../esempi/03-tools-agents-broker/](../esempi/03-tools-agents-broker/) (tool di memoria di progetto con tetto e compattazione), [../esempi/04-prompt-orchestrator/](../esempi/04-prompt-orchestrator/) (iniezione in `prompt.compose`) |
| Confronto / pattern | File 12: 3.4, 3.11, scheda workface (sezione 4); file 11: P6, P7, P13, P16 |

**Problema.** Le conversazioni lunghe perdono ciò che conta (preferenze, decisioni, fatti sul repository); riassumere ogni volta è costoso e può inventare. Serve una memoria che sa DA DOVE viene ogni voce e la scarta se la prova non regge.

**Eventi, API e UI.**
- Carico: `session.start` (leggere e preparare), `classic.SessionStart` (con `source` `startup | resume | clear | fork | compact`, per reiniettare dopo `/clear` o compattazione), `prompt.context` (blocchi di contesto del primo messaggio: scatta una volta per conversazione, salvo compattazione, `/clear` o `$.ui.invalidate("prompt.context")`, PF-28), `prompt.section`/`prompt.compose` (sezioni del system prompt).
- Scrittura: `turn.complete` e `session.compact` (distillare), non `session.end` (1,5 s per tutti gli hook, PF-18).
- API: `$.model.complete` (distillazione con modello piccolo; ctx-handoff NON usa un fork perché un fork usa sempre il modello principale e l'intero prefisso a prezzo pieno a cache scaduta), `$.session.messages()` (al massimo gli ultimi 4.096 messaggi, per verificare le citazioni), `$.store` (persistenza condivisa tra sessioni, JSON unico da 4 MiB), `$.tool.register` (tool di ricerca `mcp__<plugin>__memory_search`), `$.fs` per un file di regole per repository, `$.settings.read`.
- UI: pannello note modificabile dalla persona (workface), banda con il numero di voci attive.

**Architettura proposta.**
- Nucleo puro: tipi di voce (`user | feedback | project | reference`), `verifyEvidence(entry, userMessages)` (le voci `user` e `feedback` devono portare una citazione che compare alla lettera tra i messaggi dell'utente, altrimenti sono scartate), scadenza (per esempio fatti archiviati dopo 30 giorni senza nuova evidenza), ranking per la ricerca, `migrate()` dello schema (P13).
- Iniezione: un unico blocco di memoria in `prompt.context` (una volta per conversazione) invece di cambiare una sezione del system prompt a ogni turno, che romperebbe la cache. [dedotto]
- Promozione a regola del repository: la mod NON scrive file del repository (una scrittura da mod aggira le richieste di permesso): istruisce il modello a proporre la modifica con i suoi strumenti, che passano dai permessi. [osservato nel repo cablate/ctx-handoff-mod]
- Persistenza: contatori e memoria per workspace in `$.store` con una coda in-process che serializza i read-modify-write (il file è condiviso tra processi e non è atomico: 300 incrementi lasciano 180-190, PF-26). Oltre i 4 MiB o per ricerca vettoriale: daemon sidecar (I-12).
- Quarantena: ciò che arriva da contenuti non fidati (pagine web, output di strumenti) non entra mai in memoria senza evidenza e provenienza; ogni voce ha `source`.

**Rischi.**
- Avvelenamento: un'istruzione ostile in un file letto finisce in memoria e poi in ogni sessione. Rimedio: evidenza dall'utente per le voci normative, provenienza visibile, pannello di revisione, nessuna voce "regola" senza approvazione.
- Dati sensibili: segreti e dati personali nelle note; redazione prima di scrivere (I-09), cartella dati fuori dal repository.
- Fork: non annullabile e senza strumenti; `nothing-to-fork` dopo `/clear`; circa 28 s su 800k token (misura di ctx-handoff); non riusa sempre la cache (PF-59). [osservato nel repo cablate/ctx-handoff-mod]
- Race tra processi su `$.store` (PF-26) e limite di 4 MiB (PF-19); tool ritirati se non ri-registrati a ogni avvio (PF-27).
- Stato azzerato da `/clear`, `/resume`, `/branch` (PF-24): ripristinare da `$.store` (P16).
- Alcune misure dell'autore di ctx-handoff sono marcate "not verified on a real run" (per esempio il blocco su `classic.Stop`): non assumerle. [osservato nel repo]

**Test.**
- Puri: verifica dell'evidenza (citazione presente, parafrasata, assente), scadenza, migrazione, ranking.
- Con il kit: `session.start` che carica da `$.store` finto (`mock.store`), `prompt.context` che restituisce il blocco, ripristino dopo un `classic.SessionStart` con `source: 'clear'` (`$.classic.SessionStart({ source: 'clear' })`).
- Ostili: memoria da 4 MiB, citazione con caratteri speciali, segreti nella nota, due processi che scrivono insieme (simulati con un'interleaving nella coda).

**Stima.** L: ctx-handoff (5.950 righe, 3.581 di test) è il confronto; un MVP che salva note, le verifica e le inietta sta in M. [dedotto]

### I-07 Broker di capacità richiamabile dal modello

| Voce | Valore |
|---|---|
| Complessità | M/L (circa 2.000-4.000 righe); MVP S/M (circa 800-1.200: due o tre tool, livelli, tetto, audit) |
| Esiste già? | Parziale: ruflo-console `hooks/model-tools.ts` (quattro tool per pilotare la propria superficie, livelli `off`, `read`, `write`, `manage`, `full`, tetto per turno), human-in-the-loop (tool per assegnare compiti a una persona) |
| Esempio vicino | [../esempi/03-tools-agents-broker/](../esempi/03-tools-agents-broker/) (esempio diretto: livelli `off`, `read`, `write`, conferme, tetto per turno, audit con redazione, subagent reviewer) |
| Confronto / pattern | File 12: 3.10, 3.9; file 11: P7, P10 |

**Problema.** Si vuole che il modello possa usare capacità della mod (memoria di progetto, checklist, apertura di un pannello, un controllo) con confini chiari: che cosa può fare, quanto spesso, con quale conferma, con quale registro. Un MCP esterno aggiunge un processo; un tool in-process con livelli è più leggero.

**Eventi, API e UI.**
- `$.tool.register` (nome, descrizione, schema di input; il tool compare come `mcp__<plugin>__<nome>` e per default sta dietro ToolSearch; `isDeferred: false` mette lo schema subito nell'elenco, un hook `tool.describe` ha la precedenza) a ogni `session.start` (PF-27: i tool non ri-registrati vengono ritirati).
- `tool.call` con matcher `{ tool: 'mcp__<plugin>__<nome>' }`: l'unico file che risponde a `tool.call`, e solo per i propri nomi; una chiamata che nessun hook risolve fallisce dicendolo.
- `tool.describe` (descrizione e collocazione), `turn.start`/`turn.complete` (azzerare i contatori del turno), `agent.offer` per nascondere il reviewer al modello e tenerlo solo per il tool.
- API: `$.ui.ask` (conferme; senza interfaccia o dentro un subagente si nega), `$.agent.register`/`$.agent.spawn` (il reviewer), `$.store` (note), `$.tool.check` (anteprima del verdetto di permesso), `$.session.messages`.
- UI: pannello di audit, comando `/broker`, banda con contatori.

**Architettura proposta.**
- Nucleo puro: specifiche dei tool (nome, classe di azione `read | write | network | install | spend | delete`, livello minimo), `validate(input, schema)` su ogni input (il modello può mandare qualsiasi cosa), `authorize(level, action, counters) -> allow | deny(reason) | ask`, `redact()` per l'audit, `compact()` per le note.
- Adapter: un solo handler per i nomi propri; ogni chiamata passa per `validate -> authorize -> (ask) -> execute -> audit`; il tetto per turno (`maxCallsPerTurn`, con un terzo per le scritture) si azzera su `turn.start`.
- Livelli come impostazione utente (`off | read | write`), non scelta del modello; un tool "richiedi un livello superiore" instrada verso una conferma umana, non sale da solo.
- Politica headless: in `claude -p` e nei subagenti le azioni da confermare vengono negate (P10).
- Il reviewer è un tipo di agente registrato (`<plugin>:reviewer`) con strumenti di sola lettura, avviato dal tool; la sua risposta è il suo `turn.complete`.

**Rischi.**
- Confused deputy: contenuti non fidati (pagine, file) istruiscono il modello a usare i tuoi tool; limitare le classi di azione, richiedere conferma per ciò che scrive, mai restituire segreti. [dedotto]
- `$.prompt.submit({ text, asUser: true })` fa leggere il testo al modello come parole della persona, senza la cornice "The <plugin> plugin sent a message" (per gli hook l'origine resta `{ kind: 'plugin', asUser: true }`): rischio alto se il contenuto non è controllato; preferire un prompt con cornice o `$.session.append` (P7). [doc ufficiale, d.ts]
- Lo schema di input viaggia a ogni richiesta (una riga oltre 65.536 caratteri avverte): tenere gli schemi corti; un tool con `isDeferred: false` pesa sul prompt.
- Contatori che non reggono alla ricarica: stare in `$.state` (PF-23); tool ritirati (PF-27).
- Le chiamate annidate `$.tool.call` in auto mode sono rifiutate se nessuna regola `allow` le copre (issue #100575, aperta). [terze parti, nota 05]
- Windows: percorsi nelle note e nel file di audit con barre in avanti; nessuna shell.

**Test.**
- Puri: `authorize` su tutta la matrice livello x classe x conferma; `validate` con input malformati; `redact`.
- Con il kit: `$.tool.call({ tool: 'mcp__broker__save', ... })` per livelli diversi (opzioni di `test`), tetto per turno (la chiamata oltre il tetto è negata), stub di `tool.call` per `AskUserQuestion` (come `$.ui.ask`) con `{ deny }` per simulare l'assenza di interfaccia.
- Ostili: input con tipi sbagliati, stringhe da megabyte, nome di tool di un'altra mod, chiamata dentro un subagente.

**Stima.** M per il broker con tre tool; L con reviewer, pannello, migrazioni e più classi di azione (ruflo-console è un caso estremo: 57.285 righe, qualità oltre la struttura non valutata). [dedotto]

### I-08 Mod che fornisce un noun (piattaforma)

| Voce | Valore |
|---|---|
| Complessità | M (circa 1.000-2.500 righe per il provider, più il consumer); MVP S (circa 500-900) |
| Esiste già? | Sì come tecnica: `telemetry` (noun `$.telemetry`), claude-skins (`$.skins`), autotel (`$.autotel`). Non ho visto un ecosistema di consumer con `dependencies` [dedotto] |
| Esempio vicino | [../esempi/05-noun-platform/](../esempi/05-noun-platform/) (`vault-provider` fornisce `$.vault`, `vault-consumer` lo usa con `dependencies`) |
| Confronto / pattern | File 12: 2.1 (telemetry), 3.6, scheda autotel; file 11: P13, PF-44; file 06 per i contratti |

**Problema.** Più mod dello stesso autore (o di autori diversi) vogliono condividere una capacità (cache con TTL, registratore, policy, budget) senza accoppiarsi per variabili globali. Un noun aggiunto a `$` offre un'API tipizzata, osservabile e rifiutabile dalle altre mod.

**Eventi, API e UI.**
- `engine.create`: il passo che costruisce `$`; la mod restituisce `{ ...built, vault: { ... } }`. [doc ufficiale, skill bundled]
- Ogni metodo del noun è un evento `<noun>.<metodo>` che le altre mod possono osservare, riscrivere, rifiutare con `{ deny }` o sostituire rispondendo `{ value }`. Ogni metodo prende UN solo argomento (un oggetto di dati). [osservato in `05-noun-platform/vault-provider/types/index.d.ts`]
- Contratto: un solo `.d.ts` autonomo (nessun `import` o `reference`), con tipi esportati i cui nomi iniziano per il nome PascalCase del noun, e `declare module 'claude-code' { interface EngineInterface { vault: Vault } }`; indicato in `plugin.json` come `"types": "./types/index.d.ts"`. Il consumer elenca il provider sotto `dependencies` e il motore posa il contratto in `.claude-plugin/types/<provider>/index.d.ts`. `claude plugin validate` controlla il contratto. [doc ufficiale, skill bundled]
- API usate dal provider: `$.store` (sotto quote per namespace entro i 4 MiB), `$.clock`, `$.settings`.

**Architettura proposta.**
- Provider: nucleo puro (validazione dei nomi, quote, TTL, versioni compare-and-swap), adapter minimo che costruisce il noun in `engine.create` e implementa i metodi sopra il nucleo. Esiti attesi (conflitto di versione, quota, valore troppo grande) come risultati tipizzati; errori di programmazione come rifiuti della promessa.
- Un metodo `info()` che restituisce `apiVersion` (semver del CONTRATTO, non del plugin): il consumer verifica la compatibilità a runtime. Cambiare forma a un metodo significa cambiare la major.
- Consumer: `dependencies: [{ "name": "vault-provider", "version": "^0.1.0" }]`; test del consumer con uno stub del provider (la regola del README di Anthropic: test di contratto con un provider finto).
- Evitare il noun quando basta una libreria interna: un noun serve se la capacità deve essere condivisa tra plugin distinti o osservata/rifiutata da policy.

**Rischi.**
- Rottura del contratto tra versioni: due plugin installati in tempi diversi; `apiVersion` e `dependencies` con intervalli; messaggi di errore noti della pagina `dependencies` (`Dependency "X@mkt" ... is not in the allowlist`, `has conflicting version requirements`, `is disabled — enable it or remove the dependency`). [doc ufficiale]
- Dipendenze tra marketplace diversi richiedono `allowCrossMarketplaceDependenciesOn`. [doc ufficiale]
- Poiché i metodi passano dalla catena, una policy può rifiutarli: il consumer deve gestire `{ deny }` e i rifiuti come esito normale.
- Tier e ordine: il provider deve caricarsi prima del consumer; dove il tier è ambiguo (PF-44) provare l'ordine reale.
- Il noun è un'API pubblica: non esporre segreti, non fidarsi del chiamante; se serve identificarlo, `next.origin` dice chi ha chiamato.

**Test.**
- Provider: test sul nucleo e test dell'adapter con un chiamante inline (`plugins`); contratto verificato da `claude plugin validate`.
- Consumer: stub del noun nei test (il test non ha il provider), più un test di integrazione con il provider come plugin inline.
- Compatibilità: test che confronta `apiVersion` e fallisce se cambia senza un cambio di major.

**Stima.** M: il provider dell'esempio (`vault-provider`, con TTL, quote e CAS) è già una piattaforma piccola; il costo vero è la disciplina di versionamento. [dedotto]

---

### I-09 Firewall di supply chain e di prompt injection

| Voce | Valore |
|---|---|
| Complessità | M/L (circa 1.500-3.500 righe); MVP S (circa 500-800: redazione dei risultati e domanda prima di installare pacchetti) |
| Esiste già? | Parziale: installguard (consulta il registro prima che Claude installi un pacchetto), ultramod `secrets` (redazione e rifiuto di segreti), topic-filter-mod (sostituisce argomenti scelti prima che il modello li legga; GPL-3.0), context-diet (riduce gli output enormi dei tool) |
| Esempio vicino | [../esempi/01-policy-guard/](../esempi/01-policy-guard/) (analisi della shell, classi di percorso), [../esempi/03-tools-agents-broker/](../esempi/03-tools-agents-broker/) (redazione dei segreti nell'audit) |
| Confronto / pattern | File 12: 3.5, scheda installguard, topic-filter-mod, context-diet; file 11: P3, P4, P14; file 08 per il modello di minaccia |

**Problema.** Il modello legge contenuti non fidati (pagine, file, risposte di tool) e può essere indotto a installare pacchetti inesistenti o sosia, a emettere segreti o a obbedire a istruzioni nascoste. Le regole di permesso non guardano il contenuto di ciò che entra nel contesto. Una mod può filtrare ciò che il modello LEGGE e chiedere conferma su ciò che sta per eseguire.

**Eventi, API e UI.**
- `tool.call` con matcher `{ tool: 'Bash' }` per le installazioni (`npm|pnpm|yarn|bun install|add|i`, `pip install`...): estrarre i nomi dei pacchetti, interrogare, chiedere o rifiutare. Rifiuto `{ deny }`, `.catch` fail-closed.
- `session.append` con matcher `{ door: 'tool-result' }` (le porte sono `prompt`, `command`, `response`, `tool-result`, `tool-message`, `delivery`, `attachment`, `hook-context`, `note`, `compaction`, `notice`): riscrive solo i blocchi `text` e il `content` di un `tool_result` (anche `is_error`); thinking, tool_use e `tool_use_id` il motore li rimette a posto; una riga che il motore aggiunge non si rifiuta (tranne quella di una chiamata `$.session.append` di un plugin). Il testo riscritto è ciò che il modello legge e ciò che finisce nella trascrizione. [doc ufficiale, skill bundled]
- `session.receive` (testo e `event { source, kind, from, data, untrustedKeys }`): consegne da altre sessioni o canali; il campo `untrustedKeys` marca ciò che non va fidato. [doc ufficiale, d.ts]
- `prompt.mention` (matcher `{ path: /\.env$/ }`): un file nominato con `@` nel prompt, prima che sia letto per il modello; si può cambiare `path`, `offset` e `limit` oppure rifiutare. I file coperti da una regola `deny` e le directory non sollevano l'evento. [doc ufficiale, d.ts]
- API: `$.http.fetch` (registri dei pacchetti: nome esistente, età del rilascio, distanza da nomi noti; corpo massimo 4 MiB; HEAD rifiutato se `Content-Length` supera il limite), `$.model.classify` (etichetta un testo con il modello piccolo; `undefined` se nessuna etichetta; rifiuta se la richiesta fallisce), `$.ui.ask`, `$.store` (cache dei verdetti con TTL), `$.settings.read`.
- UI: dialoghi di conferma con il motivo; un contatore nella banda per i risultati redatti.

**Architettura proposta.**
- Nucleo puro: `installTargets(command)`, `scorePackage(meta)`, `redactBlocks(blocks)` (ricorsivo sui blocchi annidati), `classifyHeuristics(text)` (pattern di istruzioni nascoste), tutto con tabelle di casi.
- Tre livelli di postura per ciascun controllo: `off | warn | ask | deny`; predefinito `warn` (registra e mostra un toast), così la prima iterazione non rompe i flussi di lavoro.
- Per i risultati di strumenti: redazione dei segreti SEMPRE attiva (piccoli falsi positivi accettabili) e, a scelta, un marcatore "contenuto non fidato" davanti al testo di strumenti di rete; il classificatore del modello su contenuti recuperati è facoltativo, costoso e probabilistico: serve come segnale per una conferma, mai come barriera.
- Allow-list per pacchetti e registri in `userConfig`; i nomi già noti non chiedono nulla.
- Esempio verificato (`kb13-fw`, sezione 1.5): nucleo di redazione e adapter con due hook, entrambi con `.catch`.

```ts
// hooks/register.ts (kb13-fw) - due guardie con postura di fallimento esplicita
export const register: Register = (on, options) => {
  // Ciò che il modello legge: risultati degli strumenti, ripuliti prima di entrare nella conversazione.
  on('session.append', { door: 'tool-result' }, (_$, e, next) =>
    next({ ...e, message: { ...e.message, content: redactBlocks(e.message.content) } }),
  ).catch((_$, e, next) =>
    next({ ...e, message: { ...e.message, content: [{ type: 'text', text: '[result withheld: redaction failed]' }] } }),
  )

  // Installazioni di pacchetti: chiedi per ogni nome fuori dalla lista consentita.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const allowed = new Set(String(options.allowInstall).split(',').map(s => s.trim()).filter(Boolean))
    const unknown = installTargets(e.command).filter(p => !allowed.has(p))
    if (unknown.length === 0) return next(e)
    const answer = await $.ui.ask(`Install ${unknown.join(', ')}?`, { options: ['Allow once', 'Refuse'] }).catch(() => 'Refuse')
    return answer === 'Allow once' ? next(e) : { deny: `Install of ${unknown.join(', ')} refused by the user.` }
  }).catch((_$, e, next) => (next.called ? next(e) : { deny: 'kb13-fw: the install guard failed.' }))
}
```

**Rischi.**
- Il controllo del testo del comando è aggirabile (`$(...)`, alias, script, `bash -c`, `xargs`): è un promemoria, non un confine (PF-35). Affiancare regole `deny` e, dove serve, la sandbox.
- Il canale di rete della mod è esso stesso un canale di esfiltrazione: l'interrogazione al registro rivela i nomi dei pacchetti; limitare gli host a una lista dichiarata e documentare ciò che esce. `$.process.run` + `$.http.fetch` è la combinazione segnalata da Pluto Security [terze parti]; il firewall usa solo `$.http.fetch`.
- La redazione cambia ciò che il modello vede: un falso positivo può rompere un flusso (un token di esempio in un test). Contatore visibile e modalità `warn` all'inizio.
- Latenza: ogni hook sul percorso caldo di `tool.call` ha 10 s di tempo proprio; interrogare un registro lento va fatto con un limite (`timeoutMs`) e con degrado dichiarato (fail-open per le interrogazioni di rete, fail-closed per la redazione).
- Modifica dell'input dopo la revisione dell'auto mode: la chiamata viene rifiutata (PF-33).
- Anche la mod stessa può essere bersaglio: leggere un file `allowInstall` da percorsi che il modello può scrivere vanifica la lista; metterla in `userConfig` o in impostazioni gestite.
- Windows: gestori di pacchetti come `.cmd` non sono avviabili da `$.process.run` senza shell (PF-66); questo riguarda i controlli attivi, non l'analisi del testo.

**Test.**
- Puri: redazione su blocchi annidati, tipi non testuali invariati, `installTargets` su varianti (`npm i a b@1 --save-dev`, `pnpm add -D x`); provati in `kb13-fw` (4 test).
- Kit: `$.tool.call` con `AskUserQuestion` rifiutato (nessuno può rispondere) deve negare; pacchetto in allow-list passa.
- Il matcher `{ door: 'tool-result' }` è accettato da `validate` (riga `hooks: session.append{door=tool-result}`); il kit però non solleva una riga con porta `tool-result` per un `$.session.append` (la porta è `note`): la parte reale va provata in una sessione.
- Ostili: segreto spezzato su due blocchi, `tool_result` con contenuto a lista, comando con sostituzione, nome di pacchetto con `@scope/nome`.

**Stima.** M con redazione e guardia di installazione; L con classificatore, interrogazioni di registro con cache e pannello di revisione. [dedotto]

### I-10 Harness di compatibilità e benchmark

| Voce | Valore |
|---|---|
| Complessità | M (circa 800-2.000 righe di script e di mod di sonda); MVP S (circa 200-400: script che esegue `validate --json`, `test` e `tsc` e riassume) |
| Esiste già? | Parziale: claude-skins (`docs/compat.md`, matrice superficie per sistema operativo con solo ciò che è stato eseguito, e `scripts/bench.sh` con tempi di `$.ui.mount`), devtools (`docs/API-COMPATIBILITY.md`, valutata su 2.1.294 e Windows 10), ctx-handoff (mod di sonda in `$.store`) |
| Esempio vicino | Tutti i `tests/` di `../esempi/`; [../esempi/05-noun-platform/](../esempi/05-noun-platform/) per i test di contratto |
| Confronto / pattern | File 12: 3.3, 3.6, 3.4; file 11: P14, PF-47..PF-57; file 10 (changelog e compatibilità) |

**Problema.** L'API è in accesso anticipato e cambia tra una release e l'altra (dieci release dal 2026-10-01 al 2026-10-09, otto con voci su mod: 2.1.291 e 2.1.294 non ne hanno; file 10, sezione 1). Una mod complessa ha bisogno di sapere, a ogni nuova versione, che cosa si è rotto, su quale superficie e su quale sistema operativo, e di poterlo dimostrare.

**Eventi, API e UI.** Non è tanto una mod quanto un insieme di strumenti, con una piccola mod di sonda.
- CLI: `claude plugin validate <dir> [--strict] [--json]` (righe `hooks:`, `calls:`, `gating hook with/without .catch`, `gatingHooks` nel JSON), `claude plugin test [dir]` (esce con 1 al fallimento; 5 s per test), `tsc -p` con il `tsconfig.json` generato in `.claude-plugin/types/`, `claude --debug-file <path>`.
- Sorgenti di verità per la versione: il `claude-code.d.ts` scritto dalla propria build (in una sessione che osserva la cartella della mod; dalla 2.1.295 non più in `-p`/SDK, issue #100837 e #100736, PF-53), oppure quello della skill bundled `plugin-authoring` della build. Il d.ts pubblicato nel repository di Anthropic è vecchio (2.1.277: PF-55).
- Mod di sonda: registra in `$.store` ciò che il motore fa davvero (consegne di `classic.*`, ordine dei tier, firma dei risultati), con un comando che lo scarica; è la tecnica che ctx-handoff ha usato per misurare prima di cambiare la mod vera. [osservato nel repo cablate/ctx-handoff-mod]

**Architettura proposta.**
- Script portabili (Node, senza shell specifica) che: (1) leggono la versione con `claude --version`; (2) eseguono validate, test e tsc e salvano l'esito in un file JSON; (3) rigenerano o copiano il d.ts e lo confrontano con quello della versione precedente (differenze di eventi, di metodi `$`, di campi); (4) riassumono le righe nuove di CHANGELOG che toccano le mod.
- Matrice di compatibilità in Markdown con righe "bisogno, API usata, prova nel d.ts, documentazione, esecuzione reale" e un'etichetta onesta per cella: "Verified at X", "Untested", "CI from X" (modello: `docs/compat.md` di skins e `API-COMPATIBILITY.md` di devtools).
- Ciclo sui test per superficie (`['terminal', 'desktop'] as const`) e benchmark di `$.ui.mount` per tipo di riga, con la macchina dichiarata (skins riporta mediane 0,8-4,5 ms e p95 fino a 9,7 ms per tipo di riga). [osservato nel repo hellosverre/claude-skins]
- Integrazione continua: eseguire gli script su Linux, macOS e Windows; ricordare che nessun risultato di questa KB deriva da Windows.

**Rischi.**
- Il d.ts non viene scritto in CI headless: serve una sessione interattiva o il d.ts della skill bundled (PF-53).
- La documentazione online può descrivere una versione precedente (un adottante ha trovato pagine ferme alla 2.1.290 con una build più nuova, PF-56).
- Gli stub dei documenti non passano `tsc` strict anche se i test passano (PF-52): separare `tsconfig.tests.json` come fanno gli esempi.
- I test non coprono il disegno reale né le chiamate di un subagente (PF-51).
- `claude plugin test` può passare silenziosamente se uno stub lancia (PF-47); dalla 2.1.292 fallisce quando un `expect` in un hook registrato fallisce o il motore rifiuta uno stub.
- Backslash in `modules` di `hooks/hooks.json`: `validate` passa su Linux, test e caricamento rifiutano (PF-68); su Windows le prove vere restano da fare.

**Test.** Lo strumento È il test; la sua prova è su una mod nota e su una rotta di proposito (per esempio un `$` passato a una funzione importata deve dare l'errore PF-01).

**Stima.** M: gli script sono piccoli, la matrice e la disciplina di aggiornamento sono il lavoro. [dedotto]

### I-11 Compagno di governance di `sec-default` (ammissione delle mod)

| Voce | Valore |
|---|---|
| Complessità | S/M (circa 600-1.800 righe); MVP S (circa 300-500: classificatore e rifiuto, come l'esempio) |
| Esiste già? | Parziale: modwall (660 righe più 541 di test: aggancia `plugin.register`, classifica con allow-list, può auditare, trattenere o rifiutare). L'idea di fissare l'impronta dei moduli rivisti risponde alla preoccupazione di Pluto Security sul codice scaricato e poi eseguito [terze parti] |
| Esempio vicino | [../esempi/01-policy-guard/](../esempi/01-policy-guard/) (nucleo puro, postura di fallimento), esempio di questo file (`kb13-gov`, sezione 1.5) |
| Confronto / pattern | File 12: scheda modwall e sec-default (2.1); file 08 (sicurezza e governance); file 11: P12, PF-38, PF-43, PF-44 |

**Problema.** Un'organizzazione vuole sapere che cosa fanno le mod prima che si carichino e rifiutare quelle che combinano capacità rischiose, ben oltre ciò che protegge `sec-default` (che protegge hook gestiti, system prompt, istruzioni gestite, impostazioni lette dalle mod e tool MCP gestiti; "everything else is allowed"). [doc ufficiale, pagina `admin`]

**Eventi, API e UI.**
- `plugin.register`: input `{ name, tier, root, version?, provenance, uses { events, calls, env?, state? } }`; risultato `{ allow: true }` oppure `{ refuse: reason }`. `uses` è ciò che il motore ha letto dal sorgente prima di caricarlo, le stesse liste che stampa `claude plugin validate`. Il modulo controllato viene caricato solo se la catena lo ammette. [doc ufficiale, d.ts]
- Un controllo che lancia o scade lascia caricare il modulo controllato (fail-open) a meno che il `.catch` risponda con un rifiuto (PF-43).
- API: `$.settings.read({ source: 'policy' })` per leggere la configurazione dell'organizzazione, `$.fs.read(…, { as: 'bytes' })` e un'implementazione pura di SHA-256 per l'impronta del modulo (`Uint8Array.fromBase64` compare in un esempio del d.ts) [doc ufficiale per `fs.read`; la scelta di calcolare l'impronta in JS puro è dedotta], `$.http.fetch` verso un servizio interno per riportare l'inventario (con il rischio di esfiltrazione che ne deriva), `$.ui.log`.
- Dove stare nella catena: l'organizzazione deve elencare il plugin in `prependPlugins` (impostazioni gestite) e, se imposta `prependPlugins`, anche `sec-default@builtin`, altrimenti la guardia integrata non si carica. [doc ufficiale, pagina `admin`]

**Architettura proposta.**
- Nucleo puro: `classify(uses) -> { risk, why[] }` con allow-list di capacità: `process.run | process.spawn | env.set | tool.call | mcp.call` insieme a `http.fetch` è `high`; `*` o `classic.*` è `high`; solo letture o scritture `review`; il resto `low`. Ciò che non si riconosce è `high` (lista chiusa).
- Adapter: un solo hook `plugin.register`; i built-in passano; i plugin con `provenance` approvata (`name@marketplace`, eventualmente con versione e impronta) passano; gli altri `high` sono rifiutati con un messaggio che dice a chi chiedere.
- Modalità `audit` (predefinita): non rifiuta, registra e riporta; poi `enforce`.
- Registro: inventario in `$.store` con data, versione e motivo; opzione di invio a un servizio interno.
- Esempio verificato (`kb13-gov`): adapter e classificatore.

```ts
// hooks/register.ts (kb13-gov)
export const register: Register = (on, options) => {
  on('plugin.register', async ($, e, next) => {
    if (e.tier === 'builtin' || e.provenance.endsWith('@builtin')) return next(e)
    const approved = String(options.approved).split(',').map(s => s.trim()).filter(Boolean)
    const { risk, why } = classify(e.uses)
    if (risk === 'high' && !approved.includes(e.provenance)) {
      $.ui.log(`refused ${e.provenance}: ${why.join('; ')}`, { to: 'debug' })
      return { refuse: `${e.name} was not admitted: ${why.join('; ')}. Ask the administrator to approve ${e.provenance}.` }
    }
    return next(e)
  }).catch((_$, e, next) => (next.called ? next(e) : { refuse: 'the admission check failed; ask the administrator' }))
}
```

**Rischi.**
- La scansione è sintattica: dice quali capacità una mod USA, non che cosa ne fa. `$.process.run` può lanciare qualunque cosa; la classificazione per capacità è un filtro grossolano, non un'analisi del comportamento.
- Aggirare la mod di governance: se non è nell'elenco gestito o se le mod sono spente da remoto (PF-46) o da `disableAllHooks`, non c'è. Su un computer personale `sec-default` può mancare (PF-38).
- Tier ambiguo (PF-44): la pagina web dice che `sec-default@builtin` è il primo; il d.ts elenca `prepend, user, append, builtin, core`. Provare l'ordine reale con un plugin inline nei test, come in `kb13-gov` (`tier('prepend')`).
- Falsi rifiuti bloccano il lavoro: modalità `audit` iniziale, canale per richiedere un'approvazione, messaggio con l'identificativo esatto da approvare.
- Aggiornamenti: una nuova versione di una mod approvata cambia `uses`; l'approvazione deve legarsi alla versione o all'impronta, altrimenti il caricamento di codice modificato dopo la revisione passa (la preoccupazione di Pluto sul "fetch-then-run").
- Il tuo stesso codice è esposto a `plugin.register` di altre mod di governance: l'ordine conta.

**Test.**
- Puri: tabella `uses -> risk`.
- Integrazione: un plugin inline "cattivo" con `tier('prepend')` nel plugin sotto test; asserire il messaggio di rifiuto (provato: `sneaky: refused by kb13-gov: sneaky was not admitted: runs code and reaches the network (process.run, http.fetch)...`). Il kit riporta il rifiuto come errore del caricamento del plugin inline.
- Un test dove il classificatore lancia (`.catch` deve rifiutare).

**Stima.** S per il filtro per capacità (modwall: 660 righe); M con impronte, inventario e invio. [dedotto]

### I-12 Mod con daemon sidecar

| Voce | Valore |
|---|---|
| Complessità | XL (mod da 800-1.500 righe più un daemon da 2.000-10.000 in un altro linguaggio, più installazione); MVP M (un daemon con tre rotte e avvio su richiesta) |
| Esiste già? | Sì: lcm (memoria a lungo termine, `hooks/lcm-hooks.ts` di 1.029 righe; il repository è un prodotto da 57.943 righe), cactus (mod più server Python) |
| Esempio vicino | Nessuno in `../esempi/` (pattern P6 del file 11, con funzione `callDaemon` e raffreddamento) |
| Confronto / pattern | File 12: 3.11, scheda cactus; file 11: P6, P11, PF-19, PF-66 |

**Problema.** L'ambiente di un modulo non ha Node, né SQLite, né socket, né file watcher: ogni cosa esterna passa da `$`. Per memoria vettoriale, indicizzazione, code o calcolo pesante serve un processo che faccia il lavoro e che la mod pilota via HTTP locale.

**Eventi, API e UI.**
- `session.start`: assicura che il daemon sia vivo (`$.process.run` con avvio staccato, controllo di salute, un solo nuovo tentativo su connection refused, raffreddamento tra tentativi).
- `tool.call`, `turn.complete`, `session.compact`: POST di eventi al daemon con `$.http.fetch` e una scadenza (P11: gara con scadenza); il tempo dentro `$` non conta nel budget di 10 s dell'hook, ma conta quello che l'utente aspetta.
- `session.end`: solo operazioni minime (1,5 s per tutti gli hook insieme, PF-18).
- API: `$.process.run` (30 s di default, 10 minuti al massimo; argv senza shell), `$.http.fetch` (corpo massimo 4 MiB; una richiesta lunga è limitata dall'host), `$.fs.read` per scoprire porta e token, `$.store`.
- UI: stato del daemon nella banda (vivo, avvio, fuori servizio) e comando `/daemon`.

**Architettura proposta.**
- Il daemon è un programma a sé, versionato con una rotta `/health` che restituisce `apiVersion`; la mod negozia: rotta mancante o versione vecchia vengono registrate una sola volta e la funzione degrada. [osservato nel repo lossless-claude/lcm]
- Sicurezza locale: ascolto solo su `127.0.0.1`, token di bearer generato all'avvio e scritto in un file leggibile solo dall'utente; la mod lo scopre leggendo quel file.
- Distribuzione: il codice del daemon sta nella cartella del plugin; una dipendenza Node viene installata dal motore solo se esistono `package.json` e un lockfile, con `--ignore-scripts`, 60 s di timeout e senza modo di disattivarlo [doc ufficiale, pagina `loading`]; preferire un daemon senza dipendenze o un binario.
- Scrittura: SOLO il daemon scrive nel suo archivio; la mod invia richieste. Un lettore concorrente non deve mai aprire lo stesso file di dati.
- Politica di degrado: se il daemon non risponde, la mod non blocca il turno (fail-open per le funzioni di comodo) e mostra lo stato; per funzioni di sicurezza il daemon NON è nel percorso decisionale.

**Rischi.**
- Windows: `$.process.run` non usa una shell; i `.cmd` e `.bat` non si avviano (PF-66). Avviare con `['node', 'C:/…/daemon.js']` o un eseguibile vero; avvio "staccato" e chiusura del processo alla fine della sessione sono comportamenti diversi da Linux [dedotto, non provato]. Il firewall o l'antivirus possono chiedere conferma all'apertura di una porta locale [dedotto].
- Esecuzione più rete: la combinazione `$.process.run` + `$.http.fetch` è quella che Pluto Security segnala come ad alto rischio [terze parti]; è anche ciò che un'organizzazione con I-11 rifiuterebbe. Documentare e lasciare approvare per nome.
- Il daemon sopravvive alla sessione: orfani, porte occupate, due sessioni che lo avviano insieme. Serve un blocco (file o porta) e un tempo massimo di inattività.
- Il daemon è un secondo programma da aggiornare: versioni incompatibili tra mod e daemon (negoziazione di `apiVersion`).
- Un token letto eseguendo un comando di shell (come fa lcm) è un altro punto di iniezione: leggerlo con `$.fs.read` quando possibile.
- Il kit di test non ha il daemon: serve un'API finta (`$.http.fetch` e `$.process.run` simulati).

**Test.**
- Puri: scelta del backoff e del raffreddamento, negoziazione di versione, chiave di deduplicazione.
- Con il kit: stub di `http.fetch` che restituisce `connection refused` e poi successo; `process.run` stub; verifica che dopo il fallimento la mod non riprovi più di una volta per finestra.
- Prova reale su ciascun sistema operativo di destinazione (non eseguita qui).

**Stima.** XL per l'insieme; M per la sola mod se il daemon esiste già. [dedotto]

---

### I-13 Orchestratore di prompt e contesto

| Voce | Valore |
|---|---|
| Complessità | M (circa 1.000-2.500 righe); MVP S (circa 400-700: convenzioni di progetto e una macro) |
| Esiste già? | Parziale: `agents-md` (built-in: carica `AGENTS.md` con `prompt.context`), harness-scope (attiva e disattiva per repository skill, agenti, istruzioni e tool con profili), yash-gadodia (regole di `CLAUDE.md` come guardie), human-in-the-loop (istruzioni aggiunte con `prompt.compose`/`prompt.context`) |
| Esempio vicino | [../esempi/04-prompt-orchestrator/](../esempi/04-prompt-orchestrator/) (esempio diretto: convenzioni nel system prompt con modalità `off`, `append`, `replace`, `strip`, macro `!nome`, `@file:percorso`, `#snippet`, comando `/macro`, completamento automatico) |
| Confronto / pattern | File 12: 2.1 (agents-md), scheda harness-scope; file 11: P1, P14, P15, P16, PF-28, PF-42 |

**Problema.** Le convenzioni di un progetto, i frammenti ricorrenti e i file da citare finiscono incollati a mano nei prompt o ripetuti in `CLAUDE.md`. Una mod può comporre il contesto in modo deterministico: sezioni del system prompt, blocchi di contesto della prima richiesta, espansione di macro nei prompt digitati.

**Eventi, API e UI.**
- `prompt.compose` (fatti da cui si compone il system prompt: `model`, `promptModel`, `surfaces`, `tools`, `outputStyle`, `traits`) e `prompt.section` (una sezione con nome, `{ text: string | null }`; `null` la omette): sono i punti dove aggiungere, sostituire o togliere una sezione.
- `prompt.context` (blocchi anteposti alla prima richiesta: `claudeMd`, `userEmail`, `attachedProject`, `currentDate`; il risultato è `{ blocks }`, con `instructionFiles` opzionale): scatta una volta per conversazione (PF-28).
- `prompt.submit` (riscrittura `next({ ...e, text })` o `{ drop }`), `prompt.autocomplete` (campi `text`, `cursor`, `token`, `start`; matcher `{ token: /^#/ }`; risultato: righe aggiunte sotto il typeahead), `prompt.mention` (un file nominato con `@`: `path`, `offset`, `limit` riscrivibili).
- API: `$.fs.read` (limite 4 MiB), `$.fs.stat` (con `mtimeMs` e `realPath`), `$.prompt.fill` (mette una bozza nel campo di prompt: non la esegue mai, la persona preme Invio), `$.command.register` per `/macro`, `$.settings.read`, `$.store` per statistiche d'uso.
- UI: righe di completamento, un toast che dice quali token sono stati espansi o lasciati letterali.

**Architettura proposta.**
- Nucleo puro: parser dei token (`!nome`, `#snippet`, `@file:percorso`) che ignora il testo dentro code fence e il testo escapato; espansore con profondità massima e rilevazione di cicli; `guardPath()` (P15) perché una macro non esca dal progetto; modalità e tetti in `userConfig` con minimo e massimo.
- Cache dei file per `mtimeMs` e dimensione (come `PromptOrchestratorConventionsEntry` nel contratto dell'esempio): valida finché i due valori e le impostazioni coincidono.
- Regola di stabilità della cache del prompt: ciò che entra nel system prompt deve essere identico tra un turno e l'altro, altrimenti ogni turno riscrive la cache; per contenuto che cambia, usare `prompt.context` (una volta per conversazione) o i contesti del singolo prompt (`context` di `prompt.submit`). [dedotto]
- Ripristino dopo `/clear`, `/resume`, `/branch` da `$.store` (P16): `$.state` si azzera, `session.start` non scatta di nuovo; l'esempio usa `classic.SessionStart` con `source`.

**Rischi.**
- Un `context` accanto a un drop di `prompt.submit` viene ignorato: il drop prevale (PF-42). Un prompt riscritto o scartato da `prompt.submit` doveva ancora essere salvato "as typed" nella cronologia fino alla 2.1.295 (voce di CHANGELOG): verificare il comportamento della propria build. [doc ufficiale per la voce; il resto va provato]
- Esc durante un hook di `prompt.submit` terminava sessioni headless, svuotava il prompt o lasciava passare un prompt non controllato (corretto in 2.1.296): non scrivere codice che dipenda dal vecchio comportamento. [doc ufficiale, CHANGELOG]
- Allegati: portano solo `type`, `mediaType`, `filename` (PF-41): niente espansione basata sul loro contenuto.
- Percorsi: una macro con `@file:` non deve poter leggere fuori dal progetto né un file coperto da `deny`; la mod ha i propri `$.fs` che aggirano le regole `deny` (PF-36), quindi la guardia è sua e va testata.
- Limiti di dimensione: testo troppo lungo (oltre 100.000 caratteri) viene troncato dal motore; le sezioni vanno tenute corte.
- Windows: percorsi relativi con barre in avanti, confronto dei percorsi senza distinguere maiuscole (da verificare), fine riga CRLF nei file di macro (il parser deve tollerarlo).

**Test.**
- Puri: parser su casi limite (token dentro code fence, token escapato, ciclo `!a -> !b -> !a`, profondità, file mancante); percorso fuori dal progetto.
- Con il kit: `$.prompt.submit` che attraversa l'hook e arriva a uno stub; `prompt.autocomplete` con matcher; ripristino dopo `classic.SessionStart` con `source: 'clear'`.
- Ostili: macro enorme, file in rapida modifica, link simbolico verso fuori progetto.

**Stima.** M: l'esempio dedicato è già un MVP completo; il costo di un prodotto sta nei profili per repository e nella gestione dei conflitti con altre mod che toccano le stesse sezioni. [dedotto]

### I-14 Coach di contesto e compattazione

| Voce | Valore |
|---|---|
| Complessità | L (circa 2.500-5.000 righe); MVP M (circa 800-1.500: punteggio "buon momento per compattare", checkpoint, avviso) |
| Esiste già? | Parziale: windvane (legge il riempimento del contesto con un timer, redige checkpoint e compatta ai confini di turno), cc-micro-compaction (`/compact micro` riscrive la trascrizione in locale), agent-compact-advisor (punteggio 0-100), sub-agent-compact (compattazione per subagente), ContextSaver (diagnosi degli sprechi), context-diet (riduce gli output enormi dei tool) |
| Esempio vicino | [../esempi/04-prompt-orchestrator/](../esempi/04-prompt-orchestrator/) (cache e ripristino), [../esempi/02-flightdeck/](../esempi/02-flightdeck/) (misure di contesto) |
| Confronto / pattern | File 12: schede windvane, micro-compaction, sub-agent-compact, ContextSaver, context-diet, 3.4 (ctx-handoff); file 11: P11, P13, P16, PF-18, PF-28 |

**Problema.** Il contesto si riempie, la compattazione automatica arriva quando non conviene (a metà di un compito) e ciò che viene perso non è sempre ciò che si vorrebbe. Una mod può misurare, avvisare, preparare un checkpoint e guidare o sostituire la compattazione.

**Eventi, API e UI.**
- `session.measure` (osservazione: `context { tokens?, window, percent? }`, `rateLimits`, `cost?`, `changed`): scatta quando un'unità si muove.
- `session.compact`: `trigger` è `manual | auto | plugin | precompute`; `instructions` (che cosa il riassunto deve tenere; riscrivibile), `messages` (la trascrizione che si compatta, nella forma di `$.session.messages()`, ciascuno con un `handle`; un messaggio rimandato con il suo `handle` è quello del motore, intero). Il risultato è una compattazione `{ messages, tokensBefore?, tokensAfter?, usage? }` oppure `{ skip: reason }`. Il trigger `precompute` calcola in anticipo e non installa nulla: il risultato è conservato per la compattazione successiva se la conversazione contiene ancora ciò su cui ha lavorato. [doc ufficiale, d.ts]
- `classic.PreCompact` (può bloccare; core risponde `skip` se un hook di settings blocca), `classic.PostCompact`, `classic.SessionStart` con `source: 'compact'`.
- API: `$.session.usage({ breakdown: 'summary' })` (stima locale, senza chiamate; `full` invia una richiesta di conteggio per strumento e file di memoria), `$.session.messages()` (al massimo gli ultimi 4.096), `$.model.complete` (checkpoint con modello piccolo), `$.ui.status`/`toast`, `$.store`.
- UI: banda con il punteggio e il motivo ("contesto al 78%, un compito è appena finito"), comando `/checkpoint`.

**Architettura proposta.**
- Nucleo puro: `momentScore(facts) -> 0..100` da riempimento, presenza di uno strumento in corso, distanza dall'ultimo compito concluso, tasso di crescita; `digestTool(result, limit)` (riassunto di output enormi con percorso del file completo, come context-diet); `checkpoint(messages) -> testo` (il modello solo come ultimo passo, con scadenza).
- Strategie in ordine di rischio: (1) solo avviso; (2) checkpoint su file e istruzione al modello di rileggerlo dopo la compattazione (via `prompt.context`, che scatta di nuovo dopo la compattazione); (3) riscrittura di `instructions` in `session.compact`; (4) compattazione propria che restituisce `messages` (micro-compaction): massimo controllo, massimo rischio di perdere informazione.
- Per subagente: `session.compact` ha `agentId` per la trascrizione di un subagente o di un fork; usare `$.session.messages({ agentId })`.
- Dopo ogni compattazione: ripristino da `$.store` (P16) e reiniezione del checkpoint.

**Rischi.**
- Perdita di informazione: una compattazione propria che scarta messaggi sbagliati è peggiore di quella del motore; tenere il rimando ai `handle` del motore e la possibilità di `skip`.
- Cache: dopo una compattazione la cache riparte comunque; non è un costo aggiuntivo della mod, ma cambiare istruzioni a ogni passo di una conversazione lo è (PF-58).
- Budget: un hook di `session.compact` ha 10 s di tempo proprio, ma il tempo dentro `$` non conta; la chiamata `$.model.complete` va comunque messa in gara con una scadenza (P11) per non far attendere l'utente.
- `session.end` ha 1,5 s per tutti gli hook: il checkpoint si scrive prima (a `turn.complete`), mai alla fine (PF-18).
- Il punteggio è un'euristica non tarata: misurarlo in modalità sola lettura su sessioni reali prima di fidarsene.
- `$.session.messages()` mostra al massimo gli ultimi 4.096 messaggi: una conversazione più lunga non è interamente leggibile.

**Test.**
- Puri: punteggio su serie sintetiche; `digestTool` su output di forma diversa (JSON, log, binario codificato).
- Con il kit: hook di `session.compact` con `messages` finti e `handle`; verifica che un messaggio con `handle` resti identico; ramo `skip`.
- Prova reale: una sessione lunga, confrontando compattazione del motore e propria sullo stesso punto (non eseguita qui).

**Stima.** L: windvane (circa 3,1k righe) e ctx-handoff (5,9k) sono i confronti; un MVP che avvisa e prepara un checkpoint sta in M. [dedotto]

### I-15 Casella agente-umano e hub di approvazioni

| Voce | Valore |
|---|---|
| Complessità | M (circa 1.200-2.500 righe); MVP S/M (circa 600-1.000: due tool, pannello, contatore) |
| Esiste già? | Sì: human-in-the-loop (Claude assegna compiti che solo una persona può fare; pannello "My tasks", contatore sotto il prompt, `/my-tasks`; risposta con `$.prompt.submit`), cactus (coda decisionale per persone che lavorano con più agenti, con un server Python). Presente nella directory di Anthropic secondo il catalogo scanner (campo `directory`), non verificato altrove |
| Esempio vicino | [../esempi/03-tools-agents-broker/](../esempi/03-tools-agents-broker/) (tool, conferme, politica headless), [../esempi/02-flightdeck/](../esempi/02-flightdeck/) (banda e pannello) |
| Confronto / pattern | File 12: 3.9, scheda cactus; file 11: P7, P8, P10, PF-61, PF-62 |

**Problema.** Il modello incontra richieste che solo una persona può risolvere (credenziali, decisioni, approvazioni, azioni fuori dalla macchina) e, con più agenti, le richieste si accumulano. Servono una coda persistente, una notifica e un modo sicuro per riportare la risposta nella conversazione.

**Eventi, API e UI.**
- Tool per il modello: `$.tool.register` (`assign_task`, `list_tasks`, `withdraw_task`), serviti da `tool.call` con matcher sul nome `mcp__<plugin>__<nome>`; un hook `tool.describe` con `isDeferred: false` li mette subito nell'elenco.
- Approvazioni: `tool.check` (verdetto `ask` con il motivo; per i tool che richiedono la persona, come una domanda o l'approvazione di un piano, un hook può solo stringere, la sua `allow` non salta il dialogo) e `ceiling` (il verdetto più permissivo che l'organizzazione consente a un tool collegato). [doc ufficiale, d.ts]
- Ritorno della risposta: `$.prompt.submit` (con cornice di plugin) o con `asUser: true` (letta come parole della persona), oppure `$.session.append` (riga `user` non vista come digitata, o notizia che il modello non legge).
- Notifica: `$.ui.notify(testo, { title })` (canale scelto dalla persona; risolve `{ isSent: true, channel }` oppure `{ isSent: false, reason }` con `disabled`, `no-channel`, `no-surface`, `refused`) e `$.ui.toast`.
- Altre sessioni: `$.session.send` (consegna a un'altra sessione) e `session.receive` (testo e `event` con `untrustedKeys`); i record dei pari di usage-guard mostrano come condividere stato tra sessioni.
- API: `$.store` (la coda sopravvive alla sessione), `$.clock.after/every` (scadenze), `$.ui.open` (pannello), `$.ui.status`.
- UI: contatore nella banda, pannello con elenco, dettaglio e pulsanti Fatto/Rifiuta; hotkey con lettere, non con cifre (PF-61).

**Architettura proposta.**
- Nucleo puro: macchina a stati del compito (`open -> answered | withdrawn | expired`), priorità, scadenze, deduplicazione, riduzione del testo prima di mostrarlo.
- Tre canali di ritorno, scelti per rischio: (1) la persona incolla la risposta nel prompt (nessun rischio); (2) la mod usa `$.prompt.fill` per proporre il testo e la persona preme Invio; (3) invio automatico con cornice. `asUser: true` solo per testo scritto dalla persona nel pannello.
- Politica headless (P10): senza interfaccia (`claude -p`) i tool restituiscono un errore chiaro invece di accumulare compiti che nessuno vedrà; per le approvazioni, negare.
- Persistenza con `$.store` e schema versionato (P13); scadenze dimenticabili (PF-62: un avviso nascosto per sempre da un solo rifiuto).
- Integrazione: I-04 (escalation dei supervisori), I-01 (verdetti `ask` che finiscono nella casella invece di un dialogo che blocca), I-07 (richiesta di livello superiore).

**Rischi.**
- Impersonificazione: `asUser: true` rende il testo indistinguibile da parole digitate; se la risposta contiene testo di un file o di un'altra sessione, un'istruzione ostile arriva con l'autorità della persona. Usarlo solo per ciò che la persona ha scritto nel pannello.
- Contenuti non fidati nei compiti: il modello può inserire testo ingannevole nel compito mostrato alla persona (un finto avviso di sicurezza). Mostrare chi lo ha creato, nessuna formattazione che imiti elementi dell'interfaccia, troncare.
- Le notifiche dipendono dalla superficie: `no-surface` in `-p`, SDK e desktop; il desktop non disegna con alcune mod, VS Code e mobile non hanno superficie di disegno (issue #99401, #100418). [terze parti, nota 05]
- Più sessioni contemporanee scrivono lo stesso `$.store`: i read-modify-write non sono atomici (PF-26): serializzare con una coda o assegnare un file per sessione.
- Il dialogo `$.ui.ask` è una chiamata di strumento `AskUserQuestion`: un hook gating che rifiuta tutte le chiamate può rifiutare anche la domanda (re-entry, P12).
- Windows: notifiche native e focus della finestra non provati.

**Test.**
- Puri: macchina a stati, scadenza, deduplicazione.
- Con il kit: `$.tool.call` dei tre tool; `$.ui.mount` del pannello e `press` del pulsante (per chiave, con `await` su `ui.find`, PF-49); `ui.notify` con stub che risolve `{ isSent: false, reason: 'no-surface' }`.
- Ostili: compito con 1 MB di testo, 1.000 compiti, risposta con sequenze che imitano un prompt di sistema, due sessioni che rispondono insieme.

**Stima.** M: human-in-the-loop (1.509 righe, 812 di test) è il confronto diretto; con notifiche, scadenze e integrazione con supervisori e policy sale a L. [dedotto]

### I-16 Skin di trascrizione e viste per riga

| Voce | Valore |
|---|---|
| Complessità | L (circa 3.000-8.000 righe, dipende dai motori di resa); MVP S (circa 400-800: una riga di strumento ridisegnata, con ripiego) |
| Esiste già? | Sì: claude-skins (Markdown, tabelle, matematica, Mermaid, diff con 13 registrazioni `ui.render`, 16.344 righe e 3.193 di test), terminal-browser (browser vero in un pannello), `diff` (built-in), code-modernization (mappa a tessere, mazzo di revisione) |
| Esempio vicino | [../esempi/02-flightdeck/](../esempi/02-flightdeck/) (viste pure `views/*.ts(x)` che restituiscono righe e pulsanti; banda e pannello; ripiego tra superfici) |
| Confronto / pattern | File 12: 3.6, 3.1, scheda terminal-browser; file 11: P8, P9, PF-21, PF-60, PF-64; file 05 (UI e rendering) |

**Problema.** Righe di strumenti, risposte e output di comandi sono disegnate in un modo solo. Una mod può ridisegnarle (tabelle, diff, Mermaid, riepiloghi) per ciascuna superficie, senza cambiare ciò che il modello legge.

**Eventi, API e UI.**
- `ui.render` con matcher sul componente: `ToolUse`, `UserMessage` (distinguere con `e.props.origin.kind`, per esempio `task-notification`), `CommandOutput` (`{ component: 'CommandOutput', props: { command: 'mine' } }`), `Pane`, `AbovePrompt`, `PromptHint`. Si risponde con un albero, con `next({ ...e, props })` per cambiare ciò che il motore disegna, o con `next(e)` per lasciare stare. Un testo riscritto cambia la riga e basta, non ciò che il modello ha letto. [doc ufficiale, skill bundled]
- `e.surface` (`terminal | desktop | mobile | vscode`), `e.viewport { columns, rows, isFullscreen }`, `e.props.onScreen` per i messaggi della trascrizione, `e.requestId`.
- Elementi: la tabella restituita da `$.ui.resolve(e)` cambia con la superficie (mobile senza `Input`, `Select`, `Client`; vscode senza `Client`; il terminale senza `Svg` ma solo lui con `Raster` e `Image`). Una griglia di celle colorate è UN `Raster`; `$.ui.blit` lo ridisegna senza passare dal render. [doc ufficiale]
- Test: `$.ui.mount({ plugin, surface, component, props })` con un ciclo sulle superfici, `press`, `input`, `find` (asincrono).

**Architettura proposta.**
- Viste pure: funzioni da `props` e `viewport` a un albero di dati (righe e pulsanti semplici), una per componente; il registro dei motori di resa per superficie decide cosa usare (P9); un `safely()` attorno a ogni `ui.render` (P8) che restituisce `next(e)` se la vista lancia.
- Una riga compatta della mod restituisce `next(e)` quando `e.props.isExpanded` (ctrl+o), così la riga piena resta visibile.
- Regola di costo: nessuna I/O nel render; tutto ciò che serve viene preparato prima (in `$.state`) e il render legge. Il lettore iscritto si ridisegna da solo a ogni `$.state.set`, senza `$.ui.invalidate`.
- Benchmark e tetti: misurare `$.ui.mount` per tipo di riga con una macchina dichiarata (skins: mediana 0,8-4,5 ms, p95 fino a 9,7 ms); il ridisegno è limitato a 10/s (30/s se visibile).
- Compatibilità: matrice per superficie e per sistema operativo con solo ciò che è stato eseguito (come `docs/compat.md`).

**Rischi.**
- Un albero che non passa la validazione (elemento mancante nella superficie, proprietà non accettata, figlio dove non va) non viene disegnato: il motore disegna il proprio e scrive nel log di debug `ui.render (<Component>): a hook returned a tree that does not validate`. Un albero che lancia mentre il terminale lo disegna costa solo quel sito (il motore disegna il proprio). Un `Client` che fallisce fallisce da solo e solleva `ui.fault` (2.1.289). [doc ufficiale]
- Un `Button` con figli diversi da stringhe o `Text` viene rifiutato; senza `key` o `label` l'indirizzo non è stabile (PF-64).
- Ridisegno frenetico: un albero la cui altezza cambia a ogni disegno si ridisegna senza fine (PF-21); `$.state.set` durante il render è vietato (PF-25).
- Differenze di superficie: VS Code e mobile prendono lo stesso ramo del desktop (`Svg`) secondo skins, mobile non ha `Input`; il pannello di impostazioni può non aprirsi (da `docs/compat.md`). VS Code non disegna nulla (issue #99401, aperta); le sessioni WSL del desktop non caricano plugin (PF-69).
- Testo: un albero disegna i primi 100.000 caratteri dei suoi testi in totale (la web dice 10.000 per `Code` e `Markdown`: vince la build, dove 10.000 vale solo per nomi, chiavi e id), `Svg` fino a 131.072, `Raster` fino a 512x256 (solo terminale), `Image` fino a 2 MiB (solo terminale). [doc ufficiale, nota 05]
- Una skin che tocca molti siti pesa sul worker condiviso: un'iscrizione larga come 13 registrazioni di skins richiede il benchmark.
- Hotkey con cifre scatenano azioni involontarie (PF-61).

**Test.**
- `$.ui.mount` per `['terminal', 'desktop'] as const` con lo stesso corpo di test; `find`, `press`, `input` per chiave; casi con `props` vuoti, testi enormi, caratteri larghi e non latini (testi lunghi multi-linea non latini causavano blocchi, corretto in 2.1.290).
- Ostili: albero non valido (deve ricadere sul disegno del motore), vista che lancia, viewport stretto (la soglia di 144 colonne vale per un pannello aperto senza richiesta, 110 dopo la prima apertura manuale).
- Il disegno reale non è coperto dal kit: "The kit exercises the plugin's hooks and the description they return under each surface's rules, not any surface's paint". [doc ufficiale, skill bundled]

**Stima.** L con più motori di resa (skins: 16.344 righe); S per una singola riga ridisegnata con ripiego. [dedotto]

---

## 4. Combinare le idee: dipendenze, ordine di costruzione, un plugin o più plugin

### 4.1 Dipendenze logiche

Una freccia "A -> B" significa che A trae vantaggio da B già disponibile; non è obbligatoria.

| Idea | Beneficia di | Motivo |
|---|---|---|
| I-01 policy | I-03 (registratore), I-15 (casella per i verdetti `ask`), I-11 (ammissione), I-08 (noun `$.policy` per le altre mod) | Spiegabilità, dialoghi che non bloccano, difesa in profondità |
| I-02 definition of done | I-03 (prove registrate), I-01 (il gate non va aggirato) | Le prove di verifica sono eventi già registrati |
| I-04 supervisore | I-05 (budget), I-15 (escalation), I-03 (cronologia), I-01 (rifiuti) | Il gate di spawn senza budget non regge |
| I-05 costo | I-03 (storia dei `usage`), I-14 (compattazione) | Previsioni sui dati storici |
| I-06 memoria | I-09 (redazione prima di scrivere), I-12 (archivio grande) | Evitare segreti e limiti di 4 MiB |
| I-07 broker | I-01 (verdetti sulle azioni del broker), I-15 (richiesta di livello superiore) | Governo del confused deputy |
| I-09 firewall | I-01 (analisi della shell condivisa), I-08 (noun `$.policy`) | Evitare di duplicare il parser |
| I-10 harness | tutte | Rileva rotture a ogni versione |
| I-11 governance | I-01 | Policy tiene fuori le mod, la governance tiene fuori le mod rischiose |
| I-13 orchestratore | I-06 (iniezione), I-14 | Stessi punti di iniezione: coordinare per evitare duplicati |

### 4.2 Ordine di costruzione consigliato per una mod molto complessa

1. Contratto di stato (`types/index.d.ts`), nucleo puro e adapter minimale, in modalità `observe` (P1; file 11 sezione 5).
2. Registratore (I-03, anche solo l'anello): senza misure non si sa che cosa succede.
3. Una funzione di enforcement alla volta, ciascuna con modalità `audit` -> `enforce` (I-01, poi I-02 o I-09).
4. Capacità per il modello (I-07), solo dopo che esiste un modo per vedere e limitare ciò che il modello fa.
5. Supervisione multi-agente (I-04) e governo del costo (I-05) quando il registratore ha dati.
6. Piattaforma (I-08) solo quando un secondo plugin ha davvero bisogno della stessa capacità.
7. Harness di compatibilità (I-10) dal primo giorno in versione minima (validate, test, tsc), poi si arricchisce.

### 4.3 Un plugin o più plugin

| Criterio | Un solo plugin con facciata (P3) | Più plugin con noun (I-08) |
|---|---|---|
| Stato | Un solo contratto `PluginState`, aggiornamenti atomici con `update()` | Ogni plugin possiede il proprio stato; gli altri lo leggono con `$.state.get({ plugin, key })`; solo il proprietario scrive, un altro plugin può cambiarlo agganciando `state.set` |
| Validatore | Tutto il codice che tocca `$` in un solo file: adapter grande (devtools 1.165 righe, ctx-handoff 1.430) | Un adapter per plugin: più piccoli |
| Installazione e configurazione | Un'installazione, un `userConfig` | Più installazioni e dipendenze con errori da gestire |
| Adozione in organizzazione | Tutto o niente | Adozione parziale, versionamento indipendente |
| Dominio dei guasti | Un solo worker condiviso: tre crash non attribuibili scaricano TUTTE le mod non built-in comunque (PF-17) | Come a sinistra, più il rischio di ordine di caricamento (PF-44) |
| Ammissione (I-11) | Una sola riga di `uses` da giudicare, grande | Capacità divise: più facile da rivedere |

Regola pratica [dedotto]: iniziare con un plugin e una facciata a passi; separare in più plugin solo quando una parte ha un ciclo di vita, un autore o una politica di ammissione diversi.

---

## 5. Come scegliere e come partire

### 5.1 Sette domande prima di scegliere

1. Il meccanismo più semplice (sezione 1.4) basta? Se sì, non scrivere una mod.
2. Il comportamento deve valere anche dove le mod non disegnano o non girano (VS Code, `-p`, SDK, cloud, WSL del desktop)? Gli hook girano su quasi tutte le superfici, il disegno no; in WSL del desktop non ci sono plugin. [doc ufficiale]
3. La funzione IMPONE qualcosa? Allora serve un `.catch` fail-closed e una prova che regga hook rotti (regole d'oro 2 e 3, P12, P14).
4. Quali dati escono dalla macchina? `$.http.fetch`, `$.process.run`, `$.model.*` sono canali: documentarli (file 08).
5. Che cosa deve sopravvivere a `/clear`, `/resume`, `/branch` e al riavvio? Decide `$.state` contro `$.store` (P16).
6. Chi deve poter spegnere la funzione? Un utente, l'organizzazione, nessuno (`sec-default` non si spegne dall'utente).
7. Come si prova che funziona? Se la risposta è "provando a mano", ridisegnare l'idea attorno a un nucleo puro testabile.

### 5.2 Scheletro di avvio comune a tutte le idee

1. Cartella del plugin con `.claude-plugin/plugin.json` (con `types` e `userConfig` con minimo e massimo), `hooks/hooks.json` = `{"description": "...", "modules": ["./register.ts"]}` (un solo percorso, barre in avanti, nessun BOM).
2. `types/index.d.ts` autonomo con `PluginState`; `hooks/core/` per il nucleo puro; `hooks/register.ts` come unico file con `$`.
3. `tsconfig.json` che estende `.claude-plugin/types/tsconfig.json` e `tsconfig.tests.json` per i test (PF-52).
4. Comando di verifica in tre passi: `claude plugin validate . --strict --json`, `tsc -p .`, `claude plugin test .`.
5. Sviluppo con `claude --plugin-dir <cartella>` (ricarica a caldo; sulla copia installata le modifiche non hanno effetto, PF-12).
6. README con la riga di installazione `/plugin install <mod> --marketplace <owner>/<repo>`, la lista delle capacità usate e la postura di fallimento di ogni hook gating.
7. Checklist del file 11 (sezioni 5 e 6) prima di scrivere e prima di rilasciare.

---

## 6. Lacune e punti da verificare

- Le idee sono mie sintesi: nessuna è stata realizzata per intero. Solo i frammenti mostrati sono stati validati e testati (sezione 1.5) e solo con gli stub del kit; il comportamento in una sessione interattiva (per esempio il turno che segue `$.prompt.submit` di I-02, il disegno di pannelli, la risposta reale di `$.ui.ask`) non è stato eseguito.
- Nulla è stato eseguito su Windows. Le note sulle barre in avanti, `.cmd`, percorsi, worktree, notifiche e firewall sono dedotte da PF-66, PF-67, PF-68 o da ragionamento.
- Le stime di complessità sono righe attese per confronto con repository misurati dal 2026-10-10 (mio conteggio, approssimato): non sono giorni di lavoro e non sono garantite. Le cifre della nota EN differiscono in alcuni casi per le cartelle escluse (file 12, sezione 1.2).
- Gli esempi in `../esempi/` sono stati scritti da altri agenti in parallelo. Durante la stesura ho letto contratti `types/index.d.ts` e `plugin.json`; al controllo finale del 2026-10-10 (elenco dei file e ricerca testuale nei sorgenti) le cartelle 01-04 e 05 (`vault-provider`, `vault-consumer`) contenevano adapter, nuclei puri e test, mentre [../esempi/base/](../esempi/base/) era ancora vuota (a controllo successivo contiene `00-scheletro-minimo`, `turn-band`, `notes`, `tool-count` e `pulse`). Le corrispondenze idea-esempio di questo file riflettono ciò che ho letto; ricontrollare i file prima di citare un dettaglio.
- Non so se `$.prompt.submit` chiamato dentro `turn.complete` avvia davvero il turno successivo senza interferire con gli hook ancora in corso della fine turno. La documentazione dice che parte "once the session is idle"; il frammento di I-02 lo lancia senza `await` per questa ragione. Provare in sessione.
- `res.isError` come indicatore di fallimento di un comando `Bash` con codice di uscita diverso da zero non è stato verificato; il d.ts dice che `isError` è impostato dal motore quando lo strumento ha riportato un errore. Per i test di I-02 usare un artefatto scritto da uno script oppure verificare con una sessione reale.
- Non ho verificato l'intera lista dei siti di `ui.render` oltre a quelli citati in `reference.md` e nelle note (file 05 della KB è la fonte per i siti).
- `plugin.register` e l'ordine dei tier (PF-44) restano da provare con `sec-default` presente: sul mio computer non c'erano impostazioni gestite.
- I rischi di sicurezza di alcune idee (I-09, I-11, I-12) dipendono dal modello di minaccia dell'organizzazione; la KB di sicurezza (file 08) è la sede per approfondire. Le affermazioni di Pluto Security sono [terze parti] e non sono state riprodotte sulla 2.1.296.
- Alcune idee dipendono da fix recenti o issue aperte (#100869 per `classic.*`, #100575 per `$.tool.call` in auto mode, #99401 per VS Code, #100699 per la cache dei fork): ricontrollare lo stato prima di basarsi su di esse.

## 7. Riferimenti incrociati

- Panoramica e architettura: [01_panoramica_architettura.md](01_panoramica_architettura.md)
- Struttura del plugin, manifest, `userConfig`: [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md)
- Eventi e catena middleware (vocabolari di rifiuto, matcher, ordine): [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md)
- API `$` e namespace (firme e limiti di `$.model`, `$.agent`, `$.session`, `$.tool`, `$.process`, `$.http`): [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md)
- UI e rendering (siti, elementi per superficie, limiti): [05_ui_rendering.md](05_ui_rendering.md)
- Stato, store e contratti dei noun: [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md)
- Test, validazione, debug: [07_test_validazione_debug.md](07_test_validazione_debug.md)
- Sicurezza e governance (modello di minaccia, `sec-default`, controlli di organizzazione): [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md)
- Packaging, distribuzione e Windows: [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)
- Changelog e compatibilità: [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md)
- Pattern P1-P16 e pitfall PF-01...PF-70: [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md)
- Repository e mod di riferimento, catalogo scanner, licenze: [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md)
- Fonti e bibliografia: [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md)
- Esempi eseguibili: [01-policy-guard](../esempi/01-policy-guard/), [02-flightdeck](../esempi/02-flightdeck/), [03-tools-agents-broker](../esempi/03-tools-agents-broker/), [04-prompt-orchestrator](../esempi/04-prompt-orchestrator/), [05-noun-platform](../esempi/05-noun-platform/) (con `vault-provider/` e `vault-consumer/`), [base](../esempi/base/)
