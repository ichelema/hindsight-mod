# browser-lanes — community

Categoria: **Scheduler e ownership browser**. Complessità relativa: **alta**.

## Analisi tecnica

Serializza accessi browser tra subagent e propone recovery da browser occupato. Richiede Playwright MCP configurato con isolated. Studiare timeout, attesa, teardown e identificazione dei processi. Non confondere serializzazione in una sessione con locking distribuito. La cleanup può chiudere browser: leggere codice e tests prima di usarla. Per una mod complessa spostare ownership in un’autorità esplicita della risorsa.

## Materiale incluso

Sorgente: [esempi/community/mods/browser-lanes](../../esempi/community/mods/browser-lanes/). Versione manifest: 0.1.2; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

4 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/browser-lanes --strict --json
claude plugin test ./esempi/community/mods/browser-lanes
claude --plugin-dir ./esempi/community/mods/browser-lanes
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/browser-lanes/hooks/register.tsx) | `agent.spawn`, `command.run`, `session.end`, `session.start`, `tool.call`, `turn.complete`, `ui.render` | `command.register`, `process.run`, `session.cwd`, `session.id`, `store.get`, `store.set`, `ui.ask`, `ui.resolve`, `ui.toast` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [browser-lanes.test.tsx](../../esempi/community/mods/browser-lanes/tests/browser-lanes.test.tsx): 10 test literal rilevati.
  - `helpers`
  - `screenshots are named by who took them; the band shows the driver`
  - `closing the browser frees the lane`
  - `another session that just used the browser gets a warning`
  - `attachment: ours, blocked by another Claude, ready, none`
  - `/browser explains`
  - `cleaner: self-heal on `
  - `/browser clean closes the other sessions browsers`
  - `a pid that is no longer a Playwright Chrome is not killed`
  - `other tools pass straight through`
