# rulebook-guard — community

Categoria: **Policy su scrittura e comandi**. Complessità relativa: **alta**.

## Analisi tecnica

Riscrive output testuali selezionati e pone domande per git/amend, formattazione e dati personali. Regole in codice, non motore generale di policy. Buon esempio di adapter differenti per Write/Edit/Bash e tool MCP. La presenza di guard non prova completezza su tutti i tool. Estendere con policy esplicita, failure mode e tests contro quoting e falsi positivi.

## Materiale incluso

Sorgente: [esempi/community/mods/rulebook-guard](../../esempi/community/mods/rulebook-guard/). Versione manifest: 0.1.2; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

2 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/rulebook-guard --strict --json
claude plugin test ./esempi/community/mods/rulebook-guard
claude --plugin-dir ./esempi/community/mods/rulebook-guard
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.ts](../../esempi/community/mods/rulebook-guard/hooks/register.ts) | `tool.call` | `env.get`, `fs.exists`, `process.run`, `ui.ask`, `ui.toast` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [rulebook-guard.test.ts](../../esempi/community/mods/rulebook-guard/tests/rulebook-guard.test.ts): 9 test literal rilevati.
  - `helpers`
  - `em dashes in a markdown write become commas; code is left alone`
  - `em dashes in a commit message and a Slack post are rewritten`
  - `--amend is blocked unless allowed`
  - `--amend is caught with git options in between`
  - `text that only mentions --amend is not held`
  - `a push with unformatted Python asks first, and Allow once lets it through`
  - `a formatted push goes straight through`
  - `an email going into notes asks first`
