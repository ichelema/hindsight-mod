# context-bar — community

Categoria: **Breakdown contesto e composizione band**. Complessità relativa: **media**.

## Analisi tecnica

Legge breakdown del contesto per categorie e compaction buffer e disegna una barra. Refresh su main turns e compaction, scelta persistente di visibilità. Non equiparare stima locale a costo fatturato. Confrontare con Token Weather ufficiale, che legge uso globale invece di categorie.

## Materiale incluso

Sorgente: [esempi/community/mods/context-bar](../../esempi/community/mods/context-bar/). Versione manifest: 0.1.1; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/context-bar --strict --json
claude plugin test ./esempi/community/mods/context-bar
claude --plugin-dir ./esempi/community/mods/context-bar
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/context-bar/hooks/register.tsx) | `command.run`, `session.compact`, `session.start`, `turn.complete`, `ui.render` | `command.register`, `session.usage`, `store.get`, `store.set`, `ui.resolve` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [context-bar.test.tsx](../../esempi/community/mods/context-bar/tests/context-bar.test.tsx): 6 test literal rilevati.
  - `helpers`
  - `draws the bar and legend above the prompt from a summary breakdown`
  - `refreshes after a main turn, not after a subagent turn`
  - `refreshes after a compaction`
  - `/context-bar hides and shows it, and remembers the choice`
  - `a session that hid it starts hidden`
