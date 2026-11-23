# snake — community

Categoria: **Client animato e dominio puro**. Complessità relativa: **media-alta**.

## Analisi tecnica

Gioco con logica di stato, timer e UI Client; include test delle regole e degli adapter. È utile per event/input/render loop, pur senza valore di orchestrazione. Il Client non dispone direttamente della mods API; usare message bridge validato. Le animazioni non devono assumere redraw rate costante.

## Materiale incluso

Sorgente: [esempi/community/mods/snake](../../esempi/community/mods/snake/). Versione manifest: 0.2.3; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

6 file codice; 2 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/snake --strict --json
claude plugin test ./esempi/community/mods/snake
claude --plugin-dir ./esempi/community/mods/snake
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/snake/hooks/register.tsx) | `command.run`, `session.start`, `turn.complete`, `turn.start`, `ui.message`, `ui.render` | `command.register`, `store.get`, `store.set`, `ui.close`, `ui.open`, `ui.resolve` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [mod.test.tsx](../../esempi/community/mods/snake/tests/mod.test.tsx): 6 test literal rilevati.
  - `opt-in: nothing opens until /snake, and /snake stop turns it off`
  - `a bare /snake toggles, and /snake on keeps it on`
  - `turned on mid-turn it plays right away; off, the spinner is untouched`
  - `plays while Claude works and pauses when it is done`
  - `a score from the game raises and saves the best`
  - `the spinner shows the score only while playing`
- [snake.test.ts](../../esempi/community/mods/snake/tests/snake.test.ts): 5 test literal rilevati.
  - `moves one cell per step`
  - `eating grows by one, scores, and moves the food`
  - `a wall resets the game`
  - `hitting itself resets the game`
  - `a 180° turn is ignored`
