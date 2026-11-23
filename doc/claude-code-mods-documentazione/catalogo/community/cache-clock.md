# cache-clock — community

Categoria: **Status line e configurazione**. Complessità relativa: **media**.

## Analisi tecnica

Integra dati cache disponibili nella status line. Non è soltanto una normale Pane mod: studiare setup, interazione con configurazione precedente e tests. Non sovrascrivere la status line esistente senza preservare il contratto di ritorno/rollback. Utile per capire la composizione di estensioni diverse.

## Materiale incluso

Sorgente: [esempi/community/mods/cache-clock](../../esempi/community/mods/cache-clock/). Versione manifest: 0.1.0; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

5 file codice; 2 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/cache-clock --strict --json
claude plugin test ./esempi/community/mods/cache-clock
claude --plugin-dir ./esempi/community/mods/cache-clock
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.ts](../../esempi/community/mods/cache-clock/hooks/register.ts) | `command.run`, `session.start` | `command.register`, `env.get`, `fs.exists`, `fs.read`, `fs.write`, `process.run`, `session.root`, `session.version`, `settings.read` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [render.test.ts](../../esempi/community/mods/cache-clock/tests/render.test.ts): 10 test literal rilevati.
  - `shows nothing before prompt_cache appears`
  - `shows nothing when the provider reports no caching`
  - `warm: green, bar, time left, hit ratio and misses`
  - `a full cache fills the bar`
  - `about to expire: yellow under 20% of the lifetime, seconds under a minute`
  - `just above 20% stays green`
  - `cold: red, with the tokens the next message re-caches, rounded to k`
  - `cold once expires_at passes, even if warm was true when the input was built`
  - `cold adds the miss cause only when there is one`
  - `skips fields an older Claude Code does not send`
- [setup.test.ts](../../esempi/community/mods/cache-clock/tests/setup.test.ts): 15 test literal rilevati.
  - `wraps an existing status line and keeps its other keys`
  - `remove puts the original status line back exactly`
  - `with no status line, the cache line becomes it, and remove takes it out`
  - `creates the user settings file when there is none`
  - `keeps a shorter refresh interval`
  - `a project`
  - `leaves a managed status line alone`
  - `running setup twice keeps the original saved`
  - `remove leaves a status line changed since setup`
  - `invalid settings JSON is left as it is`
  - `warns about an old Claude Code and a missing node`
  - `status says whether it is on`
  - `setups in the user settings and in a project each keep their own original`
  - `a session started in a subfolder writes the project root`
  - `quotes a config path for the shell`
