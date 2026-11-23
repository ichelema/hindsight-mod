# where-am-i — community

Categoria: **Sintesi di obiettivo e stato lavoro**. Complessità relativa: **media**.

## Analisi tecnica

Produce una vista compatta di obiettivo, attività e attese. Esempio di correlazione turn/prompt e aggiornamento leggibile. Le sintesi AI non sono stato autoritativo del task; conservarle come projection e controllare fallback e stale generation.

## Materiale incluso

Sorgente: [esempi/community/mods/where-am-i](../../esempi/community/mods/where-am-i/). Versione manifest: 0.1.4; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/where-am-i --strict --json
claude plugin test ./esempi/community/mods/where-am-i
claude --plugin-dir ./esempi/community/mods/where-am-i
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/where-am-i/hooks/register.tsx) | `command.run`, `prompt.submit`, `session.start`, `tool.call`, `turn.complete`, `ui.render` | `command.register`, `model.complete`, `session.messages`, `state.get`, `ui.resolve` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [where-am-i.test.tsx](../../esempi/community/mods/where-am-i/tests/where-am-i.test.tsx): 6 test literal rilevati.
  - `draws the recap above what was already there`
  - `leaves out next while the next-steps mod shows it`
  - `a call another mod makes does not change now; one Claude makes does`
  - `/recap answers with a summary`
  - `labels tool calls in plain words`
  - `reads the JSON and drops em dashes`
