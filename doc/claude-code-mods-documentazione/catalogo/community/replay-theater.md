# replay-theater — community

Categoria: **Timeline e review delle edit**. Complessità relativa: **media-alta**.

## Analisi tecnica

Registra tool edit e permette navigazione di una timeline. Confrontare la versione ufficiale e la community per rendering/state/tests. L’ufficiale registra anche tentativi che possono poi fallire o essere negati: separare intento da successo se la timeline diventa audit. La memoria è limitata e il diff non è una transaction log completa.

## Materiale incluso

Sorgente: [esempi/community/mods/replay-theater](../../esempi/community/mods/replay-theater/). Versione manifest: 0.1.3; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/replay-theater --strict --json
claude plugin test ./esempi/community/mods/replay-theater
claude --plugin-dir ./esempi/community/mods/replay-theater
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/replay-theater/hooks/register.tsx) | `command.run`, `session.start`, `tool.call`, `turn.complete`, `turn.start`, `ui.render` | `command.register`, `fs.read`, `ui.close`, `ui.open`, `ui.resolve`, `ui.status`, `ui.toast` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [replay-theater.test.tsx](../../esempi/community/mods/replay-theater/tests/replay-theater.test.tsx): 3 test literal rilevati.
  - `records a turn of edits and steps through them`
  - `toasts once per session, then keeps a count on the status line for the last turn`
  - `says so when there is nothing to replay`
