# flightdeck

Cruscotto di osservabilità della sessione di Claude Code, scritto come mod (modulo di hook TypeScript dentro un plugin). Registra ogni chiamata a uno strumento, ogni turno, ogni sotto-agente e ogni passo del modello in un buffer ad anello, calcola p50/p95, tasso d'errore e throughput, e li mostra in un pannello (`/flightdeck`) e in una banda di una riga sopra il prompt.

Versione di riferimento: Claude Code 2.1.296, verifica del 2026-10-10 (Linux). Non è stata provata su Windows.

## Cosa dimostra

| Pattern | Dove |
| --- | --- |
| Adattatore unico che vede `$`; nucleo puro e viste pure | `hooks/register.tsx` (adattatore), `hooks/core/*` (dati -> dati), `hooks/views/*` (costruttori + modello -> elementi) |
| Stato di sessione versionato con `atom` / `read` / `update` (retry con `ifVersion`) | `register.tsx` (4 atomi), contratto in `types/index.d.ts` |
| Valori derivati con `derive` (percentili ricalcolati solo se cambia una sorgente) | `register.tsx` (`paneNumbers`, `bandNumbers`), `core/compute.ts` |
| Buffer ad anello con contatori che non escono mai e id monotoni | `core/ring.ts` |
| Statistiche: nearest-rank p50/p95, secchi del throughput, classifica | `core/stats.ts` |
| Hook di osservazione che passano sempre da `next(e)` con `.catch` | `register.tsx` (`tool.call`, `turn.*`, `agent.spawn`, `turn.step`) |
| Hook in streaming (generatore asincrono con `yield*`) che osserva senza alterare | `register.tsx` (`turn.step`) |
| Pane responsive con un ramo per superficie, tipizzato da `e.surface` | `views/pane.tsx`, `core/layout.ts` |
| Grafico per superficie: Raster (terminale), Svg (desktop), sparkline di testo (vscode, mobile e modo compatto) | `core/chart.ts`, `views/parts.tsx` |
| Wrapper del band `AbovePrompt` che preserva `below`, cede al sondaggio e rispetta `bodyColumns` | `views/band.tsx`, `register.tsx` |
| Timer `$.clock.every` che pubblica "adesso" nello stato, perché il disegno non può chiamare il clock | `register.tsx` (`tick`) |
| Conferma in due tempi per un'azione distruttiva (arma, poi conferma entro 5 s) | `register.tsx` (`clear`), `core/model.ts` |
| Esportazione JSON con `$.fs.write`, percorso normalizzato per Windows e rifiuto di sovrascrivere file altrui | `core/path.ts`, `core/snapshot.ts`, `register.tsx` (`exportSnapshot`) |
| Preferenze persistenti in `$.store`, validate in lettura | `core/filter.ts` (`sanitizeView`), `register.tsx` (`patchPrefs`) |
| Idempotenza a `session.start` e dopo `/clear`, `/resume`, fork (`classic.SessionStart`) | `register.tsx` (`initState`) |
| Testo non fidato ripulito dai caratteri di controllo prima di entrare nell'albero | `core/format.ts` (`cleanText`) |
| Test con il kit: montaggio per superficie, pressioni, clock finto, limiti del motore | `tests/*.test.ts`, `tests/support.ts` |

## Architettura

```
 eventi del motore                 nucleo puro               stato              viste pure            disegno
 -----------------                 -----------               -----              ----------            -------
 tool.call (before/after next) --\
 turn.start / turn.complete -----+--> describe, ring  --update--> $.state.flightdeck.ring
 agent.spawn --------------------+     (appendEntry,              .live
 turn.step (stream, yield*) -----/      startLive/endLive)         .view   <-- azioni (Button/Select/Input)
 clock.every  --tick--> meta.now, orfani, conferma                 .meta       via chiusure su $ (mai nel disegno)
 command.run /flightdeck ---> parseCommand -> apri/chiudi/export
                                                                      |
                                              read() iscrive il disegno ai cambi di stato
                                                                      v
   ui.render Pane  (requestId flightdeck) --> paneStats (derive) + layoutFor + visibleEntries
                                              --> switch (e.surface):
                                                  terminal -> Raster + Select + Input
                                                  desktop  -> Svg    + Select + Input
                                                  vscode   -> sparkline + Select + Input
                                                  mobile   -> sparkline + Button che girano
   ui.render AbovePrompt --> await next(e) = below; bandStats --> riga di KPI + sparkline + Button
```

Regola portante: solo `register.tsx` tocca `$`. Il validatore statico accetta `$` solo come argomento di funzioni di primo livello dello stesso file; il resto non lo vede mai e quindi non può fare I/O per costruzione. I render hook leggono con `read` e non scrivono né chiamano `$.clock`: "adesso" arriva da `meta.now`, scritto dal timer.

## Eventi e API `$` usati

Eventi: `session.start`, `classic.SessionStart` (filtrato su `clear|resume|fork`), `session.end`, `tool.call`, `turn.start`, `turn.complete`, `agent.spawn`, `turn.step`, `command.run` (comando `flightdeck`), `ui.render` per `Pane` (`requestId: flightdeck`) e `AbovePrompt`.

API `$` (come elencate da `claude plugin validate`): `$.clock.now`, `$.clock.every`, `$.command.register`, `$.fs.exists`, `$.fs.read`, `$.fs.stat`, `$.fs.write`, `$.session.cwd`, `$.session.surface`, `$.state.get`, `$.state.set`, `$.store.get`, `$.store.set`, `$.ui.open`, `$.ui.close`, `$.ui.panes`, `$.ui.resolve`, `$.ui.toast`, `$.ui.log`. In più `atom`, `derive`, `read`, `update` da `claude-code`.

Comando `/flightdeck`: senza argomenti apre o chiude il pannello; `open`, `close`, `export [file]`, `window <1|5|15|60|all>`, `clear`, `status`, `help`.

Tasti del pannello: `k` tipo, `o` esito, `p` pausa/riprendi, `w` finestra, `e` esporta, `c` svuota (due pressioni), `q` chiudi, `x` chiudi dettaglio; il tasto `f` sulla banda apre il pannello.

## Configurazione (userConfig)

| Chiave | Tipo, predefinito | Effetto |
| --- | --- | --- |
| `exportPath` | stringa, `.claude/flightdeck/snapshot-{stamp}.json` | Dove scrive `/flightdeck export`. Relativo alla cartella di lavoro o assoluto (`C:\dati\fd.json` oppure `C:/dati/fd.json`); `{stamp}` = AAAAMMGG-OOMMSS in UTC; aggiunge `.json` se manca. |
| `ringSize` | numero, 300 (50-1000) | Voci della timeline tenute in memoria; i contatori complessivi non escono mai. |
| `refreshSeconds` | numero, 2 (1-30) | Periodo del timer. Il minimo di 1 s tiene il ridisegno ben sotto il tetto di 10/s. |
| `detail` | `none` / `summary` / `full`, `summary` | `summary` registra solo programma di Bash, nome file, host; `full` registra argomenti troncati (possono contenere segreti e finiscono nello snapshot). |
| `showBand` | booleano, true | Banda sopra il prompt. |
| `trackSteps` | booleano, true | Registra i passi del modello (`turn.step`), solo osservazione. |
| `exportOnEnd` | booleano, false | Scrive lo snapshot a `session.end` (1,5 s in tutto). |

## Come provarla su Windows

1. Copia o clona la cartella, per esempio in `C:\percorso\esempi\02-flightdeck`.
2. Avvia Claude Code con il plugin caricato da cartella:

   ```
   claude --plugin-dir C:\percorso\esempi\02-flightdeck
   ```

3. Lavora normalmente (qualche comando Bash, una lettura di file): la banda sopra il prompt compare dopo la prima chiamata. Digita `/flightdeck` per aprire il pannello (`/flightdeck export C:\dati\fd.json` per lo snapshot).
4. Se il terminale è troppo stretto il pannello resta "in attesa" e il comando lo dice: allarga la finestra e ripeti `/flightdeck`.
5. Dopo aver modificato un file della mod il ricaricamento a caldo rilancia `session.start`: lo stato resta, il timer viene ricreato.

Non lanciare `claude` senza `--plugin-dir` aspettandoti la mod: il plugin non è installato globalmente.

## Test e verifica

Esito ottenuto il 2026-10-10 su Claude Code 2.1.296 (Linux), nella cartella del plugin:

- `claude plugin validate .`: "Validation passed". Hook rilevati: `session.start`, `classic.SessionStart{source=clear|resume|fork}`, `session.end`, `tool.call`, `turn.start`, `turn.complete`, `agent.spawn`, `turn.step`, `command.run{command=flightdeck}`, `ui.render` (Pane e AbovePrompt). Stato: letture e scritture di `flightdeck.ring|live|view|meta`, tutte dichiarate in `types/index.d.ts`.
- `claude plugin test .`: 104 pass, 0 fail, 5 file (erano 103: è stato aggiunto il test "disegno puro").
- `tsc -p tsconfig.tests.json`: nessun errore (exit 0).

Controlli dei vincoli reali, e come sono coperti:

| Vincolo | Verifica |
| --- | --- |
| Nessun I/O né scrittura di stato nei render hook | Letto il codice (il disegno usa solo `read`, `$.ui.resolve`, chiusure); test "disegno puro": montaggio e ridisegno di Pane e banda su 4 superfici senza `state.set`, scritture, toast, store, pannelli. |
| Redraw 10/s (30/s per pannello e banda) | Il timer scrive al più ogni `refreshSeconds` >= 1 s e solo se c'è chi lo vede (pannello aperto, righe in corso, conferma da scadere); test del timer. Gli eventi in raffica sono ripiegati dal motore. Il tetto reale non è stato misurato. |
| Profondità 32 e 100.000 caratteri | `layoutFor` limita le righe (`LIMITS.treeChars`); test con buffer pieno e pannello 200x200 su 4 superfici: profondità 5, circa 12.000 caratteri contando figli, etichette dei Button e testi alternativi (il misuratore di `tests/support.ts` ora li conta, prima li ignorava). |
| `.catch` sui gating hook | `tool.call`, `agent.spawn`, `command.run` e `classic.SessionStart` hanno `.catch` (il validatore li elenca "with .catch"). Scelta voluta: flightdeck non nega mai nulla, quindi il `.catch` è fail-open (`next(e)`, replay-safe: se `next` era già stato chiamato restituisce il suo risultato senza rieseguire lo strumento). Chi estende la mod con un hook che nega deve usare `next.called ? next(e) : { deny: ... }`. |
| Hot reload | Verità in `$.state` (sopravvive); in variabile di modulo solo l'handle del timer, ricreato da `session.start` (idempotente, test dedicato); righe "in corso" orfane ripulite dopo 10 minuti (test). |
| Fallback per superficie | `switch (e.surface)` esaustivo e tipizzato; test per terminal, desktop, vscode, mobile (grafico, filtri, banda). |

## Limiti noti e punti non verificati

- Il kit di test descrive l'albero consegnato alla superficie, non i pixel: il paint reale (Raster nel terminale, Svg su desktop) e la geometria su desktop, VS Code e mobile non sono osservabili e non sono stati osservati.
- Windows non è stato provato: i percorsi sono normalizzati e testati come stringhe (lettera di unità, barre rovesciate, nomi riservati, rete rifiutata), ma nessuna scrittura è avvenuta su un file system Windows.
- Le frequenze di ridisegno reali non sono state misurate; i limiti sono quelli documentati nei tipi del motore.
- Il filtro "tutti i tipi" calcola i KPI sulle sole chiamate agli strumenti: durate di turni e di strumenti non si mescolano.
- Con la banda visibile e il pannello chiuso, "adesso" avanza solo se c'è qualcosa in corso: la finestra scorrevole può restare ferma finché non arriva un evento.
- Se `e.surface` assumesse un valore futuro non previsto, lo `switch` non restituirebbe nulla e il motore disegnerebbe il suo Pane (hook saltato).
- `detail: full` può portare segreti nello snapshot.

## Rigenerare i tipi del motore

La cartella `.claude-plugin/types/` non fa parte dei sorgenti (le definizioni pesano circa 800 KB e dipendono dalla build). `tsconfig.json` e `tsconfig.tests.json` la includono, quindi serve per `tsc`. Per ricrearla, prendi il `claude-code.d.ts` distribuito con la build in uso (per la 2.1.296 sta nella cartella delle skill incluse, `.../bundled-skills/2.1.296/<hash>/plugin-authoring/types/claude-code.d.ts`) e copialo in `.claude-plugin/types/claude-code/index.d.ts`:

```
mkdir -p .claude-plugin/types/claude-code
cp <percorso>/plugin-authoring/types/claude-code.d.ts .claude-plugin/types/claude-code/index.d.ts
tsc -p tsconfig.tests.json
```

`claude plugin validate .` e `claude plugin test .` non ne hanno bisogno.

## Idee di estensione

- Soglie e avvisi: toast o `$.ui.notify` quando il p95 supera un limite o il tasso d'errore sale (con isteresi, per non ripetersi).
- Costi e token: aggregare `usage` per modello e mostrare un consuntivo per turno.
- Vista per sotto-agente: raggruppare le voci per `agent` e confrontare le durate.
- Heatmap o confronto tra sessioni leggendo gli snapshot già esportati (`schema: flightdeck/1`).
- Un componente `Client` per grafici animati su terminale e desktop (con il suo fallback per le altre superfici).
- Un secondo hook che nega (per esempio un tetto di chiamate per minuto), con `.catch` fail-closed e specchio dello stato.
