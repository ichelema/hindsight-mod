# review-watch — community

Categoria: **Monitoring processi di code review**. Complessità relativa: **alta**.

## Analisi tecnica

Osserva codex review e agenti di review, elapsed time, output e finding count. Richiede ps/tail su OS compatibile. Gestisce anche output rediretto e task background. Se non può leggere il risultato non deve interpretarlo come zero finding. Studiare lifecycle, timeout, process discovery e tests prima di generalizzare ad altri CLI.

## Materiale incluso

Sorgente: [esempi/community/mods/review-watch](../../esempi/community/mods/review-watch/). Versione manifest: 0.1.0; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/review-watch --strict --json
claude plugin test ./esempi/community/mods/review-watch
claude --plugin-dir ./esempi/community/mods/review-watch
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/review-watch/hooks/register.tsx) | `agent.spawn`, `session.start`, `tool.call`, `turn.complete`, `ui.render` | `agent.list`, `clock.every`, `env.get`, `process.run`, `ui.resolve`, `ui.toast` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [review-watch.test.tsx](../../esempi/community/mods/review-watch/tests/review-watch.test.tsx): 6 test literal rilevati.
  - `helpers`
  - `a background codex review shows live, then toasts its findings when its process ends`
  - `a codex review without a model on its command line uses the Codex config`
  - `tracks a review subagent and ignores other subagents`
  - `a review that ends twice (the call returns and a poll sees it gone) toasts once`
  - `other commands pass straight through`
