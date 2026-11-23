# next-steps — community

Categoria: **Follow-up e model request**. Complessità relativa: **media**.

## Analisi tecnica

Genera possibili passi successivi e li mostra nella UI. Utile per budget delle chiamate, JSON parsing e interaction design. Non trasformare un suggerimento in autorizzazione a eseguire una modifica. Leggere gli event matcher nell’indice per capire quando una richiesta viene realmente inviata.

## Materiale incluso

Sorgente: [esempi/community/mods/next-steps](../../esempi/community/mods/next-steps/). Versione manifest: 0.1.1; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/next-steps --strict --json
claude plugin test ./esempi/community/mods/next-steps
claude --plugin-dir ./esempi/community/mods/next-steps
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/next-steps/hooks/register.tsx) | `prompt.edit`, `prompt.submit`, `turn.complete`, `turn.start`, `ui.render` | `agent.list`, `model.complete`, `session.messages`, `ui.resolve` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [next-steps.test.ts](../../esempi/community/mods/next-steps/tests/next-steps.test.ts): 16 test literal rilevati.
  - `shows the suggestions after a turn, above what was already there`
  - `one per row when the band is narrow`
  - `ignores a result that arrives after a newer turn started`
  - `a digit in an empty prompt drafts that suggestion`
  - `a digit in a prompt with text types as usual`
  - `a pasted digit lands as text`
  - `ignores a result that arrives after a prompt was sent`
  - `skips subagent turns`
  - `a digit with no suggestion for it types as usual`
  - `0 dismisses the list and types nothing`
  - `a submitted prompt clears the list`
  - `hidden, with no model call, after a trivial turn`
  - `hidden when the model has nothing to suggest`
  - `tells where-am-i only while the list shows`
  - `waits while background agents still run`
