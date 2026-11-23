# vault-consumer

Cache con TTL dei risultati degli strumenti di sola lettura (`Grep`, `Glob`, `WebFetch` per default) sopra il noun `$.vault` di `vault-provider`. Parte della piattaforma descritta nel README della cartella superiore.

## Contratto con il provider

- `plugin.json` elenca `{ "name": "vault-provider", "version": "^0.1.0" }` sotto `dependencies`: il consumer sta SOPRA il provider nella catena degli eventi e il motore ne posa il contratto in `.claude-plugin/types/vault-provider/index.d.ts`.
- Il consumer accetta la major `1` di `VaultInfo.apiVersion`. All'avvio (su `session.start` o alla prima chiamata di strumento) chiama `$.vault.info()` dentro `try/catch`: noun assente, provider che rifiuta, o altra major disattivano la cache senza toccare gli strumenti. Non controlla mai il noun come valore (il validatore lo vieta).
- Usa solo `info`, `configure`, `get`, `set`, `delete`. Il suo namespace è `toolcache` (configurato a 200 voci, 256 KiB, `onFull: 'evict'`); il nome è parte del contratto con eventuali policy (per esempio una lista di namespace ammessi).
- Il contratto di questo plugin (`types/index.d.ts`) dichiara solo lo stato di sessione `vault-consumer.stats` (`ToolCacheStats`), leggibile da qualunque mod con `$.state.get({ plugin: 'vault-consumer', key: 'stats' })`.

## Come lavora

1. L'impronta di una chiamata è `strumento + cwd + input canonico` (campi ordinati, senza la busta del motore). La chiave nel vault è `<scope>/<hash>` con scope `fs`, `net` o `mcp`; la voce conserva l'input canonico per riconoscere una collisione.
2. Hit: risponde `{ result, context: [nota con l'età] }` e lo strumento non gira. Miss: lascia correre la catena e salva SOLO se il core dichiara `isReadOnly`, il risultato sta in `maxResultBytes` e non è un errore, usando `ifVersion` = versione vista (una voce scritta nel frattempo da una chiamata identica non viene sovrascritta).
3. Uno strumento non di sola lettura (`Edit`, `Write`, una `Bash` che scrive) invalida: `fs/` per i file, `fs/` e `mcp/` per i server MCP, nulla per la rete (scade per TTL). Un contatore di epoca impedisce di salvare o servire un risultato letto prima di una scrittura.
4. Dopo tre errori consecutivi della stessa operazione, o appena la cache non è più affidabile (invalidazione fallita, `namespace-limit`, `unsupported-schema`), un interruttore la spegne per la sessione. Il `.catch` dell'hook `tool.call` esegue comunque lo strumento.

## Esempi d'uso

```
/toolcache            stato, modalita', provider rilevato, contatori
/toolcache clear      svuota il namespace toolcache
/toolcache reset      svuota, azzera i contatori, riapre l'interruttore e rifa' la prova del provider
```

Per misurare senza rischi prima di attivare la cache: impostare `mode` a `observe` (non risponde mai, conta `wouldHit` e `stale`). Per aggiungere strumenti MCP di sola lettura: `cacheTools` = `Grep,Glob,WebFetch,mcp__docs__*`; entrano in cache solo se il core li dichiara di sola lettura. `Read` è escluso di proposito (vedi il README superiore).

## Opzioni (`userConfig`)

`mode` (`cache`|`observe`|`off`, default `cache`), `ttlSeconds` (120), `cacheTools` (`Grep,Glob,WebFetch`), `maxResultBytes` (32768), `annotate` (`true`).

## Struttura e prove

`hooks/register.ts` è l'adattatore (unico file con `$`); `hooks/core/` è puro: `cache.ts` (decisioni), `fingerprint.ts`, `tools.ts`, `entry.ts`, `compat.ts` (stato del provider), `breaker.ts`, `stats.ts`, `options.ts`. I test usano un provider finto in memoria (`tests/fixtures/fake-provider.ts`) e mod "vicine" (`policies.ts`). Dalla cartella: `claude plugin validate .`, `claude plugin test .` (68 test), `tsc -p tsconfig.tests.json` (richiede sia i tipi di `claude-code` sia il contratto del provider, vedi il README superiore).
