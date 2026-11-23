# mission-control — community

Categoria: **Osservabilità multi-agent e mappa del codice**. Complessità relativa: **alta**.

## Analisi tecnica

Registra spawn, tool call e outcome; mantiene agenti background tra turni. La UI separa agent tree e code map. Lo snapshot limita tool nodes e file, usa atom e protegge dalle risposte AI tardive con turn generation. La code view usa Chrome headless con path macOS e immagini terminali; non è portabile automaticamente. Una richiesta Haiku sintetizza cambiamenti. Studiare cap, tree/map e tests; parametrizzare Chrome e isolare output temporanei prima di estendere.

## Materiale incluso

Sorgente: [esempi/community/mods/mission-control](../../esempi/community/mods/mission-control/). Versione manifest: 0.1.2; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

5 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/mission-control --strict --json
claude plugin test ./esempi/community/mods/mission-control
claude --plugin-dir ./esempi/community/mods/mission-control
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/mission-control/hooks/register.tsx) | `agent.spawn`, `command.run`, `session.start`, `tool.call`, `turn.complete`, `turn.start`, `ui.render` | `clock.after`, `clock.every`, `command.register`, `env.get`, `fs.exists`, `fs.read`, `fs.write`, `model.complete`, `process.run`, `ui.close`, `ui.open`, `ui.panes`, `ui.resolve` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [mission-control.test.tsx](../../esempi/community/mods/mission-control/tests/mission-control.test.tsx): 7 test literal rilevati.
  - `bug fixes from the demo video`
  - `review fixes: the cap keeps main, a turn ending closes stuck calls, no Chrome says so`
  - `a background agent still running keeps its open calls when main ends`
  - `labels tool calls by family`
  - `the who tree nests agents and folds runs of one tool family`
  - `the code map finds imports, columns and draws an SVG`
  - `a turn fills the tree, the band sums it up, and /mission code draws the map`
