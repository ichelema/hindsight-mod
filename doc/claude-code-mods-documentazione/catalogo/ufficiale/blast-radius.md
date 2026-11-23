# blast-radius — ufficiale

Categoria: **Hold, preview e consenso su Bash**. Complessità relativa: **alta**.

## Analisi tecnica

Due implementazioni nell’archivio: ufficiale e community. La community aggiunge timeoutSeconds, headless cancellation e stato reactive. Verificare le differenze nel sorgente invece di trasferire automaticamente le note di una versione all’altra. Studiare queue e decision association. Non è un parser shell completo né un sandbox; preview può essere incompleta e processi di status possono caricare codice.

## Materiale incluso

Sorgente: [esempi/ufficiali-playground/blast-radius](../../esempi/ufficiali-playground/blast-radius/). Versione manifest: 0.1.0; commit `569c5283d9a0a7ee7938df85bb32e4f48cbb8c86`; fonte R01.

1 file codice; 0 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/ufficiali-playground/blast-radius --strict --json
claude plugin test ./esempi/ufficiali-playground/blast-radius
claude --plugin-dir ./esempi/ufficiali-playground/blast-radius
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [blast-radius.mjs](../../esempi/ufficiali-playground/blast-radius/hooks/blast-radius.mjs) | `tool.call`, `ui.render` | `clock.now`, `noun.method`, `process.run`, `session.cwd`, `ui.close`, `ui.invalidate`, `ui.open`, `ui.resolve`, `ui.toast` |

## Flusso di esecuzione del sample ufficiale

Il modulo classifica il comando Bash. Per input non riconosciuto lascia proseguire next. Per un input rischioso aspetta che il precedente hold si liberi, poi cattura un oggetto `mine` che lega comando, report e decisione. Il claim non ha un await fra controllo e assegnazione; è un dettaglio importante della coda locale.

La preview usa la cwd di sessione, modificata dai segmenti riconosciuti come cd, pushd/popd e git -C. È una simulazione parziale della shell, non un interprete. Un cd dentro subshell ha ambito locale nella logica del classifier. Il report viene ottenuto con argv passato a process.run: i path non vengono concatenati per creare una nuova shell command.

Il modulo apre il pane e verifica isPlaced. Se il pane non è disponibile prova a disegnare nella band. Durante l’attesa controlla next.signal e deadline di dieci minuti; aspetta con un processo sleep breve, perché una promise privata conterebbe contro il budget proprio dell’hook. È un workaround del sample, non il pattern da generalizzare quando ui.ask soddisfa il bisogno.

Alla fine chiude il proprio pane prima di rilasciare held, per evitare di chiudere il pane della prossima operation. Cancel, timeout, interruzione o errore producono deny; soltanto Proceed chiama next, e i permission check ordinari continuano a esistere.

## Preview per tipo di comando

| Famiglia | Fonte di evidenza | Limite |
|---|---|---|
| rm ricorsivo/force | find per lista/conteggio, du -k per spazio | Duplicati e filename con newline alterano i contatori |
| reset hard | status porcelain e diff shortstat | Stato può cambiare dopo preview |
| checkout/restore | File modificati non staged | Solo spellings riconosciute |
| clean | git clean -n con flags | Il dry-run dipende dai flags |
| force push | Commit remote non inclusi in HEAD | Remote tracking dell’ultimo fetch |
| migration | Status command del framework | Può eseguire import/codice del progetto |

Il report visualizza una lista limitata. Proceed esegue **tutta** la linea originale: misurare il primo segmento rischioso non documenta gli altri segmenti.

## Limiti da incorporare nel progetto

Non copre eval, script chiamati, alias, xargs rm, find -delete e molte forme di wrapper/command substitution. Un pattern può anche riconoscere testo che la shell non esegue, come una commit message. I falsi positivi non dimostrano copertura dei falsi negativi.

Le note upstream distinguono prove live precedenti dalle correzioni coperte soltanto con stand-in Node. Force push e migrations non sono stati eseguiti nella prova live descritta. Non convertire questa evidenza in un claim di compatibilità completa.

Una band condivisa può nascondere i pulsanti se un’altra mod la sostituisce. Non basare un guard obbligatorio sulla visibilità della band; usare un dialog gestito e failure policy esplicita. Una queue locale non impedisce che un’altra sessione modifichi i file nel frattempo.

Per una mod avanzata riusare correlazione operation/decision, cleanup ordering e argv discipline; sostituire il parsing shell euristico se serve enforcement forte. Il sample è una safety net, non un permission system.
