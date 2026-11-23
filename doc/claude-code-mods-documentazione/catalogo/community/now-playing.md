# now-playing — community

Categoria: **Integrazione esterna con stato live**. Complessità relativa: **alta**.

## Analisi tecnica

Integrazione Spotify con playback, lyrics e pane. Esempio di polling, configurazione e UI multi-view. Richiede setup/account esterno e non è eseguito da questo dossier. Non estrarre credenziali o inviare richieste solo perché il codice è incluso. Utile come pattern di lifecycle degli adapter e degradazione su dato mancante.

## Materiale incluso

Sorgente: [esempi/community/mods/now-playing](../../esempi/community/mods/now-playing/). Versione manifest: 0.1.0; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/now-playing --strict --json
claude plugin test ./esempi/community/mods/now-playing
claude --plugin-dir ./esempi/community/mods/now-playing
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/now-playing/hooks/register.tsx) | `command.run`, `session.end`, `session.start`, `ui.render` | `clock.every`, `clock.now`, `clock.sleep`, `command.register`, `process.run`, `ui.resolve` |

## Configurazione dichiarata dal manifest

I nomi e i valori sono tecnici e restano invariati. Descrizione completa nel manifest upstream; dati relativi a questo commit.

| Opzione | Tipo | Default | Sensitive | Valori enumerati |
|---|---|---|---|---|
| `lyrics` | `boolean` | `true` | no | `[]` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [now-playing.test.tsx](../../esempi/community/mods/now-playing/tests/now-playing.test.tsx): 8 test literal rilevati.
  - `helpers`
  - `draws the track, progress and lyric line, and fetches lyrics once`
  - `paused dims, and no lyrics are drawn`
  - `Spotify closed: no line, no osascript, and /music never starts it`
  - `the ⏮ ⏸ ⏭ buttons and /music control Spotify`
  - `Spotify quits between polls: a button press clears the line`
  - `off macOS: no command, nothing runs, no line`
  - `lyrics off: nothing is fetched`
