# prayer-times — community

Categoria: **HTTP, timezone e refresh**. Complessità relativa: **media**.

## Analisi tecnica

Integra un feed temporale e disegna countdown. Buon esempio di timezone/rollover e polling. È meno pertinente all’orchestrazione ma utile per scheduler e configurazione. Testare DST, offline, data stale e localizzazione; l’orario locale della sessione non è necessariamente quello del servizio.

## Materiale incluso

Sorgente: [esempi/community/mods/prayer-times](../../esempi/community/mods/prayer-times/). Versione manifest: 0.1.3; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/prayer-times --strict --json
claude plugin test ./esempi/community/mods/prayer-times
claude --plugin-dir ./esempi/community/mods/prayer-times
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/prayer-times/hooks/register.tsx) | `command.run`, `session.start`, `ui.render` | `clock.every`, `clock.now`, `command.register`, `ui.resolve`, `ui.toast` |

## Configurazione dichiarata dal manifest

I nomi e i valori sono tecnici e restano invariati. Descrizione completa nel manifest upstream; dati relativi a questo commit.

| Opzione | Tipo | Default | Sensitive | Valori enumerati |
|---|---|---|---|---|
| `latitude` | `number` | `null` | no | `[]` |
| `longitude` | `number` | `null` | no | `[]` |
| `method` | `string` | `"karachi"` | no | `["karachi", "mwl", "isna", "egypt", "makkah"]` |
| `asr` | `string` | `"hanafi"` | no | `["hanafi", "standard"]` |
| `highLatitude` | `string` | `"angle"` | no | `["angle", "seventh", "middle"]` |
| `adjust` | `string` | `""` | no | `[]` |
| `makruhMinutes` | `number` | `15` | no | `[]` |
| `zawalMinutes` | `number` | `5` | no | `[]` |
| `warnMinutes` | `number` | `15` | no | `[]` |
| `toasts` | `boolean` | `true` | no | `[]` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [prayer-times.test.tsx](../../esempi/community/mods/prayer-times/tests/prayer-times.test.tsx): 18 test literal rilevati.
  - `matches published times: London, Karachi convention, Hanafi Asr`
  - `matches published times: London, Muslim World League`
  - `matches published times: Makkah, Umm al-Qura, standard Asr`
  - `far north in summer: Fajr and Isha from a share of the night`
  - `helpers`
  - `in a prayer: its name, the time left, then the next prayer`
  - `the time left: green, yellow under 20 minutes, red under 5`
  - `the deadline warning: at N minutes left, once per prayer, off at 0`
  - `zawal: no prayer, a countdown, then Dhuhr`
  - `between sunrise and Dhuhr: Dhuhr is next, and when zawal starts`
  - `the last minutes before sunset are makruh, and Asr still shows its time left`
  - `after midnight, Isha runs until Fajr`
  - `adjusting Dhuhr moves its start, not zawal`
  - `polar day: no sunrise or sunset, so it estimates from latitude 65° and says so`
  - `every day of the year shows the wall-clock times of that day\`
