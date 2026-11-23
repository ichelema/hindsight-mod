# switchboard — community

Categoria: **Model routing e costo per subagent**. Complessità relativa: **alta**.

## Analisi tecnica

Intercetta agent.spawn, preserva model choice esplicita e tratta fork/teammate diversamente. Un classificatore opzionale sceglie un tier; fallback mantiene baseline. UI e ledger associano usage e costi al singolo agente. Provider, modelli e prezzi nel codice sono scelte community e non specifiche Anthropic. Le label inviate possono contenere dati sensibili. Studiare route.ts, confidence threshold, timeout e stub HTTP.

## Materiale incluso

Sorgente: [esempi/community/mods/switchboard](../../esempi/community/mods/switchboard/). Versione manifest: 0.3.1; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

4 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/switchboard --strict --json
claude plugin test ./esempi/community/mods/switchboard
claude --plugin-dir ./esempi/community/mods/switchboard
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/switchboard/hooks/register.tsx) | `agent.spawn`, `command.run`, `session.start`, `turn.complete`, `ui.render` | `clock.every`, `clock.sleep`, `command.register`, `env.get`, `ui.close`, `ui.open`, `ui.resolve` |

## Configurazione dichiarata dal manifest

I nomi e i valori sono tecnici e restano invariati. Descrizione completa nel manifest upstream; dati relativi a questo commit.

| Opzione | Tipo | Default | Sensitive | Valori enumerati |
|---|---|---|---|---|
| `mode` | `string` | `"auto"` | no | `["auto", "suggest"]` |
| `picker` | `string` | `"off"` | no | `["off", "openai", "jev"]` |
| `models` | `string` | `"haiku-sonnet-opus"` | no | `["haiku-sonnet-opus", "sonnet-opus-fable"]` |
| `style` | `string` | `"saver"` | no | `["saver", "quality"]` |
| `respectNamed` | `boolean` | `true` | no | `[]` |
| `jevApiKey` | `string` | `""` | sì | `[]` |
| `gatewayApiKey` | `string` | `""` | sì | `[]` |
| `gatewayZeroRetention` | `boolean` | `false` | no | `[]` |
| `openaiApiKey` | `string` | `""` | sì | `[]` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [switchboard.test.tsx](../../esempi/community/mods/switchboard/tests/switchboard.test.tsx): 13 test literal rilevati.
  - `requests, answers, prices and labels`
  - `picker openai switches an unnamed spawn and counts its cost once per turn`
  - `a named model is kept and nothing is sent`
  - `with keep-named off, a named model is routed too`
  - `picker off sends nothing and changes nothing`
  - `a picker that fails leaves the model alone and says why`
  - `the sonnet-opus-fable ladder never offers haiku`
  - `suggest mode and forks leave the model alone`
  - `teammates and agents with their own model are not switched`
  - `with only a gateway key, Jev is asked through Vercel AI Gateway, from TypeSafe only`
  - `gateway zero retention is sent only when turned on, and a /config key wins`
  - `a picker with no key says so`
  - `a pick under 50% is shown but not applied`
