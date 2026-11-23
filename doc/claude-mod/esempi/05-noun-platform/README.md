# 05 - Piattaforma a noun: `vault-provider` e `vault-consumer`

Esempio di piattaforma a più mod per Claude Code 2.1.296 (verifiche del 2026-10-10, su Linux). Due mod indipendenti:

- `vault-provider` aggiunge il noun `$.vault`: key-value store a namespace con TTL, quote per namespace, versioni compare-and-swap (CAS) e migrazioni dello schema, costruito sopra `$.store`.
- `vault-consumer` dipende dal provider e lo usa in `tool.call` per mettere in cache i risultati degli strumenti di sola lettura (`Grep`, `Glob`, `WebFetch`), con degradazione se il provider manca o non risponde.

Nelle tabelle le etichette seguono la knowledge base: `[verificato]` = provato ora su questa build; `[non verificato]` = non provato; `[dedotto]` = ragionamento dai documenti.

## 1. Cosa dimostra

| Pattern | Dove |
| :- | :- |
| Noun custom aggiunto in `engine.create`, senza `.catch`, `$` ricevuto vuoto e risultato di `next(e)` esteso (post-ordine) | `vault-provider/hooks/register.ts` |
| Contratto del noun autosufficiente, tipi con prefisso `Vault`, `declare module 'claude-code'` in fondo | `vault-provider/types/index.d.ts` |
| Core puro senza `$` (porte `StorePort`, orologio, debug) e adattatore sottile che è l'unico a toccare `$` | `vault-provider/hooks/core/engine.ts`, `register.ts` |
| Esiti attesi come risultati tipizzati (`isSet: false` con `reason`), errori di programmazione come rigetto | `types/index.d.ts`, `core/names.ts`, `core/errors.ts` |
| CAS con `ifVersion` (0 = solo se assente), versioni mai riusate nel namespace | `core/ops.ts` (`write`, `erase`), `core/types.ts` (`seq`) |
| Un documento per namespace in `$.store`; `rev` per riconoscere un altro processo; retry limitato | `core/engine.ts` (`mutate`), `core/constants.ts` (`MAX_WRITE_ATTEMPTS`) |
| Coda di serializzazione dentro il processo | `core/engine.ts` (`serialized`) |
| Quote (voci, byte, valore), espulsione dei più vecchi o rifiuto, tetti dal `userConfig` | `core/ops.ts`, `core/limits.ts` |
| Schema versionato e migrazione v1 a v2, documento più nuovo mai sovrascritto, documento illeggibile ripristinato | `core/schema.ts` |
| Osservatore del noun (`vault.*`) con `next.origin.plugin` e comando che passa dal noun, così una policy governa anche `/vault purge` | `vault-provider/hooks/register.ts` |
| Policy di terze mod che si interpongono su `vault.*` (riscrivere, rifiutare, budget per chiamante) | `vault-provider/tests/fixtures/policies.ts`, `vault-consumer/tests/fixtures/policies.ts` |
| `dependencies` con intervallo di versione e contratto ricevuto in `.claude-plugin/types/vault-provider/` | `vault-consumer/.claude-plugin/plugin.json` |
| Sonda del provider a runtime senza controllare l'esistenza del noun (vietato dal validatore): `try/catch` attorno a `vault.info` e classificazione dell'errore | `vault-consumer/hooks/register.ts` (`probeProvider`), `core/compat.ts` |
| `tool.call` con `.catch` replay-safe: un guasto della cache non ferma mai uno strumento | `vault-consumer/hooks/register.ts` |
| Cache sicura: solo ciò che il core dichiara `isReadOnly`, impronta canonica con la cwd, invalidazione per scope, epoca contro le corse, CAS sulla scrittura | `vault-consumer/hooks/core/cache.ts`, `fingerprint.ts`, `tools.ts` |
| Interruttore (breaker) per serie di errori per operazione | `vault-consumer/hooks/core/breaker.ts` |
| Stato di sessione pubblicato in `$.state` con contratto, riletto dopo un hot reload | `vault-consumer/types/index.d.ts`, `core/stats.ts`, `register.ts` |
| Provider finto come plugin in linea e mod "vicine" (auditor, policy) nei test | `vault-consumer/tests/fixtures/fake-provider.ts`, `policies.ts` |
| Marketplace locale con due plugin a voce relativa | `.claude-plugin/marketplace.json` |

## 2. Architettura

```
 sessione Claude Code
 ====================

 ordine dei mod (il primo e' il piu' esterno nella catena di ogni evento)

   vault-consumer  --- dipende da --->  vault-provider
   (esterno: gira prima)                (interno: gira dopo)

 flusso di una chiamata  $.vault.set(...)  fatta dal consumer

   vault-consumer  (cache.ts)
        |   $.vault.set({ namespace:'toolcache', key, value, ttlSeconds, ifVersion })
        v
   [ mod di policy che dipendono dal provider ]   riscrivono, rifiutano ({ deny }) o rispondono ({ value })
        |            (vedono next.origin.plugin = 'vault-consumer'; non vedono le proprie chiamate)
        v
   vault-provider: hook  vault.*   (osserva: conta le chiamate per chiamante, poi next)
        |
        v
   pavimento = corpo del metodo scritto in engine.create  (core/engine.ts)
        |   coda di serializzazione -> legge ns:<nome> -> ops.write (pura) -> ricontrolla rev -> scrive
        v
   $.store.get / $.store.set   (file JSON del plugin, max 4 MiB in tutto, condiviso tra i processi)

 flusso di tool.call con la cache

   modello -> tool.call(Grep)
        v
   vault-consumer (tool.call, .catch -> next)
        |-- opzioni/breaker/provider pronti?  no -> next(e), lo strumento gira
        |-- impronta (strumento + cwd + input canonico) -> $.vault.get
        |-- hit e mode=cache -> { result, context:[nota con l'eta'] }   (il resto della catena NON gira)
        |-- miss -> next(e) -> se il core dichiara isReadOnly e sta nel limite -> $.vault.set(ifVersion = versione vista)
        |-- non di sola lettura (Edit, Bash che scrive) -> $.vault.delete({ prefix:'fs/' }) e epoca + 1
        v
   policy gestite, permessi, core  (sotto il consumer)
```

### Ordine di esecuzione e conseguenze

Il consumer elenca il provider sotto `dependencies`, quindi i suoi hook stanno SOPRA quelli del provider: nella catena di un evento il consumer gira prima, il provider dopo. Regola della KB (doc 06, ORD-1): `[doc ufficiale]` e verificata sulla build con un provider e un consumatore di prova; qui NON è stata riprovata in una sessione reale con queste due mod `[non verificato]`. Nel test kit l'ordine della lista `plugins` fa lo stesso lavoro, e i test del consumer usano `[fakeProvider, ...]` con il consumer come plugin sotto prova.

Conseguenze:

1. `$.vault` esiste già quando gira il primo hook del consumer: il noun è costruito nel passo `engine.create`, che precede tutti gli hook. Il fatto che il consumer giri "prima" non significa che veda un `$` senza il noun.
2. Il consumer non può dare per scontato che il provider risponda: una mod di policy sopra il provider può rifiutare `vault.info` o `vault.configure`, riscrivere la risposta di `vault.info`, oppure il provider può parlare un'altra major del contratto. Per questo la prova iniziale è un dato di prima classe.
3. Il provider non decide le regole in base all'ordine: valida da sé tutti gli argomenti (nome, TTL, valore) nel corpo del metodo. Le policy aggiungono controlli, non li sostituiscono.
4. L'hook `vault.*` del provider osserva soltanto e chiama `next`: vede le chiamate che arrivano fino a lui (quelle non rifiutate o sostituite da una policy sopra), quindi `/vault stats` elenca solo i chiamanti che hanno raggiunto il provider.
5. Una mod che agganci `vault.*` senza dichiarare `dependencies` verso il provider può finire sotto di lui, oppure non caricarsi affatto se il provider manca (doc 06, DEP-3, ORD-1). Ogni policy di terze parti dovrebbe dichiararle.

### Come il consumer sonda il provider

Il validatore vieta di controllare il noun come valore (`typeof $.vault`, `$.vault?.x`). La sonda è quindi una chiamata vera dentro `try/catch`, fatta una volta sola (`probeProvider`, condivisa da `ensureStarted`), su `session.start` oppure alla prima chiamata di strumento se la sessione è già avviata:

| Esito di `$.vault.info()` | Stato (`core/compat.ts`) | Effetto |
| :- | :- | :- |
| risponde con `apiVersion` 1.x.y | `ready` | si configura il namespace `toolcache` (200 voci, 256 KiB, `onFull: 'evict'`) e la cache lavora |
| `TypeError` che nomina `undefined` o `not an object` | `absent` | nessuna cache, gli strumenti girano, `/toolcache` lo spiega |
| `Error` normale (rifiuto di una policy, store guasto) | `unavailable` con il motivo | cache disattivata |
| risponde con un'altra major | `incompatible` | cache disattivata, nessuna chiamata oltre `info` |

`/toolcache reset` rifà la sonda. Con `mode: off` il consumer non chiama mai `$.vault`. Il ramo `absent` è coperto dai test con `plugins: []`; in una installazione reale il motore rifiuta di caricare il consumer se il provider non è installato (``Dependency "..." is not installed``, doc 06, 6.5 `[verificato]` in un caso analogo), quindi il ramo è raggiungibile solo se il noun manca per altre vie (provider trattenuto da un'amministrazione, disattivato a metà sessione) `[non verificato]`.

## 3. Eventi e API usati

| Mod | Eventi agganciati | API di `$` chiamate |
| :- | :- | :- |
| `vault-provider` | `engine.create` (senza `.catch`), `vault.*` (solo osservazione), `session.start`, `command.run{command=vault}` | `$.store.get/set/delete/keys`, `$.clock.now`, `$.ui.log` (debug), `$.command.register`, `$.vault.stats` e `$.vault.purge` dal comando |
| `vault-consumer` | `tool.call` (con `.catch`), `session.start`, `command.run{command=toolcache}` | `$.vault.info/configure/get/set/delete`, `$.state.get/set`, `$.clock.now`, `$.session.cwd`, `$.ui.log`, `$.command.register` |

Metodi del noun (contratto `1.0.0`): `info`, `configure`, `get`, `set`, `delete`, `keys`, `purge`, `stats`. Ognuno è l'evento `vault.<metodo>`, con un solo argomento oggetto. Dettagli in `vault-provider/README.md`.

Comandi: `/vault stats|purge` (provider) e `/toolcache status|clear|reset` (consumer).

### Policy di quota imposte da una terza mod

Ogni metodo del noun è un evento, quindi una terza mod può imporre quote proprie sopra quelle del provider. Le fixture mostrano quattro casi (provati nei test, con i plugin in linea):

| Policy | Cosa fa | Effetto osservato |
| :- | :- | :- |
| `ttlCap` | riscrive `vault.set` con `ttlSeconds = min(richiesto ?? 30, 30)` | il chiamante non se ne accorge, `expiresAt` è quello ridotto; la cache del consumer funziona e scade prima |
| `writeBudget` | conta le `vault.set` per `next.origin.plugin`, dalla terza in poi `{ deny }` | la promessa del chiamante si rifiuta con `<chiamante>: $.vault.set: ...`; lo store non cambia |
| `namespaceAllowList` (tier `prepend`) | ammette solo `toolcache` e `scratch`, con `.catch` che nega se la guardia fallisce | gli altri namespace sono rifiutati con un motivo |
| `noPurgeAll` | rifiuta `vault.purge` con scope `all` | governa anche `/vault purge all --yes`, perché il comando passa dal noun |
| `writesDenied`, `configureDenied` (consumer) | rifiutano ogni `vault.set` / `vault.configure` | dopo tre rifiuti di scrittura il breaker del consumer spegne la cache; se `configure` è rifiutato la cache resta spenta fin dall'avvio; gli strumenti non se ne accorgono |

Punti da ricordare: una policy che rifiuta fa RIGETTARE la promessa del chiamante (non restituisce `isSet: false`); i rifiuti del provider per quota (`reason: 'quota'`) sono invece risultati tipizzati. Il consumer li distingue: la quota non è un guasto, `namespace-limit` e `unsupported-schema` sì. Una policy che sta sopra il consumer in `tool.call` (tier `prepend`, per esempio `managed-grep-limit`) governa anche le hit: la cache risponde solo dopo di lei.

## 4. Configurazione (`userConfig`)

`vault-provider` (valori letti da `options`, ricondotti all'intervallo se fuori scala):

| Chiave | Tipo | Default | Intervallo | Significato |
| :- | :- | :- | :- | :- |
| `defaultTtlSeconds` | number | 600 | 1 - 2592000 | TTL se `set` e il namespace non ne indicano uno (mai oltre `maxTtlSeconds`) |
| `maxTtlSeconds` | number | 86400 | 1 - 2592000 | nessuna voce vive più di così |
| `maxNamespaces` | number | 8 | 1 - 32 | ridotto se la somma delle quote supererebbe lo store (budget 3,5 MB su 4 MiB) |
| `maxEntries` | number | 500 | 1 - 5000 | tetto di voci per namespace |
| `maxBytes` | number | 262144 | 1024 - 524288 | tetto del costo di un namespace (chiavi + JSON + 64 byte per voce) |
| `maxValueBytes` | number | 65536 | 64 - 524288 | tetto di un singolo valore JSON |
| `onFull` | string | `reject` | `reject`, `evict` | comportamento predefinito di un namespace pieno |

`vault-consumer`:

| Chiave | Tipo | Default | Intervallo | Significato |
| :- | :- | :- | :- | :- |
| `mode` | string | `cache` | `cache`, `observe`, `off` | `observe` non risponde mai e misura hit simulate e cache stantia; `off` non tocca `$.vault` |
| `ttlSeconds` | number | 120 | 5 - 3600 | validità di un risultato (il provider può ridurla) |
| `cacheTools` | string | `Grep,Glob,WebFetch` | elenco con virgole | nomi esatti o prefisso con `*` finale (`mcp__docs__*`) |
| `maxResultBytes` | number | 32768 | 256 - 262144 | risultati JSON più grandi non si memorizzano |
| `annotate` | boolean | `true` | | aggiunge al risultato servito dalla cache una nota con l'età |

Perché `Read` non è nell'elenco predefinito `[dedotto]`: un file letto può cambiare fuori dalla sessione tra una lettura e l'altra, e il modello si fida di `Read` come della verità sul disco; una `Grep` stantia costa un risultato sbagliato di ricerca, una `Read` stantia costa una modifica costruita su contenuto che non c'è più. Chi lo aggiunge a `cacheTools` lo fa a proprio rischio, e l'invalidazione dopo `Edit`/`Write` della sessione resta attiva.

## 5. Come provarla su Windows

Nulla di quanto segue è stato eseguito su Windows: i comandi sono stati provati su Linux (build 2.1.296) e adattati. I file del progetto non hanno BOM né CRLF (controllato ora), che è la precondizione per `hooks/hooks.json` su Windows.

| Modo | Comando (PowerShell) | Stato |
| :- | :- | :- |
| Due `--plugin-dir` | `claude --plugin-dir C:\dev\05-noun-platform\vault-provider --plugin-dir C:\dev\05-noun-platform\vault-consumer` | su Linux la forma con più `--plugin-dir` è documentata e usata dai test della KB; su Windows `[non verificato]`. Non provata ora in una sessione interattiva |
| Variabile d'ambiente | `$env:CLAUDE_CODE_PLUGIN_DIRS = "C:\dev\05-noun-platform\vault-provider;C:\dev\05-noun-platform\vault-consumer"` poi `claude` | separatore `;` su Windows, percorsi assoluti: `[doc ufficiale]`; `[non verificato]` su questa coppia |
| Marketplace locale | `claude plugin marketplace add C:\dev\05-noun-platform`, poi `claude plugin install vault-consumer@noun-platform` | su Linux `[verificato]` ora in una directory di configurazione isolata (`CLAUDE_CONFIG_DIR`): `marketplace add` riesce, l'installazione del consumer riesce con `(+ 1 dependency: vault-provider)`, `claude plugin list` mostra entrambi `enabled`, e il marketplace su cartella carica i plugin "sul posto". Su Windows `[non verificato]`, compresa la forma del percorso |

Note:

- L'installazione del consumer installa da sola il provider (dipendenza); installare prima il provider non è necessario. Dopo l'installazione compaiono avvisi `userConfig options not yet set`: i default valgono finché non si configura con `/plugin configure <nome>@noun-platform` o `--config CHIAVE=VALORE`.
- Con due `--plugin-dir` il consumer richiede comunque che il provider sia caricato; con il solo consumer il caricamento fallisce con `dependency-unsatisfied` (comportamento della KB, doc 06, 6.5).
- Dentro i JSON del plugin non si usano barre rovesciate: il marketplace usa `./vault-provider` e `./vault-consumer`.
- Lo store è il file `%USERPROFILE%\.claude\plugins\store\<plugin>_inline-<hash>.json` (percorso `[dedotto]` per Windows). Più sessioni condividono lo stesso file: vedere i limiti sulla concorrenza.
- Per prove senza toccare la configurazione reale: `$env:CLAUDE_CONFIG_DIR = "C:\temp\cfg-prova"` prima di qualunque `claude plugin ...`.
- Prova suggerita in sessione: `/vault stats`, poi una `Grep`, poi la stessa `Grep` (la seconda dice "servito dalla cache"), `/toolcache status`, un `Edit`, la `Grep` di nuovo (gira davvero). Questa sequenza è coperta dai test del kit, ma NON è stata eseguita in una sessione con il modello `[non verificato]`.

## 6. Test e verifica

Esiti ottenuti il 2026-10-10 sulla build `2.1.296`, con `CLAUDE_CONFIG_DIR` isolato e `timeout` su ogni comando:

| Comando | `vault-provider` | `vault-consumer` | Radice |
| :- | :- | :- | :- |
| `claude plugin validate .` | passa | passa | passa (marketplace) |
| `claude plugin test .` | 60 pass, 0 fail (4 file) | 68 pass, 0 fail (3 file) | - |
| `tsc -p tsconfig.tests.json` | exit 0 | exit 0 | - |

Il numero del provider è 60 e non 59 perché in questa verifica è stato aggiunto un test (versioni e `purge all`, vedi i limiti).

Cosa dice `validate` (output letto): provider `types ... declares on $: $.vault`, hook `engine.create, vault.*, session.start, command.run{command=vault}`, `gating hook without .catch: vault.*` (è un osservatore che non nega mai); consumer `declares state: vault-consumer.stats`, `gating hook with .catch: tool.call`, chiamate `$.vault.*` seguite attraverso le funzioni che ricevono `$`.

Controlli specifici fatti in questa verifica:

| Controllo | Esito |
| :- | :- |
| `engine.create` senza `.catch` | verificato: l'unico `engine.create` del provider (e quello del provider finto del consumer) non ha `.catch`; `validate` e `plugin test` lo accettano. Un `.catch` verrebbe rifiutato dal motore (doc 06, ENG-5) |
| Regola di nome del noun | tutti i 22 tipi esportati dal contratto del provider iniziano con `Vault` (noun `vault`, `Vault` incluso); il noun è `vault` in contratto, in `engine.create` e negli eventi. VERIFICATO solo per ispezione: né `validate` né il motore applicano la regola del prefisso né confrontano la chiave in `EngineInterface` con quella aggiunta (doc 06, 6.4). Il contratto del consumer esporta solo `ToolCacheStats` (contratto di solo stato, dove il prefisso non è richiesto) |
| Ordine di esecuzione | spiegato sopra; coperto nel kit con consumer sopra il provider; non riprovato in sessione reale |
| CAS con versioni | testato: `ifVersion` giusto/sbagliato, `0` = solo se assente, scadenza = versione 0, versioni mai riusate dopo una cancellazione, due CAS concorrenti con la stessa versione (ne vince uno), CAS del consumer che non sovrascrive una voce scritta da una chiamata identica |
| Race tra processi | simulata con uno store che cambia `rev` tra lettura e scrittura: la trasformazione si rifà sul documento nuovo; scrittori che non smettono -> `VaultBusyError` dopo 4 tentativi. NON è atomico (vedi limiti) |
| Schema e migrazioni | testati: assente -> nuovo, v2 valido identico, v1 -> v2 (secondi in ms, versioni in ordine, scadute scartate, TTL ridotto al tetto), v1 letto senza riscrivere e portato a v2 alla prima scrittura, schema più nuovo mai sovrascritto (`purge all` come via di fuga), documento illeggibile ripristinato, voci rovinate scartate, `__proto__` come chiave normale |
| Policy di quota di una terza mod | testate con le fixture elencate sopra |

## 7. Limiti noti e punti non verificati

- Concorrenza tra processi non atomica: `$.store.get` + `$.store.set` non sono una transazione. Il controllo di `rev` subito prima di scrivere restringe la finestra ma non la chiude: due processi che scrivono lo stesso namespace nello stesso istante possono perdere un aggiornamento. Le misure della KB (doc 06, 4.5) su un contatore condiviso mostrano perdite reali. Per il consumer è accettabile (la peggiore conseguenza è una voce di cache persa); non lo è per dati che non si possono rigenerare. Non è stata fatta una prova con due processi `claude` reali con questa coppia di mod.
- Gli stessi limiti valgono per il controllo `maxNamespaces` (conteggio e creazione non atomici): due processi possono creare un namespace oltre il tetto.
- Versioni e `purge all`: il contratto promette versioni mai riusate, ma solo finché il namespace esiste. `purge` con scope `all` (e il ripristino di un documento illeggibile) rimuove il documento e il contatore `seq` riparte: una versione tenuta da prima può ricomparire. Il testo del contratto è stato corretto e un test fissa il comportamento. Per il consumer non conta (la voce è comunque verificata con l'input canonico).
- Un solo file di store da 4 MiB per plugin: il provider assegna ai namespace al massimo 3,5 MB; le altre chiavi dello stesso store (nessuna in queste mod) lo ridurrebbero.
- Le entrate scadute restano nello store fino alla prossima scrittura o a `/vault purge`; `get` non riscrive.
- La cache non vede le modifiche ai file fatte fuori dalla sessione (editor, altro processo): vale il TTL. La nota alla hit lo dice al modello.
- Il consumer riconosce un noun assente da un `TypeError` che nomini `undefined`/`not an object`/`not a function`: il testo dipende dal motore JavaScript `[dedotto]`.
- Hot reload, `/reload-plugins`, più sessioni contemporanee e il comportamento su Windows non sono stati provati con queste mod.
- Non è stata fatta nessuna sessione interattiva né con modello: la verifica è `validate`, `plugin test`, `tsc` e l'installazione da marketplace in configurazione isolata.
- I tipi in `.claude-plugin/types/` non fanno parte dei sorgenti e sono stati rimossi (sezione seguente).

### Rigenerare i tipi per `tsc`

Le cartelle `.claude-plugin/types/` sono generate e non vanno committate (il motore ci scrive un `.gitignore` con `*`). Per riavere un `tsc -p tsconfig.tests.json` pulito:

```
# bash (Linux), dalla radice di 05-noun-platform
T=/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/types/claude-code.d.ts
mkdir -p vault-provider/.claude-plugin/types/claude-code
cp "$T" vault-provider/.claude-plugin/types/claude-code/index.d.ts
mkdir -p vault-consumer/.claude-plugin/types/claude-code vault-consumer/.claude-plugin/types/vault-provider
cp "$T" vault-consumer/.claude-plugin/types/claude-code/index.d.ts
cp vault-provider/types/index.d.ts vault-consumer/.claude-plugin/types/vault-provider/index.d.ts
(cd vault-provider && tsc -p tsconfig.tests.json)
(cd vault-consumer && tsc -p tsconfig.tests.json)
# poi pulizia
rm -rf vault-provider/.claude-plugin/types vault-consumer/.claude-plugin/types
```

Il percorso di `claude-code.d.ts` è quello della skill `plugin-authoring` inclusa nella build 2.1.296. In alternativa il motore li scrive da solo caricando i plugin da una cartella osservata (sessione headless `stream-json` con `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` e `--plugin-dir` per entrambe, doc 07 e 02). Il consumer ha bisogno anche della copia del contratto del provider, perché `tsconfig.json` include `.claude-plugin/types`. Su Windows (PowerShell) basta `Copy-Item` verso le stesse cartelle `[non verificato]`.

## 8. Idee di estensione

- Provider: aggiungere `vault.increment` con CAS interno, o un metodo `getMany`/`setMany` per ridurre le letture dello store; versionare il contratto (`1.1.0`) senza rompere i consumer (la major resta 1).
- Provider: persistere `seq` in un documento a parte per rendere le versioni uniche anche dopo `purge all`.
- Provider: sostituire il controllo di `rev` con un protocollo a lock su file (`$.fs`) per chiudere la finestra di corsa, sapendo che costa latenza e va provato su Windows.
- Consumer: cache per sottoalbero (invalidare solo i risultati la cui `path` contiene il file scritto) al posto dell'invalidazione per scope.
- Consumer: modalità `observe` come rapporto periodico su `$.state` per decidere quali strumenti vale la pena mettere in cache.
- Terza mod: una policy di quota condivisa (byte totali per chiamante, non scritture) che legge `vault.stats` e rifiuta `vault.set` oltre soglia.
- Una barra di stato che legge `$.state` di `vault-consumer` (`hits`, `stale`) con una `ui.render` che si ridisegna da sola.
