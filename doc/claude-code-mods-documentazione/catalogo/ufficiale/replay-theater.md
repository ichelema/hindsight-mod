# replay-theater — ufficiale

Categoria: **Timeline e review delle edit**. Complessità relativa: **media-alta**.

## Analisi tecnica

Registra tool edit e permette navigazione di una timeline. Confrontare la versione ufficiale e la community per rendering/state/tests. L’ufficiale registra anche tentativi che possono poi fallire o essere negati: separare intento da successo se la timeline diventa audit. La memoria è limitata e il diff non è una transaction log completa.

## Materiale incluso

Sorgente: [esempi/ufficiali-playground/replay-theater](../../esempi/ufficiali-playground/replay-theater/). Versione manifest: 0.1.0; commit `569c5283d9a0a7ee7938df85bb32e4f48cbb8c86`; fonte R01.

1 file codice; 0 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/ufficiali-playground/replay-theater --strict --json
claude plugin test ./esempi/ufficiali-playground/replay-theater
claude --plugin-dir ./esempi/ufficiali-playground/replay-theater
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [replay-theater.mjs](../../esempi/ufficiali-playground/replay-theater/hooks/replay-theater.mjs) | `command.run`, `session.start`, `tool.call`, `turn.complete`, `turn.start`, `ui.close`, `ui.render` | `clock.sleep`, `command.register`, `fs.exists`, `fs.read`, `session.cwd`, `ui.close`, `ui.invalidate`, `ui.open`, `ui.resolve` |

## Flusso di esecuzione del sample ufficiale

Replay Theater osserva Edit, Write e MultiEdit. Conserva before/after e tool name e lascia proseguire l’evento. Il main turn delimita la timeline; i turn dei subagent vengono trattati separatamente ma le loro edit possono essere incluse nel replay main. Alla fine mostra un hint: non apre obbligatoriamente il pane senza richiesta.

Il comando `/replay` è registrato da session.start; Prev/Next/Close muovono la selezione. L’UI usa conteggi aggiunte/rimozioni e diff compatto, con una riga di contesto e un massimo di dodici righe mostrate per step. Le celle numerate danno una projection della sequenza.

Per Write legge il vecchio file prima dell’operazione. Per file grandi oltre 400 righe la demo usa una rappresentazione tutta removed/tutta added anziché line matching completo. Per Edit confronta old_string/new_string, non l’intero file, e non ricostruisce i line number originali.

Il focus è una risorsa: quando un pulsante della band apre il pane, il sample nasconde la band e introduce una breve attesa prima di chiedere il focus. Questo comportamento non è un contratto universale; testarlo sugli host target.

## Differenza fondamentale fra replay e audit

La registrazione avviene quando il tool viene chiamato. Un’edit poi negata o fallita compare comunque nel replay ufficiale. Di conseguenza un record è un tentativo, non una prova che il filesystem abbia raggiunto quella versione.

Per un audit avanzato registrare `attempt`, `decision`, `outcome` e `observedAfter` come campi distinti. Se non si può verificare il file, outcome deve restare unknown invece di inventare un successo. Conservare un identificatore della tool operation, non solo il path. Non permettere che una completion vecchia alteri il nuovo replay.

La timeline vive in memoria: restart o reload la perdono. Il sample mantiene il replay precedente quando un turno non fa edit; questo è una scelta UX, non una garanzia persistente. Per storia lunga servono retention, limiti byte e schema esplicito.

## Copertura upstream e adattamenti

Il README descrive una prova live di rename in tre file con cinque edit e Write di un nuovo file. MultiEdit non era nel CLI usato per la prova e il ramo relativo è dichiarato non testato. Il fallback alla band è implementato ma upstream segnala che le larghezze provate hanno comunque collocato il pane.

Per una mod complessa aggiungere tests per deny/isError, Write di binari o file grandi, filename speciale, subagent sovrapposti, turn abort, clear/resume, state migration e diff truncation. Non estendere questo replay a rollback automatico senza verificare precondizioni e conflitti.

Confrontare la versione community: usa il test kit e contratti di stato presenti nel pacchetto. I due source trees hanno lo stesso nome plugin ma non sono versioni intercambiabili della stessa distribuzione.
