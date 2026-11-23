# vault-provider

Aggiunge il noun `$.vault` a Claude Code 2.1.296: key-value store a namespace, con TTL, quote per namespace, versioni compare-and-swap (CAS) e schema versionato, costruito sopra `$.store`. Fa parte della piattaforma descritta nel README della cartella superiore (architettura, ordine di esecuzione, policy, verifica).

## Contratto

Il contratto è `types/index.d.ts` (indicato in `plugin.json` come `types`): file autosufficiente, tipi con prefisso `Vault`, versione del contratto `1.0.0` (`VaultInfo.apiVersion`; la major cambia se un metodo cambia forma, la minor aggiunge). Un consumer che elenca `vault-provider` sotto `dependencies` lo riceve in `.claude-plugin/types/vault-provider/index.d.ts`.

Regole del contratto:

- ogni metodo prende UN solo argomento oggetto ed è l'evento `vault.<metodo>`: altre mod possono osservarlo, riscriverlo, rifiutarlo con `{ deny }` (la promessa del chiamante si rifiuta) o rispondere con `{ value }`;
- i valori sono JSON e tornano come `JSON.parse(JSON.stringify(valore))`;
- errori di programmazione (nome non valido, TTL non intero, valore non serializzabile, `key` e `prefix` insieme) rifiutano la promessa; esiti attesi (conflitto, quota, valore troppo grande, limite di namespace, schema non supportato) sono risultati tipizzati con `reason`;
- `VaultBusyError`: troppi scrittori concorrenti sullo stesso documento, il chiamante può riprovare.

## API del noun

| Metodo | Argomento | Risultato |
| :- | :- | :- |
| `info` | - | `apiVersion`, `schema`, `now`, `limits`, numero di namespace |
| `configure` | `namespace`, e facoltativi `maxEntries`, `maxBytes`, `maxValueBytes`, `defaultTtlSeconds`, `onFull` | `isConfigured: true` con `created`, `config`, `clamped` (campi ridotti ai tetti), oppure `false` con `reason` |
| `get` | `namespace`, `key` | `{ isFound: true, value, version, expiresAt }` o `{ isFound: false, version: 0 }` |
| `set` | `namespace`, `key`, `value`, `ttlSeconds?`, `ifVersion?` | `{ isSet: true, version, expiresAt, evicted }` o `{ isSet: false, reason, version, message }` |
| `delete` | `namespace` e UNO tra `key` (con `ifVersion?`) e `prefix` | `{ removed }`, con `reason: 'conflict'` e `version` se `ifVersion` non coincide |
| `keys` | `namespace`, `prefix?`, `limit?` (default 100, massimo 1000) | `{ keys, isTruncated }`, ordinate |
| `purge` | `scope: 'expired' \| 'all'`, `namespace?` | `removedEntries`, `removedNamespaces`, `freedBytes` |
| `stats` | `namespace?` | contratto, tetti, per namespace salute (`ok`, `legacy`, `recovered`, `unsupported`), byte, scadute, contatori persistiti e di sessione |

Semantica da ricordare: una voce scaduta è assente e ha versione `0`; `ifVersion: 0` significa "solo se assente"; le versioni crescono per namespace e non si riusano finché il namespace esiste (`purge` con scope `all` lo rimuove e il contatore riparte); le scadute si tolgono alla scrittura successiva; il nome del namespace è `[a-z0-9][a-z0-9._-]{0,47}`; la chiave è una stringa non vuota, senza caratteri di controllo, fino a 256 byte UTF-8.

## Esempi d'uso (in un hook di un'altra mod che dipende dal provider)

```ts
// creazione esclusiva, poi aggiornamento con CAS
const created = await $.vault.set({ namespace: 'cache', key: 'k', value: { n: 1 }, ttlSeconds: 60, ifVersion: 0 })
if (created.isSet) {
  const next = await $.vault.set({ namespace: 'cache', key: 'k', value: { n: 2 }, ifVersion: created.version })
  if (!next.isSet && next.reason === 'conflict') {
    // un altro scrittore ha cambiato la chiave: next.version e' la versione viva
  }
}

// un namespace-cache che espelle i piu' vecchi invece di rifiutare
await $.vault.configure({ namespace: 'cache', maxEntries: 200, onFull: 'evict' })

// la chiamata puo' essere rifiutata da una policy: la promessa si rifiuta con il motivo
try {
  await $.vault.purge({ scope: 'all' })
} catch (error) {
  // "<chiamante>: $.vault.purge: purge all e' vietato dalla policy"
}
```

## Comando

`/vault stats [namespace]` mostra namespace, quote, contatori e i chiamanti di questa sessione. `/vault purge [expired] [namespace]` toglie le scadute; `/vault purge all [namespace] --yes` svuota e rimuove (senza `--yes` non fa nulla). Il comando passa da `$.vault`, quindi una policy su `vault.purge` lo governa.

## Opzioni (`userConfig`)

`defaultTtlSeconds` (600), `maxTtlSeconds` (86400), `maxNamespaces` (8), `maxEntries` (500), `maxBytes` (262144), `maxValueBytes` (65536), `onFull` (`reject`|`evict`). Tabella completa nel README superiore.

## Struttura e prove

`hooks/register.ts` è l'unico file che tocca `$` (adattatore); `hooks/core/` è puro: `ops.ts` (transizioni), `schema.ts` (migrazioni v1 a v2), `engine.ts` (lettura, trasformazione, scrittura con `rev` e coda), `limits.ts`, `names.ts`, `command.ts`. Dalla cartella: `claude plugin validate .`, `claude plugin test .` (60 test), `tsc -p tsconfig.tests.json` (richiede i tipi, vedi il README superiore). Concorrenza tra processi non atomica: vedi i limiti nel README superiore.
