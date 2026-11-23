# openai-balance — community

Categoria: **HTTP, credenziali e budget display**. Complessità relativa: **media-alta**.

## Analisi tecnica

Visualizza saldo/usage da un servizio esterno con configurazione e tests. È una mod community, non una integrazione ufficiale OpenAI o Anthropic. Studiare handling dei body/status e redazione segreti. Verificare endpoint e permessi corrente prima di adattarla; non assumere che un balance sia il costo dell’attuale sessione.

## Materiale incluso

Sorgente: [esempi/community/mods/openai-balance](../../esempi/community/mods/openai-balance/). Versione manifest: 0.1.1; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/openai-balance --strict --json
claude plugin test ./esempi/community/mods/openai-balance
claude --plugin-dir ./esempi/community/mods/openai-balance
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/openai-balance/hooks/register.tsx) | `command.run`, `session.start`, `turn.complete`, `ui.render` | `clock.every`, `clock.now`, `http.fetch`, `process.run`, `store.get`, `store.set`, `ui.resolve` |

## Configurazione dichiarata dal manifest

I nomi e i valori sono tecnici e restano invariati. Descrizione completa nel manifest upstream; dati relativi a questo commit.

| Opzione | Tipo | Default | Sensitive | Valori enumerati |
|---|---|---|---|---|
| `adminKey` | `string` | `""` | sì | `[]` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [openai-balance.test.tsx](../../esempi/community/mods/openai-balance/tests/openai-balance.test.tsx): 10 test literal rilevati.
  - `asks for a balance until one is set, then subtracts only new spend`
  - `names where the money mostly went when that is not the last call`
  - `adds up each model\`
  - `turns red and says so when the balance is low`
  - `refuses an amount that is not a plain positive number`
  - `reads the key from OPENAI_ADMIN_KEY when Keychain has none`
  - `says when there is no key, and sends nothing`
  - `a refused key (401 or 403) is named, not hidden`
  - `a first refresh that fails says so instead of showing $0.00`
  - `an outage keeps the last numbers, marked offline`
