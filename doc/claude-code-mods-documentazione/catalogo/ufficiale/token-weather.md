# token-weather — ufficiale

Categoria: **Usage contesto e render minimale**. Complessità relativa: **bassa-media**.

## Analisi tecnica

Sample ufficiale più piccolo. Legge context tokens/window/percent da session.usage dopo i main turns e mostra trend di 12 letture. Non chiama modelli. Soglie meteorologiche e auto-compact percentage non coincidono necessariamente. Storico perso al reload. Il sorgente è un ottimo punto di partenza per capire eventi e UI, ma per una mod complessa usarlo solo come componente osservativo.

## Materiale incluso

Sorgente: [esempi/ufficiali-playground/token-weather](../../esempi/ufficiali-playground/token-weather/). Versione manifest: 0.1.0; commit `569c5283d9a0a7ee7938df85bb32e4f48cbb8c86`; fonte R01.

1 file codice; 0 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/ufficiali-playground/token-weather --strict --json
claude plugin test ./esempi/ufficiali-playground/token-weather
claude --plugin-dir ./esempi/ufficiali-playground/token-weather
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [token-weather.mjs](../../esempi/ufficiali-playground/token-weather/hooks/token-weather.mjs) | `session.start`, `turn.complete`, `ui.render` | `noun.method`, `session.usage`, `ui.invalidate`, `ui.resolve` |

## Dati reali e projection grafica

Token Weather ufficiale legge session.usage e usa context.tokens/window/percent dopo un main turn. I token corrispondono all’input della risposta, inclusi cache write/read, non soltanto ai token non cached. Il sample non chiede un breakdown e non chiama un modello per disegnare il meteo.

Le soglie sono: meno di 25% Clear, 25–49% Cloudy, 50–74% Showers, 75–89% Storm e da 90% Compact soon. Sono soglie della demo. L’indicatore native “context used” può usare il punto di auto-compaction, inferiore alla finestra completa: percentuali diverse non provano necessariamente un errore.

Il sample mostra dodici turni e delta dell’ultimo. Le barre sono relative al valore massimo dello storico, mentre la percentuale è assoluta. Con una finestra molto grande il meteo può restare Clear a lungo: non riscalare la semantica senza dirlo.

## Hook e lifetime

session.start prende la lettura iniziale; turn.complete ignora agentId dei subagent e aggiorna la lettura main; ui.render di AbovePrompt disegna testo e blocchi. Prima che una risposta riporti usage la lettura può essere zero. Lo storico si resetta al reload.

La demo è terminal-oriented e usa simboli di larghezza semplice. L’idea originale proponeva Svg, ma la prova terminale ha portato a usare text blocks. Questo è un buon esempio di partire dalle capabilities effettive invece di assumere la stessa pipeline grafica su tutte le surface.

## Uso in una mod complessa

Usarlo come modulo di osservabilità; non inferire costo da percentuale di contesto. Lo usage della sessione e un ledger AI di chiamate extra hanno finalità diverse. Se una mod effettua proprie model calls, contarle separatamente e mostrare fonti dei contatori.

La variante community aggiunge countdown cache e tests relativi al TTL. Un countdown è una stima temporale; cache_read_input_tokens è una misura della risposta. Tenerli distinti nella UI e nelle decisioni automatiche. Un gateway o un prefisso mutato possono invalidare la cache anche se il countdown non è zero.

Per estendere il sample: buffer limitato, reset consapevole, state dichiarato, composizione con next tree, fallback testuale e niente polling token-count costoso a ogni redraw.
