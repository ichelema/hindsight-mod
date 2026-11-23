# glance — community

Categoria: **Aggregator di sorgenti esterne**. Complessità relativa: **alta**.

## Analisi tecnica

Combina gh e connettori Calendar/Linear/Slack con refresh periodico e band adattiva. Le sorgenti mancanti restano disabilitate; gli ultimi dati diventano stale quando una sorgente fallisce. Buon pattern di fan-in e projection compatta. Non assumere gli stessi tool names nel proprio account; rigenerare tipi MCP e controllare privacy e traffico.

## Materiale incluso

Sorgente: [esempi/community/mods/glance](../../esempi/community/mods/glance/). Versione manifest: 0.1.0; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

4 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/glance --strict --json
claude plugin test ./esempi/community/mods/glance
claude --plugin-dir ./esempi/community/mods/glance
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/glance/hooks/register.tsx) | `command.run`, `session.start`, `ui.render` | `clock.every`, `clock.now`, `command.register`, `mcp.call`, `process.run`, `ui.resolve` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [glance.test.tsx](../../esempi/community/mods/glance/tests/glance.test.tsx): 17 test literal rilevati.
  - `draws the most urgent item from each source on one line`
  - `a narrow terminal shrinks Slack first and keeps the meeting`
  - `the countdown moves each minute without fetching again`
  - `fetches again after 5 minutes`
  - `a failing source is left out, and the others still show`
  - `a source that stops answering keeps its last items, dimmed`
  - `nothing to show hides the line`
  - `/glance refreshes and lists everything`
  - `meetings skip all-day, finished and declined events`
  - `a long block running now does not hide the next meeting`
  - `a meeting in progress says until when`
  - `PRs rank reviews, then failing CI (drafts last), then changes requested`
  - `Slack text drops emoji codes and keeps the first line`
  - `Slack markup reads as text, and the user id comes from the profile`
  - `DMs and mentions merge newest first, each once`
