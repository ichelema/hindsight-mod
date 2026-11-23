# token-weather — community

Categoria: **Usage trend e cache countdown**. Complessità relativa: **media**.

## Analisi tecnica

La community estende la demo con stima countdown cache e configurazione TTL. Leggere tests cache-ttl/cache-countdown; stima temporale e cache hit API sono dati diversi. Il sample ufficiale conserva storico solo di modulo e si concentra sui token contesto.

## Materiale incluso

Sorgente: [esempi/community/mods/token-weather](../../esempi/community/mods/token-weather/). Versione manifest: 0.2.1; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

5 file codice; 3 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/token-weather --strict --json
claude plugin test ./esempi/community/mods/token-weather
claude --plugin-dir ./esempi/community/mods/token-weather
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/token-weather/hooks/register.tsx) | `session.end`, `session.start`, `turn.complete`, `turn.step`, `ui.render` | `clock.after`, `clock.now`, `env.get`, `fs.read`, `fs.stat`, `process.run`, `session.id`, `session.root`, `session.usage`, `settings.read`, `store.get`, `store.set`, `ui.invalidate`, `ui.resolve` |

## Configurazione dichiarata dal manifest

I nomi e i valori sono tecnici e restano invariati. Descrizione completa nel manifest upstream; dati relativi a questo commit.

| Opzione | Tipo | Default | Sensitive | Valori enumerati |
|---|---|---|---|---|
| `cacheTtl` | `string` | `"auto"` | no | `["auto", "5m", "1h"]` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [cache-countdown.test.ts](../../esempi/community/mods/token-weather/tests/cache-countdown.test.ts): 9 test literal rilevati.
  - `is hidden before the first request`
  - `starts after a request, counts down, turns yellow, then cold`
  - `ticks every second only under two minutes`
  - `resets on every main-thread request, not on a subagent request`
  - `restarts on a tool-use stop, not on a request that got no response`
  - `/clear hides the countdown until the next request`
  - `respects cacheTtl 1h`
  - `drops the cache part first on a narrow line`
  - `steps aside when cache-clock shows the cache on the status line`
- [cache-ttl-detect.test.ts](../../esempi/community/mods/token-weather/tests/cache-ttl-detect.test.ts): 12 test literal rilevati.
  - `falls back to 5m before anything is detected`
  - `picks 1h from a response that wrote 1h cache tokens`
  - `picks 5m from a response that wrote only 5m tokens`
  - `keeps the last value on a pure cache hit, and ignores subagent lines`
  - `a new session starts from the last detected value`
  - `detection moves a running countdown onto the new lifetime`
  - `reads only the end of a large transcript`
  - `remembers a detection for the next session`
  - `finds the transcript under CLAUDE_CONFIG_DIR`
  - `keeps the last value when the transcript cannot be found`
  - `an explicit 5m setting overrides detection`
  - `an explicit 1h setting overrides detection`
- [token-weather.test.ts](../../esempi/community/mods/token-weather/tests/token-weather.test.ts): 2 test literal rilevati.
  - `the band follows the context window`
  - `yields the band to a survey`
