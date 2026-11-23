# session-saver — community

Categoria: **Persistenza, resume e sintesi AI**. Complessità relativa: **alta**.

## Analisi tecnica

Comando park, naming e resume note con reactive state e store per sessionId. Distingue prompt digitati da notifiche/automazioni e genera sintesi limitate. Il workflow è associato a unpause. Studiare classic.SessionStart, deduplicazione toast, fallback quando il modello non risponde e tests dell’origine. Una nota di ripresa non è una checkpoint transazionale della repository.

## Materiale incluso

Sorgente: [esempi/community/mods/session-saver](../../esempi/community/mods/session-saver/). Versione manifest: 0.1.2; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/session-saver --strict --json
claude plugin test ./esempi/community/mods/session-saver
claude --plugin-dir ./esempi/community/mods/session-saver
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/session-saver/hooks/register.tsx) | `classic.SessionStart`, `command.run`, `prompt.submit`, `session.start`, `turn.complete`, `ui.render` | `command.register`, `model.complete`, `process.run`, `session.id`, `session.messages`, `session.turns`, `store.get`, `store.set`, `ui.resolve`, `ui.toast` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [session-saver.test.tsx](../../esempi/community/mods/session-saver/tests/session-saver.test.tsx): 7 test literal rilevati.
  - `helpers`
  - `names an untitled session through unpause after the second turn`
  - `leaves a named session alone`
  - `loading into a session that already has messages shows the parked note once`
  - `a task notification after a typed prompt leaves the typed one as `
  - `a notification before anything typed saves no `
  - `/park saves a summary, and a resume shows it until you type`
