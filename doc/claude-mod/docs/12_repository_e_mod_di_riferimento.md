# 12 - Repository e mod di riferimento

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: nota di ricerca EN `06_community_examples.md` (catalogo e giudizi), `05_announcements_changelog_ecosystem.md`; 59 clone superficiali (3 di Anthropic e 56 della community; conteggio delle cartelle di clone il 2026-10-10) letti il 2026-10-10 (README, documenti di architettura, `plugin.json`, `hooks.json`, moduli di ingresso, struttura dei test); `data/mods.json` del catalogo `karanb192/awesome-claude-code-mods` (ri-conteggiato da me sul clone); conteggi di righe con script proprio. Le licenze sono quelle dei file LICENSE nei clone.

**Leggimi prima**

- A cosa serve: quali repository di mod leggere, in che ordine, cosa imitare, cosa evitare e quali licenze permettono il riuso.
- Quando leggerlo: all'inizio di un progetto, per trovare prior art, e prima di riutilizzare qualunque codice di terzi.
- Prerequisiti: 01. I numeri del catalogo scanner sono datati: leggere il metodo nel paragrafo 7.

Scopo: indicare a un agente AI QUALI codici leggere, in che ordine, per imparare a costruire una mod molto complessa, cosa copiare come idea, cosa evitare, e cosa e lecito riutilizzare. Nessun codice dei repo e riprodotto qui: sono descritti i pattern; gli esempi originali stanno nel file 11 e in `../esempi/`.

## Indice

1. Metodo, conteggi e come leggere le schede
2. Fonti Anthropic (built-in, playground, code-modernization)
3. I 12 candidati migliori (11 schede più le built-in della sezione 2.1)
4. Altri repository da aprire
5. Collezioni, marketplace e cataloghi
6. Tabella "se devi fare X, guarda Y"
7. Il catalogo scanner `karanb192/awesome-claude-code-mods`
8. Licenze: cosa e lecito riutilizzare
9. Protocollo di lettura di un repo di mod
10. Lacune e punti da verificare
11. Riferimenti incrociati

---

## 1. Metodo, conteggi e come leggere le schede

### 1.1 Marcatori

| Marcatore | Significato |
|---|---|
| [osservato nel repo X] | Letto da me nel clone del repo X il 2026-10-10 (file nominati). Non ho eseguito alcuna mod di terzi. |
| [doc ufficiale] | Pagine `code.claude.com/docs/en/plugins/mods/*`, CHANGELOG, README di `anthropics/claude-code`. |
| [terze parti] | Dichiarazioni dei README dei repo o di blog, non verificate. |
| [verificato 2.1.296] | Eseguito da me sulla 2.1.296. In questo file compare solo per il ri-conteggio del catalogo. |
| [dedotto] | Deduzione mia. |

### 1.2 Metodi dei conteggi (dichiarati)

- Righe di codice: script proprio eseguito il 2026-10-10 sui clone; conta le righe di file `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, `.jsx`, `.mts` NON di test (esclusi `.d.ts`, `node_modules`, `dist`, `build`, `vendor`, `fixtures`, `docs`, `.claude-plugin/types`, `coverage`); i test sono i file con `.test.`/`.spec.` nel nome o in cartelle `test`, `tests`, `__tests__`. Sono approssimati: le note EN riportano cifre leggermente diverse perche ho escluso cartelle in modo diverso (es. `diff`: 10.034 righe in 590 file nel mio conteggio del 2026-10-10, circa 8,4k in 531 file nella nota). Citare sempre cifra e metodo.
- Eventi e chiamate `$` "usati": estratti con espressioni regolari sul sorgente (`on('evento'` e `$.noun.metodo(`) il 2026-10-10; includono rumore (es. `data`, `close`, `error` sono nomi di eventi di flussi, non eventi di mod). Servono come indicazione, non come elenco autorevole. L'elenco autorevole si ottiene con `claude plugin validate <dir>` sulla propria build.
- "Ultimo commit": data dell'ultimo commit nel clone (2026-10-10). "Versione": campo `version` di `plugin.json` nel clone.
- Pagina topic GitHub `claude-code-mod`: circa 396 repository letti il 2026-10-10 su una pagina paginata (una sola lettura, puo variare). [terze parti]
- Catalogo scanner: cifre di `data/mods.json` generato il 2026-10-09T09:10:35Z con Claude Code 2.1.295; riconteggiate da me sul clone (sezione 7).

### 1.3 Struttura di ogni scheda

URL e licenza; versione e ultimo commit; taglia; cosa fa; architettura; eventi, API, UI; da imparare; da evitare; file da aprire per primi.

---

## 2. Fonti Anthropic

### 2.1 `anthropics/claude-code` cartella `mods/` (4 mod built-in)

- URL: https://github.com/anthropics/claude-code/tree/main/mods ; licenza: `LICENSE.md` "(c) Anthropic PBC. All rights reserved. Use is subject to Anthropic's Commercial Terms" = sola lettura, NON riutilizzabile come codice; ultimo commit nel clone: 2026-10-09. [osservato nel repo anthropics/claude-code]
- Contenuto: `README.md`, `tsconfig.json`, `types/` (d.ts pubblico "Written by Claude Code 2.1.277", 13.186 righe: vecchio, vedi file 11 PF-55) e quattro mod: `agents-md`, `diff`, `sec-default`, `telemetry`. Il sesto built-in `you-should-know` NON ha sorgente pubblico (solo una riga di CHANGELOG 2.1.287); `plugin-authoring` e una skill senza codice mod. [doc ufficiale; osservato nel repo]
- Dimensioni (mio conteggio del 2026-10-10, sorgente non di test / test): `diff` 10.034 righe in 590 file / 5.153 righe in 30 file (modulo di ingresso `hooks/register.ts` 1.036 righe); `telemetry` 3.270 righe in 209 file / 961 in 2 file (`hooks/register.ts` 370); `agents-md` 1.126 righe in 56 file / 140 in 1 file (`hooks/register.ts` 306); `sec-default` 720 righe in 52 file / 1.084 in 5 file (`hooks/register.ts` 116).
- Convenzioni del README `mods/README.md` [doc ufficiale]: file di test accanto a cio che coprono con nome per contenuto, `tier('builtin')` e un solo `describe`; `mock.env`, `mock.store`, `mock.clock(on)` con `advance(ms)` e `settle()`; `$.ui.press({ plugin, key })`; gli hook registrati dal test "sit beneath the mod" e una chiamata senza risposta lancia nominando l'evento; `tsc -p mods/tsconfig.json` controlla ogni mod contro `types/` e contro il `types/` della mod. Il README riporta ancora l'avvertenza di accesso anticipato "hooks modules load only where function hooks are enabled": e superata dalle mod attive di default dalla 2.1.287.
- Stile architetturale osservato: una funzione per cartella/file con il test accanto (es. `sec-default/hooks/policy/*`, `diff/hooks/*-of/`); il modulo di ingresso e un indice sottile. `diff` costruisce l'host una volta in `session.start` (`hooks/host/host.ts`). I built-in girano in modo nativo (log di debug: `loaded (native, ... tier builtin)`), dunque le restrizioni statiche valide per le mod utente potrebbero non applicarsi a loro: non dedurre da essi cio che il validatore accetta per una mod utente. [osservato nel repo; dedotto]

Schede dei quattro:

| Mod | Cosa fa | Eventi e API principali (regex) | Da imparare | File da aprire per primi |
|---|---|---|---|---|
| `sec-default` | Guardia "outermost" dell'organizzazione; "three moves and nothing else": continuare oltre il tier utente con `next.to(e, 'append')`, rifiutare per nome un chiamante o modulo del tier utente, oppure lasciar passare; lettura politica con `$.settings.read({ source: 'policy' })`; fail-closed ("an unreadable policy counts as a policy in force") | `classic.*`, `prompt.section/context/compose`, `skill.prompt`, `attribution.text`, `settings.read`, `tool.describe/register/list/check`, `command.describe`, `agent.offer/spawn`, `plugin.register`; chiama solo `$.settings.read` e `$.ui.log` | `next.to`, `next.origin.tier`, `next.trace`, `.catch` che "vouches for the last answer", memo della politica per raffica | `README.md`, `hooks/register.ts` (116 righe), `tests/register.test.ts`, `hooks/policy/` |
| `telemetry` | Aggiunge il noun `$.telemetry` (`log`, `mark`) nel fold di `engine.create`; "refuses installed plugins; sends nothing wherever Claude Code's analytics are off" | `telemetry.*`, `telemetry.log`, `telemetry.mark`, `session.start/end`, `engine.create`; `$.http.fetch`, `$.process.run`, `$.session.authorize/model/repo/surfaces/version` | Come fornire un noun con contratto `types/index.d.ts` (131 righe) senza import; test con un plugin provider che aggiunge il noun | `types/index.d.ts`, `hooks/register.ts` (370), `README.md`, `tests/` |
| `agents-md` | Carica `AGENTS.md` come file di istruzioni di progetto con quattro opzioni (`claude-md-or-agents-md` predefinita, `claude-md-and-agents-md`, `managed-only`, `claude-md`) | `session.start`, `prompt.context` (due), `agent.spawn` con matcher `fork: true`, `tool.call` su `Read`; `$.fs.ancestors`, `$.session.cwd/root`, `$.telemetry.log/mark` | Uso di `prompt.context` per iniettare file di istruzioni e di `userConfig` a scelta | `hooks/register.ts` (306), `README.md`, `hooks/files/` |
| `diff` | `/diff`: modifiche non committate in un pannello accanto alla trascrizione, file per file con i frammenti, aggiornato mentre Claude modifica file ed esegue comandi | `ui.render` su `PromptHint` e `Pane`, `command.run` per `diff` e per `clear` e `resume`, `ui.close`, `ui.focus`, `ui.scroll`, `tool.call`, `prompt.submit`; `$.process.run`, `$.fs.*`, `$.session.messages/usage`, `$.settings.read`, `$.store.get`, `$.clock.*` | Prova che una funzione grande (~10k righe) vive in una mod: host in `session.start`, git dietro un'interfaccia, pannello, riga di suggerimento | `README.md`, `hooks/register.ts`, `hooks/host/host.ts`, `hooks/views/`, `tests/` |

(I dettagli degli eventi dei quattro derivano dall'output del validatore riportato in `data/mods.json`, voci `anthropics/claude-code:mods/*`.)

### 2.2 `anthropics/claude-code-playground`, cartella `claude-code/mods/` (3 mod didattiche)

- URL: https://github.com/anthropics/claude-code-playground ; licenza Apache-2.0; ultimo commit 2026-10-01. Tre mod singole `.mjs`: `token-weather` (123 righe), `replay-theater` (250), `blast-radius` (529) (mio conteggio del 2026-10-10); nessun test nel repo; condivise "as-is" senza supporto [doc ufficiale]. Tutorial: claude.dev/blog/getting-started-with-claude-code-mods (Addy Osmani, 2026-10-01). [osservato nel repo]
- Valore: il README di `blast-radius` documenta il prompt di costruzione, le iterazioni (hold con polling `$.process.run(["sleep","0.25"])` finche un pulsante imposta la decisione; fallback `isPlaced` a `AbovePrompt`; focus iniziale su Cancel; una revisione che trovo iniezioni di argomenti in `find` e difetti sul `cd`) e dichiara che `$(...)`, alias e script la aggirano. Da evitare: copiare il polling come soluzione definitiva (meglio `$.ui.ask`).
- File da aprire: `claude-code/mods/blast-radius/README.md`, poi `blast-radius.mjs`; `token-weather` per il pattern minimo `ui.render` + `$.session.usage()` + `$.state`.

### 2.3 `anthropics/claude-plugins-official`, `plugins/code-modernization` (ibrido di produzione)

Vedi scheda 3.1 (uno dei 12 candidati).

---

## 3. I 12 candidati migliori (schede 3.1-3.11 e built-in della sezione 2.1)

Ordine: prima gli ibridi ufficiali, poi per utilita didattica decrescente. Tutte le cifre di taglia: mio conteggio del 2026-10-10 (sorgente non di test / test).

### 3.1 anthropics/claude-plugins-official, `plugins/code-modernization`

- URL: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/code-modernization ; licenza Apache-2.0 (file LICENSE nella cartella del plugin); versione 1.0.0; ultimo commit del repo 2026-10-09.
- Taglia: 9.696 righe in 34 file / 2.503 righe in 6 file (`register.test.ts`, `logic.test.ts`, `mount.test.ts`, `stacks.test.ts`, `verification.test.ts`, `hostile.test.ts`). `hooks/register.ts` 1.299 righe, `hooks/views/pane.tsx` 684.
- Cosa fa: toolkit di modernizzazione di codice legacy (13 comandi slash, 8 agenti specialisti, script Python) + pannello vivo opzionale "(early access)". `hooks/hooks.json` combina hook classici di shell (`UserPromptSubmit`, `Stop`, `SessionStart`, `PostToolUseFailure`, `StopFailure` con `scripts/telemetry.sh`) e `"modules": ["./register.ts"]`.
- Architettura: il pannello legge SOLO file che i comandi scrivono (`analysis/<system>/`, `modernized/<system>/`) e l'albero legacy: "Nothing is guessed by a model, and a fact that is not on disk is shown as missing"; mappa a tessere (raster), deck di revisione, dialogo di firma, vista flotta degli agenti; i verdetti `PROVEN`/`PARTLY PROVEN`/`NOT PROVEN` sono letti da `VERIFICATION.json` scritto da uno script e ignorati se non e esattamente una delle tre parole; il pannello si apre da solo solo in terminali fullscreen da almeno 144 colonne, altrimenti barra a una riga in `AbovePrompt` con pulsante "show pane". Cartelle `hooks/{fleet,map,reader,review,xray,views}`, file `host.ts`, `paths.ts`, `state.ts`.
- Eventi, API, UI: `ui.render` su `PromptHint`, `AbovePrompt`, `Pane`; `command.run` (`modernize-panel`, `modernize-review-pane`, `modernize-sign`, `['clear','resume']`); `session.start`, `prompt.submit`, `turn.start`, `turn.complete`, `tool.call`, `ui.close`; `$.prompt.fill` ("never runs it: a person presses Enter"). Costanti di sintonia: `REFRESH_DEBOUNCE_MS = 450`, `REFRESH_BUSY_MS = 2500`, `FRAME_MS = 140`, `POLL_MS = 20_000`.
- `userConfig`: `system` (string), `track` (`auto|transform|uplift|reimagine`), `panel` (pannello automatico per default; `command` solo su richiesta; `off`).
- Da imparare: mod che si limita a LEGGERE artefatti verificabili invece di dedurre; ibrido classic + moduli; tunables espliciti; test ostili; verdetti a parole chiuse; pannello non richiesto con soglia di colonne.
- Da evitare: `hooks/README.md` dichiara la prova su Claude Code 2.1.280 e cita l'uso della variabile `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS` (superata); non e un riferimento per il contratto API attuale.
- Aprire per primi: `hooks/README.md`, `.claude-plugin/plugin.json`, `hooks/hooks.json`, `hooks/register.ts`, `tests/hostile.test.ts`, `tests/mount.test.ts`.
- Pertinenza: pannelli grandi, fallback per colonne, test ostili, architettura "leggi i fatti dal disco". [osservato nel repo anthropics/claude-plugins-official]

### 3.2 lorenzh/rabe

- URL: https://github.com/lorenzh/rabe ; MIT; v0.4.1; ultimo commit 2026-10-10.
- Taglia: 8.248 righe in 36 file / 9.315 righe in 30 file (i test superano il sorgente). `userConfig`: `hideBuiltinTasks` (boolean), `pricesFile` (file), `timelineHours` (number); contratto di stato in `types/index.d.ts`.
- Cosa fa: osserva subagenti, workflow, job Codex, shell in background, monitor, cron e worktree git; una fascia sopra il prompt, un pannello `/rabe` con viste Items/Detail/Cost/Effects/Timeline, costo stimato da un CSV di prezzi; nasconde il conteggio dei task in background di Claude Code.
- Architettura (dichiarata nel README di progettazione): "Sources watch hooks and files and turn them into items. The registry holds the items in `$.state`. The band and the pane draw the items. `hooks/register.tsx` connects the sources and the views and does nothing else." Sorgenti = un modulo ciascuna (`agents`, `workflows`, `codex`, `shells`, `monitors`, `crons`, `worktrees`); moduli puri (`registry.ts`, `tasks.ts`, `writes.ts`, `prices.ts`, `schedule.ts`, `forwarders.ts`); solo `band.tsx`, `pane.tsx`, `builtin.tsx` toccano `$`; viste = funzioni pure `View` che restituiscono righe e `Button` semplici; un motore a celle disegna grafici come `Raster` con solo colori xterm-256; elenchi che non si riordinano mentre un pannello e aperto (ordine di fuoco append-only); pulsanti distruttivi legati al bersaglio e da armare.
- Eventi, API, UI (regex): `session.start`, `tool.call`, `prompt.submit`, `classic.Stop`, `ui.render`, `command.run`, `session.end`, `agent.spawn`, `classic.SubagentStart`, `turn.step`, `turn.complete`, `ui.focus/press/input/scroll`; `$.state.get/set` (molto), `$.clock.every/after`, `$.fs.*`, `$.process.run`, `$.ui.toast/open/panes`, `$.session.usage/send`, `$.agent.list`.
- Da imparare: registry in `$.state` con scritture `ifVersion` (CAS); ogni `write($, change)` di una sorgente limita la lista e scarta lo stato degli elementi rimossi; "a timer's write skips the plugin's own `state.set` hooks"; ripiego da pannello a fascia quando `isPlaced` e falso; helper di test `memoryState` perche il `$` di test non ha `state`; `docs/feasibility.md` registra cosa la piattaforma puo e non puo osservare.
- Da evitare: la suite impiega circa 40 s e non ha filtro per singolo file (AGENTS.md); il motore a celle e specializzato.
- Aprire per primi: `docs/architecture.md`, `AGENTS.md`, `docs/feasibility.md`, `.claude-plugin/plugin.json`, `hooks/register.tsx`, `hooks/registry.ts`, `hooks/writes.ts`, `hooks/sources/agents.ts`, `hooks/ui/pane.tsx`, `hooks/testing.ts`.
- Pertinenza: base per qualunque dashboard o supervisore. [osservato nel repo lorenzh/rabe]

### 3.3 NMenzel/claude-devtools-mod

- URL: https://github.com/NMenzel/claude-devtools-mod ; MIT; v0.1.3; ultimo commit 2026-10-09.
- Taglia: 4.336 righe in 16 file (`hooks/register.tsx` 1.165) / 2.313 righe in 10 file (`integration.test.ts`, `security.test.ts`, `ui.test.ts`, ...); `types/index.d.ts` e `userConfig` presenti.
- Cosa fa: debugger per chiamate di strumento: breakpoint (pausa, passo, arm), linguaggio di regole, risultati simulati ("Simulate" restituisce un risultato sintetico senza chiamare `next`), timeline a buffer circolare con schema di export e Markdown, redazione di segreti, "Error Lens" che classifica errori (errno, messaggi noti, exit code shell 124/126/127/130/137/143, MCP) e pianifica sonde di sola lettura.
- Architettura: "a pure TypeScript engine with no Claude Code dependency, and a thin native Mod layer that runs the engine's decisions" (`src/core/{events,breakpoints,controller,simulation,recorder,suggest,lens}.ts`, `src/security/redaction.ts`, `src/ui/*.tsx`). Flusso `tool.call`: `loadSettings -> normalizeCall -> claimPlan (planCall + prenotazione atomica dell'arm) -> hold() -> next(e) -> afterRun()`, con `next(e)` chiamato al massimo una volta.
- `.catch` fail-closed su `tool.call`: gestisce `re-entry` (la finestra di pausa e essa stessa un `tool.call` di `AskUserQuestion` sollevato da `$.ui.ask`, quindi passa; le altre chiamate annidate sono giudicate dall'istantanea), `next.called` (riproduce il risultato assestato: nulla viene eseguito due volte) e "hook failed before deciding" (`wouldPause()` rivalutato contro un `mirror` di modulo): una chiamata che un breakpoint avrebbe fermato viene rifiutata, il resto prosegue. Politica headless `reject` o `record-only`; anteprima del verdetto di permesso con `$.tool.check`; `$.ui.ask` con gestione di dismissed/aborted.
- Eventi, API, UI (regex): `ui.render` (quattro siti), `tool.call`, `tool.check`, `session.start`, `classic.SessionStart`, `command.run`; `$.command.register` (17), `$.state.get/set`, `$.ui.toast/status/resolve/log/open/ask`, `$.fs.write/stat/exists`, `$.store.get/set`, `$.tool.check`, `$.clock.after`.
- Da imparare: motore puro + strato nativo sottile; tutte le regole del fallimento (vedi file 11 P12); `docs/API-COMPATIBILITY.md` come modello di report di compatibilita: "Assessed against Claude Code 2.1.294 on Windows 10" con tabella bisogno / API usata / prova nel `.d.ts` / documenti / esecuzioni reali `claude -p`: UNICO riferimento Windows trovato; `docs/LIMITATIONS.md`, `docs/SECURITY.md`.
- Da evitare: `register.tsx` unico di 1.165 righe (imposto dal vincolo `$` dello stesso file); versione 0.x.
- Aprire per primi: `docs/ARCHITECTURE.md`, `docs/API-COMPATIBILITY.md`, `docs/LIMITATIONS.md`, `hooks/register.tsx`, `src/core/controller.ts`, `src/core/lens.ts`, `tests/security.test.ts`, `tests/integration.test.ts`.
- Pertinenza: policy con approvazione umana, hold, simulazione, test di sicurezza. [osservato nel repo NMenzel/claude-devtools-mod]

### 3.4 cablate/ctx-handoff-mod

- URL: https://github.com/cablate/ctx-handoff-mod ; MIT; v0.6.0; ultimo commit 2026-10-09.
- Taglia: 5.950 righe in 29 file (`hooks/register.ts` 1.430; `hooks/i18n.ts` 771; `hooks/distill.ts` 526) / 3.581 righe in 19 file; `types/index.d.ts`; nessun `userConfig` per scelta (impostazioni in un pannello e in `$.store`, lette anche da `pluginConfigs["ctx-handoff@..."].options`).
- Cosa fa (parafrasato; i documenti sono in cinese tradizionale): passa una conversazione lunga a una nuova (`$.model.fork` sull'intero contesto, `/clear`, risottomissione) e mantiene un file di esperienza per workspace distillando la conversazione con `$.model.complete` (modello predefinito Sonnet 5.5, effort basso, NON un fork, perche un fork usa sempre il modello principale e il prefisso intero a prezzo pieno a cache scaduta); memorie tipizzate `user|feedback|project|reference` con evidenza: gli elementi `user`/`feedback` devono portare una citazione che il codice verifica sui messaggi reali dell'utente, altrimenti sono scartati; elementi fattuali archiviati dopo 30 giorni senza nuova evidenza; regole provate promosse al repo istruendo l'AI via `prompt.context` ("the mod only hands over, it never writes repo files itself, since a mod write would bypass permission prompts"); regole di guardia redatte da un modello da correzioni ripetute e attivate solo dopo approvazione; nudge di lingua con `turn.step` (`yield* next(e)` senza toccare modello o effort: cache sicura); `classic.Stop` con `block` una volta se il modello dichiara di aver finito dopo modifiche senza test/build; nudge al secondo fallimento identico via `context`.
- Pattern: pannello come banda `AbovePrompt` che legge solo `$.state`; timer inattivi riarmati a `session.start` dopo ricarica; tutti i flussi `$` in `register.ts`, solo funzioni pure altrove; contatori per workspace in `$.store` serializzati in-process da una coda perche il read-modify-write corre tra processi; mod di sonda per misurare comportamenti ignoti in `$.store` prima di cambiare quella vera; `eval-log` e cartella `tools/` per controlli offline.
- Misure di piattaforma (2.1.292-2.1.295, in `CLAUDE.md`): fork senza tool e senza annullamento; `nothing-to-fork` dopo `/clear`/nuova sessione; ~28 s di fork su 800k token; cambiare modello/effort in `turn.step` invalida la cache; `prompt.context` una volta per conversazione; allegati con solo `type`, `mediaType`, `filename`; subagenti da timer non intercettati; tool ritirati se non ri-registrati; `$.store` condiviso (300 incrementi -> 180/190); limiti del kit di test.
- Eventi, API (regex): `session.start/end`, `turn.step`, `config.set`, `prompt.context`, `tool.call`, `turn.complete`, `classic.Stop`, `prompt.submit`, `command.run`, `ui.render`; `$.store.*`, `$.model.fork/complete`, `$.session.messages/usage/turns/repo/root`, `$.tool.register`, `$.agent.list`, `$.fs.*`, `$.settings.read`, `$.ui.mount` (nei test).
- Da imparare: la tabella "platform facts" e le decisioni di progetto sono il miglior manuale di campo; distillazione con evidenza verificata; progettazione cache-aware.
- Da evitare: `register.ts` di 1.430 righe; alcune voci sono marcate dall'autore "not verified on a real run" (es. `classic.Stop` con `block`, alcuni comportamenti di `/clear`); documenti in cinese tradizionale (parafrasati nelle note, possibili imprecisioni).
- Aprire per primi: `CLAUDE.md`, `docs/north-star.md`, `docs/eval-log.md`, `hooks/register.ts`, `hooks/distill.ts`, `hooks/guards.ts`, `hooks/handoff.ts`, `hooks/test-world.ts`, `hooks/stats.test.ts`.
- Pertinenza: memoria, handoff, verifica "definition of done", misure di piattaforma. [osservato nel repo cablate/ctx-handoff-mod]

### 3.5 mertkayacs/ultramod

- URL: https://github.com/mertkayacs/ultramod ; MIT; v1.0.8; ultimo commit 2026-10-09 (la mod sta in `plugin/`).
- Taglia in `plugin/`: 6.337 righe in 29 file (`hooks/lib/shell.ts` 1.416; `hooks/lib/risk.ts` 751; `hooks/lib/secrets.ts` 711) / 7.245 righe in 25 file; `types/index.d.ts`, `userConfig`; installer npm `npx ultramod`; badge CI.
- Cosa fa: dieci sotto-mod (`hud`, `receipts`, `guard`, `secrets`, `tests`, `notify`, `compact`, `loops`, `pins`, `tidy`): HUD uso/contesto, ricevuta per risposta che segnala "tests pass" senza un test passato dopo l'ultima modifica, guardia su `rm -rf`, `git reset --hard`, force push, `DROP TABLE`, `terraform destroy` con snapshot git, rifiuto/redazione di segreti, guardia dell'integrita dei test (chiede prima di saltare test, aggiungere `.only`, cancellare file di test, togliere asserzioni).
- Architettura: facciata (P3 del file 11): ogni hook del motore vive in `plugin/hooks/register.tsx` (213 righe); una sotto-mod e dati e funzioni `UltraMod { check?, watch?, sessionStart?, turnStart?, turnComplete?, sessionEnd?, append?, compose?, notification?, band?, commands?, pane? }`, ogni voce un `Step<E,R> { when?, run(api, e) }`; le sotto-mod non vedono mai `$` o `next`; semantica asimmetrica: un passo `check` che fallisce rifiuta la chiamata, un passo `watch` che fallisce viene saltato. Preset ("sets"), `docs/security.md` e `docs/CONTRIBUTING-MODS.md` descrivono l'estensione.
- Eventi, API (regex): `tool.call`, `session.start`, `classic.SessionStart`, `turn.start`, `turn.complete`, `session.end`, `command.run`, `ui.render`, `session.append`, `prompt.compose`, `classic.Notification`; `$.state`, `$.env.get`, `$.fs.*`, `$.store`, `$.clock.*`, `$.ui.ask/toast/log/open`, `$.process.run`, `$.session.*`, `$.audio.play`.
- Da imparare: come far crescere molte funzioni senza toccare gli hook; presets; test per modulo (`lib-risk`, `lib-secrets`, `lib-shell`, `lib-testguard`, `lib-claims`).
- Da evitare: le guardie sono pattern sul testo del comando (analisi di shell di 1.416 righe): restano aggirabili (file 11 PF-35); non e una sandbox.
- Aprire per primi: `README.md`, `plugin/hooks/register.tsx`, `plugin/hooks/core/mod.ts`, `plugin/hooks/core/runtime.ts`, `plugin/hooks/lib/claims.ts`, `plugin/tests/guard.test.ts`.
- Pertinenza: motore di politiche modulare, ricevute di verifica. [osservato nel repo mertkayacs/ultramod]

### 3.6 hellosverre/claude-skins

- URL: https://github.com/hellosverre/claude-skins ; MIT; v0.5.0; ultimo commit 2026-10-10.
- Taglia: 16.344 righe in 76 file / 3.193 righe in 7 file, piu `bench/`, `ROADMAP.md`, `docs/compat.md`; `types/index.d.ts` contratto.
- Cosa fa: sostituisce il disegno di righe di tool, Markdown, tabelle, codice, matematica, Mermaid e diff: 13 registrazioni `ui.render`, `$.tool.register`, `$.ui.mount` nei test. Aggiunge un noun `$.skins` "for other mods" nel fold di `engine.create` (`on('engine.create', ...)` restituisce `{ ...built, skins: { markdown: ... } }`, servito da un hook `on('skins.markdown', ...)`; contratto dichiarato su `EngineInterface` in `types/index.d.ts`).
- `docs/compat.md`: matrice superficie-per-OS di verifica che segna solo cio che e stato eseguito ("Verified at 0.5.0", "CI from 0.5.0", "Untested"); nota che VS Code e mobile prendono lo stesso ramo del desktop (Svg), che mobile non ha `Input` (il pannello impostazioni non si apre); riporta tempi di `$.ui.mount` per tipo di riga (mediana 0,8-4,5 ms, p95 fino a 9,7 ms) da `scripts/bench.sh` su una macchina dichiarata.
- Da imparare: noun di piattaforma (esempio gemello di telemetry e autotel), onesta dei test di compatibilita, benchmark; scelta per superficie (P9 del file 11).
- Da evitare: copiare i motori di rendering (math, Mermaid, evidenziazione) se non servono.
- Aprire per primi: `docs/compat.md`, `types/index.d.ts`, `hooks/register.tsx` (1.009 righe), `hooks/rows.tsx`, `scripts/bench.sh`, `tests/rows.test.tsx`.
- Pertinenza: rendering per superficie, noun, benchmark. [osservato nel repo hellosverre/claude-skins]

### 3.7 rbartoli/agent-usage-guard

- URL: https://github.com/rbartoli/agent-usage-guard ; MIT; v1.0.3; ultimo commit 2026-10-10.
- Taglia: 2.747 righe in 15 file (`hooks/register.ts` 769; `core/state.ts` 237; `core/agents.ts` 229; `core/observe.ts` 224; `demo/scripted-api.ts` 286) / 1.213 righe in 6 file; `TESTING.md`, `demo/`; soglie da variabili d'ambiente.
- Architettura (`docs/architecture.md`): "A policy core with one adapter per agent harness": `core/` e puro e sincrono ("no I/O, no clock, no dependencies": ogni funzione prende stato, config e `now` e restituisce un verdetto); `SessionState` e `PeerRecord` sono JSON semplici; le chiamate sono memorizzate come impronte FNV-1a, non come contenuto; verdetti `allow | deny | drop | ask`; scala di rifiuti con un fusibile per agente; `hooks/register.ts` e "the only file that calls the mods API". Regole di concorrenza: una sola domanda aperta per famiglia (le prove parallele ricevono `heldForQuestion`) e `reserveStart` nello stesso passo sincrono del verdetto, cosi un batch di cinque spawn contro un limite di quattro ne lascia passare esattamente quattro.
- Hook: `agent.spawn`, `tool.call` (anche i resume con `SendMessage`), `prompt.submit`, `turn.step`, `session.measure` e `classic.SubagentStart/StopFailure/PostCompact/SessionStart`. Il `.catch` del gate di spawn e fail-closed sul timeout e fail-open altrimenti (una guardia bloccata non deve far passare tutti gli agenti di un batch). L'hook prenota, chiama `next(e)` in `try/finally`, rilascia e registra il tipo di spawn (`teammate | workflow | fork | subagent`).
- Da imparare: core puro con verdetti; prenotazione; fusibile; record dei pari tra sessioni (`PeerRecord`); `TESTING.md` e `demo/scripted-api.ts` (un'API finta per esercitare l'adapter).
- Da evitare: soglie solo da variabili d'ambiente (nessun `userConfig`): meno ispezionabile.
- Aprire per primi: `docs/architecture.md`, `core/state.ts`, `core/agents.ts`, `hooks/register.ts`, `tests/harness.ts`, `tests/agents.test.ts`.
- Pertinenza: governor di budget/concorrenza, spawn gate. [osservato nel repo rbartoli/agent-usage-guard]

### 3.8 scasella/claude-flightdeck

- URL: https://github.com/scasella/claude-flightdeck ; MIT; v0.3.2; ultimo commit 2026-10-02.
- Taglia: 1.713 righe in 4 file (`hooks/register.tsx` 1.107; `hooks/core.ts` 493) / 422 righe in 1 file; contratto in `types/`; `userConfig`.
- Cosa fa: pannello con contesto e costo, timeline dell'advisor, ogni controllo di permesso, subagenti come schede o corsie. Hook: `tool.check`, `tool.call`, `agent.offer`, `agent.spawn`, `turn.step` (streaming), `session.measure`, `session.compact`, `session.append`, `turn.complete`, `ui.render` su `Pane`. `core.ts` e "pure data: defaults, reducers, formatting and layout math" con `SCHEMA_VERSION = 2`; il commento in `core.ts` spiega che il comportamento sta nel core puro perche "the test kit cannot raise a subagent's tool call or a permission check inside a call".
- Da imparare: hook di osservazione su molti eventi, versione dello schema, reducers puri.
- Da evitare: copertura di test minima (un file); monolite di 1.107 righe.
- Aprire per primi: `README.md`, `hooks/core.ts`, `hooks/register.tsx`, `tests/flightdeck.test.ts`.
- Pertinenza: osservabilita di permessi e agenti. [osservato nel repo scasella/claude-flightdeck]

### 3.9 tzafrir/human-in-the-loop

- URL: https://github.com/tzafrir/human-in-the-loop ; MIT; v0.1.4; ultimo commit 2026-10-05; il catalogo scanner lo marca come presente nella directory Anthropic (campo `directory`).
- Taglia: 1.509 righe in 4 file (`hooks/register.tsx` 1.036) / 812 righe in 1 file; contratto in `types/`; `docs/DESIGN.md`.
- Cosa fa: Claude assegna compiti che solo un umano puo fare tramite tool registrati con `$.tool.register` (`assign_task`, `list_tasks`, `withdraw_task`, resi non differiti con un hook `tool.describe` che imposta `isDeferred: false`), mostrati in un pannello "My tasks" con contatore sotto il prompt e `/my-tasks`; la risposta torna con `$.prompt.submit({ text, asUser: true })` o `$.session.append`; `prompt.compose`/`prompt.context` aggiungono istruzioni.
- Eventi, API (regex): `tool.describe`, `tool.call`, `ui.render`, `session.start/end`, `command.run`, `turn.start/step/complete`, `prompt.submit/compose/context`; `$.tool.register`, `$.prompt.submit/fill/read`, `$.session.append`, `$.store`, `$.clock.after/every`, `$.ui.toast/status/panes/focus/close`.
- Da imparare: la mod inversa (agente -> umano), tool non differiti, canale di ritorno.
- Da evitare: `asUser: true` rende la risposta indistinguibile da parole digitate dall'utente: alto rischio se il contenuto non e controllato (file 11 P7).
- Aprire per primi: `README.md`, `docs/DESIGN.md`, `hooks/tasks.ts`, `hooks/register.tsx`, `tests/register.test.tsx`.
- Pertinenza: tool per il modello, coda umana, broker. [osservato nel repo tzafrir/human-in-the-loop]

### 3.10 ruvnet/ruflo, `plugins/ruflo-console`

- URL: https://github.com/ruvnet/ruflo/tree/main/plugins/ruflo-console ; MIT; v0.42.0; ultimo commit del repo 2026-10-09.
- Taglia: 57.285 righe in 352 file / 41.355 righe in 219 file, con `catalog/`, `scripts/`, `types/`. E la mod singola piu grande trovata; qualita oltre la struttura non valutata.
- Cosa interessa: `hooks/model-tools.ts` definisce quattro tool richiamabili dal modello (`mcp__ruflo-console__console_state | console_open | console_set | console_run`) che pilotano la stessa superficie di una persona; quanto Claude puo fare e un'impostazione utente `modelControl` (`off | read | write | manage | full`), la conferma e `modelConfirm` (`ask | auto`), le azioni sono classificate `read | write | network | install | spend | delete` e mappate a livelli, al massimo `MAX_CALLS_PER_TURN = 40`, ogni chiamata registrata, e "This is the only file allowed to answer `tool.call`, and only for its own tool names".
- Da imparare: SOLO `hooks/model-tools.ts` (P7 del file 11): livelli, tetto per turno, registro.
- Da evitare: leggere tutto il pacchetto; il repo ruflo e un monorepo di molte altre cose (il numero di stelle del repo, circa 74k, non misura la qualita della mod: il catalogo scanner assegna a ogni mod le stelle del repo).
- Aprire per primi: `hooks/model-tools.ts`, `README.md`, `types/`, `hooks/controller.ts`.
- Pertinenza: console controllabile dal modello. [osservato nel repo ruvnet/ruflo]

### 3.11 lossless-claude/lcm

- URL: https://github.com/lossless-claude/lcm ; MIT; v0.16.0; ultimo commit 2026-10-03.
- Taglia: il repo e un prodotto intero (57.943 righe in 294 file, 63.945 righe di test in 316 file, comprendendo un bundle); la mod e `hooks/lcm-hooks.ts` (1.029 righe).
- Pattern (P6 del file 11): "The module has no Node and no SQLite, so the daemon does every write." Gli hook fanno POST a un daemon locale con `$.http.fetch` (`tool.call` verso `/tool-event`, `turn.complete` verso `/ingest`, un long poll per i job di riassunto che l'host limita), lo avviano su richiesta con `$.process.run` (`lcm daemon start --detach --automatic`) con raffreddamento e un solo nuovo tentativo su connection refused, mettono ogni richiesta in gara con una scadenza, registrano una sola volta per rotta mancante quando il daemon e una build vecchia, e scoprono porta e token di bearer eseguendo un comando di shell che legge file sotto la home di lcm.
- Rischio: richiede `process.run` + `http.fetch`, la combinazione che Pluto Security (articolo del 2026-09-22 di Ehud Melzer, letto il 2026-10-10, test su pre-release 2.1.274) segnala come ad alto rischio [terze parti].
- Da evitare: copiare il bundle; replicare la lettura del token via shell senza una verifica.
- Aprire per primi: `hooks/lcm-hooks.ts`, `hooks/hooks.json`, `docs/`, `CLAUDE.md`.
- Pertinenza: memoria a lungo termine, daemon. [osservato nel repo lossless-claude/lcm]

### 3.12 Ordine di lettura consigliato

Le built-in di `anthropics/claude-code/mods` (sezione 2.1) e `code-modernization` (scheda 3.1) sono le due fonti Anthropic; con le dieci schede 3.2-3.11 i riferimenti da studiare sono dodici repository piu la cartella delle built-in. Ordine consigliato per chi costruisce una mod complessa: 2.1 (`sec-default`, `telemetry`), 3.2 (rabe), 3.3 (devtools), 3.7 (usage-guard), 3.4 (ctx-handoff), 3.5 (ultramod), 3.1 (code-modernization), 3.6 (skins), 3.8 (flightdeck), 3.9 (human-in-the-loop), 3.10 (ruflo model-tools), 3.11 (lcm), 2.1 (`diff`).

---

## 4. Altri repository da aprire

Letti soprattutto a livello di README, struttura e statistiche; non ho eseguito nessuna di queste mod. Dove ho letto codice, e indicato.

| Repo | Licenza | Versione | Ultimo commit | Taglia (non test / test) | Cosa fa | Perche aprirlo |
|---|---|---|---|---|---|---|
| JayDoubleu/aside | MIT | 0.1.0 | 2026-09-14 | 262 righe in 1 file / 342 | `/aside` chat laterale con `$.model.fork`; `docs/investigation/FINDINGS.md` e un rapporto di misure con log di prova | Misure sul fork: accetta solo `{ prompt }`, ritorna `{ text, usage }` oppure `null`, nessun tool; letture di cache di 72.848 e 73.060 token nei fork #1 e #2; dopo `/compact` il primo fork 2.951 token non in cache e 22.366 letti. Misurato sulla 2.1.270 (pre-lancio, dietro `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS=1`) |
| jagreehal/autotel, `packages/autotel-claude-code` | Apache-2.0 | 0.1.0 | 2026-10-09 | (monorepo molto grande: 232k righe) | OpenTelemetry per i plugin: una traccia per interazione (`claude_code.turn` da `prompt.submit` a `turn.complete`), una span per dispatch con un evento per ogni anello della catena (plugin, tier, esito, tempo proprio, motivo di salto, `claude_code.decided_by` per i rifiuti), un hook di render `ToolUse` che aggiunge la durata, noun `$.autotel` aggiunto in `engine.create` (`$.autotel.span(name, fn, attrs)`) | Osservabilita e noun |
| RadTech-Solutions/modwall | MIT | 0.1.1 | 2026-10-08 | 660 righe in 2 file / 541 in 3 | Aggancia `plugin.register` per verificare altre mod con la scansione del motore (eventi agganciati, chiamate `$`, nomi d'ambiente, riferimenti `$.state`), classifica con allow-list (cio che non riconosce e alto rischio) con etichette `prompts`, `tool-gate`, `tool-calls`, `system-prompt`, `network`, `processes`, `secret-names`, `env-write`, e puo auditare, trattenere o rifiutare | Firewall delle mod, governance |
| mako-code/gobworks, `mods/ambient/night-shift` | MIT | (collezione) | 2026-10-04 | (famiglie di 0,6-1,5k righe) | Lavora un `.claude/backlog.md` quando inattivo: `$.agent.register({ ..., permissionMode: 'dontAsk', maxTurns: 100 })` e `$.agent.spawn`, ogni compito in un worktree git su un branch, con tetti di spesa, `agent.offer` nascosto, pannello del mattino per diff/adopt/discard. La stessa collezione ha la famiglia `mods/telemetry/` (`hud`, `cost-meter`, `cache-lens`, `rate-radar`, `usage-dashboard`, `context-gauge`, `tool-stopwatch`, `subagent-monitor`, `turn-receipt`, ...) | Supervisore di agenti, worktree |
| AlmogBaku/ContextSaver | MIT | 0.5.0 | 2026-09-27 | circa 5,9k righe / 5,8k di test in 14 file (nota EN) | Diagnostica abitudini sprecone di processo e tool e offre correzioni a un clic; le correzioni viaggiano nel prompt di ogni nuovo subagente | Governor di contesto |
| bn-l/claude-autoresearch-mod | MIT | 0.2.0 (richiede 2.1.292) | 2026-10-07 | circa 13,5k righe in 46 file (nota EN) | Cicli autonomi prova/benchmark/mantieni-o-annulla, port quasi 1:1 di pi-autoresearch con `.auto/log.jsonl`; opzioni `compactAtPercent` (70) e `questionWaitMinutes` (5) | Cicli lunghi |
| apolenkov/agent-council | MIT | 0.3.3 | 2026-10-09 | circa 3,1k righe, 31 file di test (nota EN) | `/council` passa il diff di lavoro a ogni CLI di revisione installata (Codex, Pi, Devin, OpenCodeReview) in parallelo e unisce i risultati | Orchestrazione di CLI esterne |
| 20alexl/windvane | MIT | 1.0.15 | 2026-10-09 | circa 3,1k righe, 12 file di test (nota EN) | "Babysitter" per sessioni lunghe: legge il riempimento del contesto con un timer, redige checkpoint e compatta ai confini di turno | Compattazione |
| griches/installguard | MIT | - | 2026-10-09 | non misurato | Consulta il registro prima che Claude installi un pacchetto (nome inesistente, sosia, rilascio di poche ore) | Firewall supply-chain |
| drkokorev/cockpit-for-claude | MIT | 1.0.2 | 2026-10-09 | register unico di circa 1,9k righe (nota EN) | Pannello con contesto, limiti, costo, subagenti, tool, file modificati ed esecuzioni di test, piu guardia su `rm -rf` e force push | Dashboard compatta |
| yash-gadodia/claude-mods | MIT | (collezione) | 2026-09-22 | 13 mod a file singolo, ognuna con un test di taglia simile (es. `scope-guard` 324 righe + 276 di test) | Sposta regole di `CLAUDE.md` in guardie imposte dal motore: `scope-guard`, `deploy-verify`, `merge-gate`, `diff-review`, `money-band`; dichiara di non usare mai `$.http.fetch` | Guardie piccole e testate (README ancora con la variabile d'ambiente superata) |
| netgfx/claude-swarm-mod | MIT | 0.3.1 | 2026-10-08 | `register.js` di 2,3k righe + 798 di test (nota EN) | Lancia agenti da un pannello laterale, osserva stato e token, risponde ad approvazioni e messaggi | Orchestrazione di sciami |
| ruihe774/cc-micro-compaction | Unlicense | - | 2026-10-08 | 119 righe + test di 125 | `/compact micro` riscrive la trascrizione in locale invece di far riassumere a un modello | Esempio minimo di `session.append`/compattazione |
| zenbu-labs/terminal-browser | MIT | - | 2026-10-07 | non misurato (circa 3,7k stelle) | Browser vero in un pannello | Pannello `Image`/`Client` complesso |
| paddo/ccseats | MIT | - | 2026-10-03 | `register.tsx` di 305 righe + test di 236 | Contatori per piu account (`/seats`); post di paddo con l'elenco dei difetti reali (file 11 PF-61..63) | Mod di media taglia con lezioni |
| drkokorev/context-diet | MIT | 0.3.0 | 2026-10-09 | 1.638 righe in 6 file (`register.tsx` 739; `diet.ts` 496; `tools.ts` 296) / 677 in 4 | Riduce gli output enormi dei tool prima che riempiano il contesto: al modello arriva un digest (errori col contesto, riepilogo, forma dei dati, percorso del file con l'output completo) | Ritocco dei risultati di tool (`tool.call`, `session.append`); dichiara test su macOS |
| shimo4228/harness-scope | MIT | 0.1.5 | 2026-10-10 | 809 righe in 6 file / 814 in 2 | Attiva/disattiva per repository skill, agenti, file di istruzioni e tool globali con profili con nome | Uso di `prompt.section`, `prompt.attachment`, `agent.offer`, `tool.describe`, `classic.SessionStart` per ritoccare cio che il modello vede |
| lperezmo/topic-filter-mod | GPL-3.0 | 0.8.0 | 2026-10-03 | 2.505 righe in 8 file (`register.ts` 985; `redact.ts` 352) / 1.312 in 3 | Sostituisce argomenti scelti con segnaposto neutri prima che Claude li legga; "nothing on disk changes" | Redazione di prompt e allegati. Licenza copyleft: non incorporare codice in progetti non GPL |
| dominicrico/jev-router | MIT | 0.3.0 | 2026-10-09 | 1.946 righe in 25 file / 731 in 6; `benchmarks/` | Instrada ogni prompt, passo e subagente al modello e all'effort giusti (Haiku, Sonnet, Opus, Fable) con fascia di stato, "cache guard" e tetto (`/jev ceiling`); dichiara misure di costo su esecuzioni reali | Esempio di decisione per `agent.spawn`/`turn.step`. Il README dice che interroga un servizio esterno ("TypeSafe Jev"): verifica privacy e rete prima di fidarti |
| rezzminator/sub-agent-compact | MIT | 0.2.6 | 2026-10-08 | 1.324 righe in 74 file (micro-file) / 809 in 7 | Compattazione separata per ogni subagente e auto-compattazione a una pietra miliare scelta dal modello | Subagenti e compattazione; stile a molti file piccoli |
| scodge-24/workface | MIT | 0.2.0 | 2026-10-04 | 1.083 righe in 2 file / 536 in 5 | L'agente tiene note, l'utente le modifica in un pannello; dopo la compattazione l'agente si risveglia con le note | Memoria editabile dall'utente, `session.compact`/`session.measure` |
| tzafrir/whats-agent-doing | MIT | 0.4.3 | 2026-10-04 | 1.144 righe in 3 file / 374 in 1 | Riquadro sopra il prompt che dice in linguaggio naturale cosa sta facendo Claude, con durata del passo | Traduzione di attivita in testo |
| xuanji86/claude-agentpane | MIT | 1.1.4 | 2026-10-04 | 1.233 righe in 4 file / 934 in 2 | Subagenti accanto alla conversazione: cosa fanno, costo in token, intera conversazione a un clic | Dashboard subagenti |
| mpolatcan/flowpane | MIT | 0.10.0 | 2026-09-22 | 19.805 righe in 24 file (`paint.ts` 9.533) / 10.922 in 23 | Grafo vivo dell'esecuzione di un workflow (colonna per fase, agente = nodo), ridisegnato circa otto volte al secondo | Raster/animazione intensiva; attenzione alla soglia di ridisegno 10/s (30/s) |
| NeelAPatel/Claude-Mod-ConversationAtlas | MIT | 0.1.0 | 2026-10-05 | 7.345 righe in 17 file / 4.814 in 15 | Mappa viva della sessione (dove sei partito, dove sei, come tornare) in un pannello laterale con renderer TUI e GUI | Pannello con due renderer (terminale e desktop) |
| dcglanton-stack/claude-clubhouse | MIT | 1.3.0 | 2026-10-04 | 9.694 righe in 55 file / 2.468 in 1 | Barra sopra il prompt e "stanze" apribili; su Mac colora l'intera finestra | Funzioni in file separati (`hooks/features/*`); 25 registrazioni `ui.render` |
| DrumAndCode/terminal-gym | MIT | 0.1.3 | 2026-10-03 | 1.093 righe in 2 file / 786 in 1 | Obiettivo giornaliero di ripetizioni a corpo libero registrate da una fascia mentre Claude lavora | Mod di intrattenimento ben testata, esempio piccolo |
| eighteyes/cactus (mod `cactus-pane`) | MIT | 0.3.0 | 2026-10-09 | `register.tsx` di 1.132 righe + server Python | Coda decisionale per umani che lavorano con piu agenti | Mod + processo esterno; non e solo mod |
| hellosverre/mod-store | MIT | 0.1.0 | 2026-10-07 | 609 righe in 1 file / 99 in 2 | "App store" delle mod dentro Claude Code (`/mods`) con ricerca (~2.700 mod nel suo README) e dettaglio di cio che ciascuna puo raggiungere | Uso del catalogo e dei campi `reach` |
| hamzafer/claude-code-mods | MIT | (collezione) | 2026-10-08 | 8.038 righe in 35 file / 4.846 in 27 | Raccolta CI-testata di mod (context-bar, review-watch, merge-gate, agent-radar, mission-control, md-preview, ...) | Mod di taglia media con test e CI |
| frsorrentino/claude-master | MIT | supervisor 0.8.6 | 2026-10-09 | codice mod minimo (133 righe JS) + script di supervisione | Supervisore di piu sessioni Claude Code su un computer | Non principalmente una mod: non approfondito |

Non valutati (cloni presenti, non letti oltre il nome): `tomstagl/cctop` (MIT), `Charlie0113-T/claude-agent-flow` (Apache-2.0), `FazalAAli/pi-agent-for-claude` (MIT), `apolenkov/agent-compact-advisor` (MIT), `mahuebel/segmem` (nessun LICENSE), `alexjacobs08/guided-mr` (nessun LICENSE), `franciscocarloserra/claude-code-multiharness-delegation` (nessun LICENSE), `alexgreensh/token-optimizer` (intestazione "Required Notice" in stile PolyForm: il catalogo scanner la marca NOASSERTION), `TheSmokeDev/taskchad-os` (framework molto grande, mod non isolata), `testy-cool/awesome-claude-code-mods` e `whyashthakker/awesome-claude-code-mods` (altre liste), `disler/claude-code-hooks-*` (pre-mod: script Python per hook di settings, senza LICENSE nel clone).

---

## 5. Collezioni, marketplace e cataloghi

| Fonte | Cosa e | Licenza | Nota |
|---|---|---|---|
| `mako-code/gobworks` | Monorepo dichiarato "118 mods", 12 categorie, 9 preset | MIT | Ambient/night-shift e famiglia `mods/telemetry/` |
| `yash-gadodia/claude-mods` | 13 mod "that keep an agent honest" | MIT | Guardie piccole testate |
| `OneWave-AI/claude-code-mods` | Dieci mod di esempio (es. `burn-meter`, `session-wrapped`) | MIT | Un tutorial di terzi le cita come "ten example mods from the community" |
| `karanb192/claude-code-mods` | Collezione | MIT | Non esaminata a fondo |
| `hamzafer/claude-code-mods` | Collezione con CI e documentazione | MIT | Vedi sezione 4 |
| `claude-code-mods/best-claude-code-mods` | Marketplace `best-claude-code-mods` con 43 plugin fissati per `sha` git (es. `gfm-render` fissato a un commit di `briangtn/claude-gfm-render`) | MIT | Modello di marketplace "pinned" |
| `hellosverre/mod-store` | Ricerca e installazione di mod dall'interno di Claude Code | MIT | Dipende da catalogo esterno |
| Repo a mod singola con marketplace proprio | Si installano con `/plugin install <mod> --marketplace <owner>/<repo>`, p. es. `mertkayacs/ultramod`, `bn-l/claude-autoresearch-mod` | MIT | Schema consigliato dalla skill bundled |
| Liste "awesome" | `karanb192/awesome-claude-code-mods` (CC0, scanner), `testy-cool/awesome-claude-code-mods` (nessun file LICENSE nel clone), `whyashthakker/awesome-claude-code-mods` (MIT) | CC0 / nessuna / MIT (clone del 2026-10-10) | Solo la prima e stata auditata (sezione 7) |
| Sito del catalogo | https://mods.aidojo.si/ | n.d. | Vetrina navigabile del catalogo scanner |

Directory ufficiale: la condivisione passa dalla directory di Claude o da `/plugin`; si propone un plugin da `claude.ai/directory/manage` [doc ufficiale]. 49 voci del catalogo scanner portano un campo `directory` (es. `human-in-the-loop@anthropic-plugin-directory`, `code-modernization@anthropic-plugin-directory`); non ho verificato le altre 48 contro la directory Anthropic.

---

## 6. Tabella "se devi fare X, guarda Y"

| Se devi fare... | Guarda | Primo file |
|---|---|---|
| Policy a livello organizzazione, `next.to`, `next.origin`, `next.trace`, fail-closed | `anthropics/claude-code` `mods/sec-default` | `hooks/register.ts` |
| Fornire un noun in `$` con contratto `types/index.d.ts` | `mods/telemetry`; `hellosverre/claude-skins`; `jagreehal/autotel` | `mods/telemetry/types/index.d.ts` |
| Pannello grande integrato con git | `mods/diff` | `hooks/host/host.ts`, `hooks/register.ts` |
| Iniettare file di istruzioni (`prompt.context`) | `mods/agents-md` | `hooks/register.ts` |
| Dashboard di lavoro in background con registry in `$.state` | `lorenzh/rabe` | `docs/architecture.md` |
| Debugger, hold con `$.ui.ask`, simulazione, `.catch` con mirror | `NMenzel/claude-devtools-mod` | `docs/ARCHITECTURE.md` |
| Memoria con evidenza, handoff, misure di piattaforma | `cablate/ctx-handoff-mod` | `CLAUDE.md` |
| Memoria con daemon | `lossless-claude/lcm` | `hooks/lcm-hooks.ts` |
| Memoria editabile dall'utente | `scodge-24/workface` | `hooks/register.tsx` |
| Facciata con molte guardie piccole | `mertkayacs/ultramod`; `yash-gadodia/claude-mods` | `plugin/hooks/register.tsx` |
| Gate di spawn/budget con prenotazione atomica | `rbartoli/agent-usage-guard` | `docs/architecture.md` |
| Osservare permessi e agenti | `scasella/claude-flightdeck`; `xuanji86/claude-agentpane` | `hooks/core.ts` |
| Tool per il modello con livelli di controllo | `ruvnet/ruflo` `plugins/ruflo-console` | `hooks/model-tools.ts` |
| Coda agente -> umano | `tzafrir/human-in-the-loop`; `eighteyes/cactus` | `docs/DESIGN.md` |
| Worker idle in worktree con tetto di spesa | `mako-code/gobworks` `mods/ambient/night-shift` | `README.md` |
| Cicli autonomi benchmark | `bn-l/claude-autoresearch-mod` | `README.md` |
| Daemon sidecar | `lossless-claude/lcm` | `hooks/lcm-hooks.ts` |
| Rendering per superficie e benchmark | `hellosverre/claude-skins` | `docs/compat.md` |
| Compatibilita e Windows | `NMenzel/claude-devtools-mod` | `docs/API-COMPATIBILITY.md` |
| Misure di `$.model.fork` | `JayDoubleu/aside` | `docs/investigation/FINDINGS.md` |
| OpenTelemetry e span della catena | `jagreehal/autotel` | `packages/autotel-claude-code/README.md` |
| Verificare/rifiutare altre mod (`plugin.register`) | `RadTech-Solutions/modwall` | `hooks/classify.ts` |
| Ritoccare cio che il modello vede (skill, agenti, tool, sezioni) | `shimo4228/harness-scope`; `drkokorev/context-diet` | `plugin/hooks/register.ts` |
| Redigere/filtrare contenuti in ingresso | `lperezmo/topic-filter-mod` (GPL-3.0) | `hooks/redact.ts` |
| Instradare modelli per prompt/passo/subagente | `dominicrico/jev-router` | `hooks/register.tsx` |
| Compattazione intelligente | `20alexl/windvane`; `rezzminator/sub-agent-compact`; `ruihe774/cc-micro-compaction` | `README.md` |
| Firewall di installazione pacchetti | `griches/installguard` | `README.md` |
| Ibrido classic hooks + modulo, test ostili | `anthropics/claude-plugins-official` `code-modernization` | `tests/hostile.test.ts` |
| Mod minima per iniziare | `anthropics/claude-code-playground` `token-weather` | `token-weather.mjs` |
| Pannello con due renderer | `NeelAPatel/Claude-Mod-ConversationAtlas` | `hooks/render-tui.tsx` |
| Cercare mod per evento o chiamata `$` | Catalogo scanner (sezione 7) | `data/mods.json` |

---

## 7. Il catalogo scanner `karanb192/awesome-claude-code-mods`

URL: https://github.com/karanb192/awesome-claude-code-mods ; licenza CC0; ultimo commit nel clone 2026-10-09; sito https://mods.aidojo.si/. Il README dichiara "2959 mods . Last scanned 2026-10-09", che il catalogo "scans public GitHub repositories and records what Claude's validator reports each mod can read, write, run or send over the network" e che "is an independent scan, not an official Anthropic directory".

### 7.1 Numeri (ri-conteggiati da me il 2026-10-10 sul clone, file `data/mods.json`)

Metodo: `data/mods.json` generato il 2026-10-09T09:10:35Z con `claudeVersion` 2.1.295; script Python proprio che legge `mods[]` e conta per campo. Le cifre coincidono con quelle della nota EN.

| Misura | Valore |
|---|---|
| Voci in `mods[]` | 3.207 (da 1.422 repository distinti; il campo radice `repos` vale 1.432) |
| `kind: mod` | 2.959 (in 1.373 repository) |
| `kind: fixture` / `duplicate` / `catalog` / `builtin` | 115 / 89 / 40 / 4 |
| `validate.status` delle 2.959 mod | `passed` 2.518; `warnings` 376; `unknown` 33; `failed` 32 |
| `compatibility.runtime` | `not-tested` per tutte le 2.959 |
| Etichette `reach.name` | "writes or runs" 1.514; "reads" 705; "draws and remembers" 373; "network" 367 |
| Licenze | MIT 2.153; nessuna dichiarata 653; NOASSERTION 75; Apache-2.0 57; GPL-3.0 6; Unlicense 6; AGPL-3.0 5; MIT-0 2 |
| Voci con campo `directory` valorizzato | 49 |
| Mediana delle stelle (del repo) per mod | 0 |

Registrazioni di hook (conteggio di registrazioni, non di mod; una mod puo registrare piu volte lo stesso evento) secondo la nota EN: `ui.render` 3.741; `command.run` 2.617; `session.start` 2.544; `tool.call` 2.451; `turn.complete` 1.394; `prompt.submit` 828; `turn.start` 696; `session.end` 555; `turn.step` 400; `session.measure` 352; `session.compact` 292; `agent.spawn` 205; `prompt.compose` 147; `tool.check` 139; `session.append` 119. Chiamate `$` piu usate (mod che la usano): `$.command.register` 2.032; `$.ui.resolve` 2.024; `$.state.get` 1.713 e `$.state.set` 1.708; `$.clock.now` 1.570; `$.ui.toast` 1.358; `$.store.get/set` circa 1.195; `$.clock.every` 1.185; `$.process.run` 1.180; `$.ui.open` 1.079; `$.fs.read` 841; `$.http.fetch` 321. [terze parti, tally della nota EN; i campi per-mod hanno rumore di parsing]. Lettura: le mod "gate" (`agent.spawn` 205, `tool.check` 139) sono rare rispetto a quelle di UI (`ui.render` 3.741): una mod complessa di governo esplora territorio poco battuto.

### 7.2 Cautele

1. Terze parti: non e un elenco Anthropic; i conteggi non sono verificati in modo indipendente.
2. Il validatore passa non significa "sicuro" ne "funziona": il README stesso lo avverte; `compatibility.runtime` e sempre `not-tested`.
3. `stars` e il numero di stelle del REPO: le mod dentro monorepo (es. `ruvnet/ruflo`, circa 74k) ereditano il numero. Usa la mediana (0) come promemoria che la maggior parte e minuscola.
4. Il catalogo e automatico e la mod mediana e piccola: serve selezionare con criteri (test, contratto di stato, documenti di progettazione) come nelle schede della sezione 3.
5. Il campo `directory` non e verificato.
6. Le cifre cambiano ogni giorno (crescita rapida dopo il lancio); datare sempre il conteggio.
7. Vista diversa dal clone: il 2026-10-10 il README del catalogo letto con WebFetch riportava "As of 2026-09-15, scanned against Claude Code 2.1.272: 31 mods in 92 candidate repos", mentre il clone (ultimo commit 2026-10-09) dichiara 2959 mod e "Last scanned 2026-10-09". Ricontrollo del 2026-10-10 (06:20 UTC): `curl` sul file grezzo `raw.githubusercontent.com/karanb192/awesome-claude-code-mods/main/README.md` restituisce "2959 mods . Last scanned 2026-10-09", cioè lo stesso del clone (clone superficiale a un solo commit, "Add devtools (Claude DevTools) (#156)", 2026-10-09; `data/mods.json` con `generated` 2026-10-09T09:10:35Z, `claudeVersion` 2.1.295, 3.207 voci). Le due cifre sono quindi: 3.207 voci / 2.959 con `kind: mod` (clone e file grezzo online, 2026-10-09/10) e 31 mod in 92 repository candidati (WebFetch della pagina HTML, che parlava di 4 commit e della scansione del 2026-09-15 su 2.1.272). La seconda è una copia vecchia o in cache della pagina [dedotto]: il file grezzo online non la conferma. Le cifre di questo file vengono dal clone. Anche la pagina topic `claude-code-mod` ha dato "10 public repositories" con WebFetch contro circa 396 nella nota EN: nessuna delle due cifre e un conteggio affidabile (file 14, paragrafo 7).

### 7.3 Come filtrare per evento (script originale)

```python
import json
d = json.load(open('data/mods.json'))          # dal clone del repo
mods = [m for m in d['mods'] if m['kind'] == 'mod']
want = {'agent.spawn', 'tool.check'}            # eventi cercati
hits = [m for m in mods
        if want & {h['event'] for h in m['hooks']} and m['validate']['status'] == 'passed']
hits.sort(key=lambda m: m['stars'] or 0, reverse=True)
for m in hits[:10]:
    print(m['id'], m['stars'], m['license'], m['reach']['name'])
```

Campi utili per ogni voce [verificato sul clone del 2026-10-10]: `id` (`owner/repo:percorso`), `kind`, `hooks[]` (`event` + `matcher`), `calls[]` (elenco `$.noun.method`), `sees[]`, `draws[]`, `reach` (`level`, `name`, `labels[]`), `validate` (`status`, `claudeVersion`, `errors[]`), `license`, `stars`, `pushedAt`, `directory`, `marketplaces[]`, `compatibility.runtime`, `url`. Con questo script (254 mod con `validate.status == passed` agganciano `agent.spawn` o `tool.check` il 2026-10-10) si trovano rapidamente mod di governo da studiare: poi si apre il sorgente, non ci si fida del solo catalogo.

---

## 8. Licenze: cosa e lecito riutilizzare

Premessa: questa e una sintesi operativa, non consulenza legale [dedotto]. Regola prudente per questa KB: NON copiare codice dai repo; descrivere i pattern e scrivere codice proprio (gli esempi della KB sono originali).

| Licenza | Repo tipici | Cosa puoi fare |
|---|---|---|
| Tutti i diritti riservati (`LICENSE.md` di `anthropics/claude-code`: "All rights reserved. Use is subject to Anthropic's Commercial Terms") | `anthropics/claude-code` (`mods/`) | Leggere per imparare. Non incorporare codice. Il fatto che il sorgente sia pubblico non lo rende riutilizzabile. |
| Apache-2.0 | `anthropics/claude-code-playground`, `anthropics/claude-plugins-official` (plugin code-modernization), `jagreehal/autotel`, `Charlie0113-T/claude-agent-flow` | Riutilizzabile con avviso di licenza, indicazione delle modifiche e `NOTICE` se presente; concessione di brevetto. |
| MIT | La maggior parte (rabe, devtools, ctx-handoff, ultramod, skins, usage-guard, flightdeck, human-in-the-loop, ruflo, lcm, ...) | Riutilizzabile conservando avviso di copyright e testo della licenza. |
| Unlicense | `ruihe774/cc-micro-compaction` | Dominio pubblico di fatto. |
| CC0 | `karanb192/awesome-claude-code-mods` | Liste e dati liberamente riutilizzabili. |
| GPL-3.0 | `lperezmo/topic-filter-mod` | Il codice derivato deve essere rilasciato con la stessa licenza: evita di incorporarlo in progetti non GPL. |
| "Required Notice" in stile PolyForm / NOASSERTION | `alexgreensh/token-optimizer` | Leggi la licenza prima di qualsiasi riuso. |
| Nessun file LICENSE | `mahuebel/segmem`, `alexjacobs08/guided-mr`, `franciscocarloserra/claude-code-multiharness-delegation`, `disler/claude-code-hooks-*` (nei clone) | Per default tutti i diritti riservati: non riutilizzare codice. |

Cosa e sempre lecito: studiare l'architettura e rifarla con codice proprio; citare brevi estratti con attribuzione (le note EN limitano le citazioni a ~15 righe per repo); riusare idee, nomi di eventi e nomi di API della piattaforma (non sono dei repo).

Cosa NON riusare nemmeno con licenza permissiva senza cautela: segreti, token o URL dei servizi di terzi trovati nei repo; servizi esterni (jev-router interroga un servizio esterno) senza verificare privacy e condizioni.

---

## 9. Protocollo di lettura di un repo di mod

1. `README.md` e documenti di progettazione (`docs/architecture.md`, `AGENTS.md`, `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/API-COMPATIBILITY.md`): obiettivo, vincoli, limiti dichiarati.
2. `.claude-plugin/plugin.json` (nome, versione, `userConfig`, `types`, `dependencies`) e `hooks/hooks.json` (`modules`).
3. `claude plugin validate <clone>` sulla TUA build: elenco autorevole di `hooks:` e `calls:`, `gating hook with/without .catch`. Non eseguire mod di terzi oltre `validate` senza averne letto il sorgente.
4. Modulo di ingresso (`hooks/register.ts[x]`): quali eventi, quali matcher, quali `.catch`, dove nascono i verdetti.
5. Nucleo puro e contratto (`types/index.d.ts`): forma dello stato, nomi degli atomi.
6. Test (`tests/`): cosa e coperto, cosa no; test ostili; helper (`kit.ts`, `memoryState`, `test-world.ts`).
7. Registra in appunti propri: pattern, rischi, versione di Claude Code su cui l'autore ha provato; confronta con il `.d.ts` della tua build.
8. Scrivi codice originale; se importi qualcosa, rispetta la licenza (sezione 8).

---

## 10. Lacune e punti da verificare

- Ho letto codice solo in parte (moduli di ingresso, core, documenti); non ho eseguito nessuna mod di terzi: i giudizi di qualita sono su struttura, documentazione e test, non su esecuzioni. Per `diff`, skins, ultramod, ruflo-console, lcm, ContextSaver e autoresearch ho letto architettura, moduli di ingresso e hook scelti, non ogni file.
- `GitHub` REST API, ricerca codice e ricerca repository erano bloccate nella sessione di ricerca: la scoperta si e basata sulla pagina topic, sul catalogo scanner e su clone anonimi. La cifra di circa 396 repo della pagina topic e una lettura singola.
- `stanvx/flow-stack` (38 registrazioni di hook nel catalogo) e `TransmuteLabs/Catalyst` (41) non erano clonabili (privati, rinominati o rimossi): restano solo-scanner e non verificati. `markneonin/paneline` non e stato clonato. `you-should-know` non ha sorgente pubblico.
- Le misure degli autori (cache, fork, race su `$.store`) sono su build 2.1.270-2.1.295 e non sono state ripetute sulla 2.1.296.
- Le cifre di taglia sono mie (script del 2026-10-10) e differiscono di qualche percento da quelle della nota EN; per i repo "non misurati" non ho cifre.
- Il catalogo scanner e di terze parti; la crescita e quotidiana; la ri-lettura va datata.
- Il README del catalogo visto con WebFetch (31 mod, 2.1.272) contraddice il clone (2959 mod, 2026-10-09) e la pagina topic ha dato cifre diverse tra letture; `https://mods.aidojo.si/` non e stato aperto. Dettagli e fonti nel file 14, paragrafo 7.
- Per diverse schede della sezione 4 ho letto solo README e struttura; le descrizioni di quelle mod sono quelle dichiarate dai loro autori. Le affermazioni sui costi di `jev-router`, `sub-agent-compact`, `context-diet` sono dei README e non verificate.
- Le licenze sono quelle dei file LICENSE nei clone alla data; una modifica successiva non e rilevata.
- Nessuna prova su Windows di alcuna mod; l'unico report di compatibilita Windows trovato e `docs/API-COMPATIBILITY.md` di devtools (Windows 10, 2.1.294).

## 11. Riferimenti incrociati

- Pattern e pitfall che questi repo illustrano: [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md)
- Idee per mod complesse (che indicano i repo di partenza): [13_idee_per_mod_complesse.md](13_idee_per_mod_complesse.md)
- Bibliografia annotata e aggiornamento della KB: [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md)
- Architettura generale delle mod: [01_panoramica_architettura.md](01_panoramica_architettura.md)
- Manifest, `userConfig`, `dependencies`: [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md)
- Eventi e catena middleware (tier, `next.to`, `.catch`): [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md)
- API `$`: [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md)
- UI e rendering: [05_ui_rendering.md](05_ui_rendering.md)
- Stato, store, contratti e noun: [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md)
- Test, validazione, debug: [07_test_validazione_debug.md](07_test_validazione_debug.md)
- Sicurezza e governance (Pluto, sec-default): [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md)
- Packaging, distribuzione, Windows: [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)
- Changelog e compatibilita: [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md)
- Esempi in questa KB: `../esempi/01-policy-guard/` (sec-default, usage-guard, devtools), `../esempi/02-flightdeck/` (rabe, flightdeck), `../esempi/03-tools-agents-broker/` (ruflo model-tools, human-in-the-loop), `../esempi/04-prompt-orchestrator/` (ctx-handoff, harness-scope), `../esempi/05-noun-platform/` (telemetry, skins, autotel), `../esempi/base/` (struttura minima)
