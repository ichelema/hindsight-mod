# usage-meter — community

Categoria: **Quota, rate limit e UI**. Complessità relativa: **media**.

## Analisi tecnica

Mostra usage/rate limit per la sessione. Studiare parsing di dati unavailable, reset timing e band composition. Un valore assente non significa quota infinita. Confermare la shape session.usage sulla build locale.

## Materiale incluso

Sorgente: [esempi/community/mods/usage-meter](../../esempi/community/mods/usage-meter/). Versione manifest: 0.1.0; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/usage-meter --strict --json
claude plugin test ./esempi/community/mods/usage-meter
claude --plugin-dir ./esempi/community/mods/usage-meter
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/usage-meter/hooks/register.tsx) | `session.measure`, `session.start`, `ui.render` | `clock.every`, `clock.now`, `session.usage`, `ui.resolve`, `ui.toast` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [usage-meter.test.ts](../../esempi/community/mods/usage-meter/tests/usage-meter.test.ts): 9 test literal rilevati.
  - `helpers: bars, colors and countdowns`
  - `colors follow the thresholds and the countdown ticks`
  - `one toast per window per reset period past 90%`
  - `a window with no reset time warns again only after it drops under 90%`
  - `a window past its reset time hides until a fresh reading; spend over 100% stays red`
  - `yields the band to a survey`
  - `no subscription: only the cost`
  - `nothing to show: the line hides`
  - `narrow terminals drop the 7d part first, then the cost`
