# reels — community

Categoria: **Client interattivo, browser e media**. Complessità relativa: **alta**.

## Analisi tecnica

UI multimediale con browser esterno e login workflow. Utile per studiare Client, input, frame/render lifecycle e process cleanup. Dipendenze e OS sono specifici della demo; non prenderlo come API standard media. Per una mod complessa isolare la parte privilegiata dal client UI e validare messaggi in entrata.

## Materiale incluso

Sorgente: [esempi/community/mods/reels](../../esempi/community/mods/reels/). Versione manifest: 0.1.3; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

4 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/reels --strict --json
claude plugin test ./esempi/community/mods/reels
claude --plugin-dir ./esempi/community/mods/reels
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [reels.cjs](../../esempi/community/mods/reels/helper/reels.cjs) | `Page.screencastFrame`, `SIGINT`, `SIGTERM`, `close`, `load` |  |
| [register.tsx](../../esempi/community/mods/reels/hooks/register.tsx) | `command.run`, `session.end`, `session.start`, `turn.complete`, `turn.start`, `ui.render` | `command.register`, `env.get`, `fs.exists`, `http.fetch`, `process.spawn`, `ui.blit`, `ui.close`, `ui.log`, `ui.open`, `ui.resolve` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [reels.test.tsx](../../esempi/community/mods/reels/tests/reels.test.tsx): 3 test literal rilevati.
  - `/reels without Playwright says how to install it, and starts nothing`
  - `nothing starts on its own: a turn without /reels spawns no helper`
  - `/reels starts the helper, draws the frame, and follows the turns`
