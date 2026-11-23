# agent-radar — community

Categoria: **Drill-down agenti e messaggi**. Complessità relativa: **media-alta**.

## Analisi tecnica

Pane e band con lista agenti, selezione e lettura delle conversazioni. Utile per ownership agentId e UI navigation. Il modello agent status e la disponibilità dei messaggi devono essere confermati sulla build target. Testare agent scomparso, messaggi non disponibili e update mentre la selezione resta aperta.

## Materiale incluso

Sorgente: [esempi/community/mods/agent-radar](../../esempi/community/mods/agent-radar/). Versione manifest: 0.1.2; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/agent-radar --strict --json
claude plugin test ./esempi/community/mods/agent-radar
claude --plugin-dir ./esempi/community/mods/agent-radar
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/agent-radar/hooks/register.tsx) | `agent.spawn`, `command.run`, `session.start`, `tool.call`, `turn.complete`, `ui.render` | `agent.list`, `clock.every`, `command.register`, `session.messages`, `ui.close`, `ui.open`, `ui.resolve`, `ui.toast` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [agent-radar.test.tsx](../../esempi/community/mods/agent-radar/tests/agent-radar.test.tsx): 2 test literal rilevati.
  - `helpers`
  - `a spawned agent shows in the pane, opens to its messages, and toasts when done`
