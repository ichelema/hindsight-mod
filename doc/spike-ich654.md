# Spike ICH-654 — operazioni condizionali di `$.store` (`isVersioned`, `ifVersion`)

Data: 2026-12-07 · Claude Code 2.1.337 · VPS (`ov-beb073`) · sessione interattiva con l'utente.

La mod di prova sta in `spike/ich-654/` e scrive solo nel proprio `$.store`
(`~/.claude/plugins/store/ich654-spike_inline-8db3e4e6cd38.json`). Ogni prova è un prompt `SPIKE-…` che il gestore
`prompt.submit` scarta con `{ drop }`, quindi senza chiamate al modello. Le sessioni sono `claude -p` avviate con
`.claude/skills/verify/avvia.sh spike/ich-654 ~/.claude/tmp/ich654 -p "SPIKE-…"`: niente Trinity, niente server MCP,
legacy spento, nessun server Hindsight. Gli esiti stanno nello store sotto `res:<prova>`, letti con `jq`.

## Riepilogo

`ifVersion` regge in tutte le prove: le due finestre della issue si chiudono.

| Prova | Esito |
|---|---|
| E1, una sessione | Una `set` normale cambia la versione; `set` e `delete` con una versione vecchia non toccano niente; dopo `delete` e una nuova `set` la versione è nuova (niente ABA); la versione resta fra processi |
| E2, contatore | 2 sessioni: 80 su 80 (79 ritentativi); 4 sessioni: 160 su 160 (328 ritentativi). Il contatore normale nello stesso giro: 160 → 140 |
| E2, consumo (ICH-260) | 30 chiavi, 30 vincitori distinti con 2 e con 4 sessioni, anche con 7 e 20 `delete` perse perché un'altra sessione aveva appena consumato la chiave |
| E2, rilettura e `delete` (ICH-264) | Le 15 chiavi riscritte da un altro processo fra lettura e `delete` restano con il valore nuovo; le altre 15 vanno via |
| E3, store al limite | Lettura versionata, `set` e `delete` condizionali su chiavi esistenti di pari dimensione passano; una chiave nuova rifiuta |
| E4, kit di test | Nessuno store di fondo; un finto senza versione fa rifiutare la lettura versionata; un finto con le versioni funziona |

## E1 — forma dell'API e regole (`SPIKE-API`, `SPIKE-PLAIN`, `SPIKE-VREAD`, `SPIKE-VPEEK`)

- `get(key, { isVersioned: true })` risponde `{ value, version }`; una chiave assente risponde `{ version: 0 }` senza
  `value`. La versione è un numero grande senza ordine (per esempio `135697794898202`, poi `161377164273713`): un
  gettone da restituire, mai da confrontare o contare, come dicono i tipi.
- `set(key, v, { ifVersion })` risponde `{ isSet, version }`; `delete(key, { ifVersion })` risponde
  `{ isDeleted, version }`, con `version: 0` dopo la cancellazione. Con una versione vecchia `isSet` e `isDeleted` sono
  `false`, il valore resta, e `version` è quella attuale.
- Una `set` normale (senza `ifVersion`) cambia la versione: la `delete` condizionale con la versione di prima fallisce.
- Niente ABA: `set`, `delete` condizionale, poi una `set` normale dello stesso valore danno una versione nuova, e la
  versione vecchia non cancella più.
- `ifVersion: 0` vale «solo se assente»: la prima `set` passa, la seconda no. È provato su una chiave nata da una
  `set` condizionale; non è provato su una chiave presente, scritta con una `set` normale e mai letta con la versione
  (`memory/project_prove-dal-vivo.md`, riga ICH-654).
- **`delete` con `ifVersion: 0` su una chiave assente risponde `isDeleted: true`.** Una lettura che trova la chiave
  assente non va seguita da una `delete` condizionale: non c'è niente da consumare.
- Tre letture versionate di fila, anche con una `get` normale in mezzo, danno la stessa versione. I tipi però dicono
  che la versione «changes on every write of the key, and may change with none»: lo spike non ha visto un cambio
  senza scritture, ma non lo esclude. Una condizione che non regge può quindi essere un falso conflitto.
- `keys()` non mostra niente delle versioni.
- La versione resta da un processo all'altro: due sessioni diverse leggono `126706646111585` per la stessa chiave.
- **Le versioni stanno nel file dello store**, codificate come righe di spazi e tabulazioni dopo il JSON, che
  `JSON.parse` ignora.
- **La prima lettura versionata di una chiave scritta con una `set` normale riscrive il file** (inode nuovo, 43 byte
  in più); la seconda no. Quindi una lettura versionata può rifiutare come una scrittura, come dicono i tipi.
- Costo, store piccolo: 200 coppie `get` + `delete` normali in 423 ms; 200 coppie lettura versionata + `delete`
  condizionale in 825 ms, perché ogni chiave era scritta con una `set` normale e la lettura versionata riscrive il
  file. Nessuna `delete` condizionale persa.

## E2 — più sessioni in parallelo (`SPIKE-SEED`, `SPIKE-CAS`, `SPIKE-TAKE`, `SPIKE-RACE`)

Le sessioni partono insieme a un'ora comune passata nel prompt (7 s dopo il lancio) e registrano l'ora di ingresso
nel gestore: tutte sono entrate prima dell'ora comune.

**Budget del gestore:** `prompt.submit` ha 10 s. Un primo giro con l'ora comune a 20–25 s dal lancio è finito
oltre il budget: Claude Code ha saltato il gestore («hook skipped: ran past its 10s budget») e ha mandato il prompt al
modello, e il gestore è andato avanti finché il processo non si è chiuso. Quel giro non vale; i numeri qui sotto sono
dei giri dentro il budget.

**Contatore** (`SPIKE-CAS <at> 40 <tag>`): ogni sessione fa 40 incrementi con lettura versionata, 5 ms di pausa e
`set` con `ifVersion`, ritentando a ogni conflitto; poi lo stesso incremento senza condizione su un altro contatore,
come lo spike ICH-191 §1.

| Sessioni | Condizionale, atteso | Condizionale, reale | Ritentativi | Normale, reale |
|---|---|---|---|---|
| 2 | 80 | 80 | 79 | 80 |
| 4 | 160 | 160 | 328 | 140 |

**Consumo una volta sola** (`SPIKE-TAKE <at> 30 <tag>`, la finestra di ICH-260): 30 chiavi `q<i>`; ogni sessione,
partendo da una chiave diversa, legge ogni chiave con la versione, aspetta 2 ms e la cancella con `ifVersion`.

| Sessioni | `delete` riuscite | Chiavi distinte | `delete` fallite (chiave presa da un'altra) | Chiavi rimaste |
|---|---|---|---|---|
| 2 | 30 | 30 | 7 | 0 |
| 4 | 30 | 30 | 20 | 0 |

La chiave di partenza viene dal tag, e con i tag `s1`…`s4` le partenze sono vicine (14, 15, 16 e 17): le sessioni
vanno quasi in fila. Con 2 sessioni le vittorie sono 7 e 23. Con 4 sessioni sono 1, 16, 1 e 12: `s1` e `s3` trovano
quasi tutte le chiavi già consumate, e la gara è quasi solo fra `s2` e `s4`.

**Rilettura e `delete` contro una scrittura** (`SPIKE-RACE <at> 30 reader|writer`, la finestra di ICH-264): il
lettore legge 30 chiavi `l<i>` con la versione all'ora comune e le cancella con `ifVersion` 400 ms dopo; lo
scrittore, in un altro processo, riscrive con una `set` normale le 15 pari 150 ms dopo l'ora comune. Esito: le 15
dispari cancellate, le 15 pari rifiutate e ancora nello store con il valore nuovo `{ n: 2 }`.

Nessuna chiamata ha rifiutato per il lock dello store («rejects with nothing written when it cannot get it in time»,
dai tipi) nemmeno con 4 sessioni: il caso resta possibile e va trattato come un rifiuto.

## E3 — store al limite dei 4 MiB (`SPIKE-FULL`)

Lo store ha `meta` (scritta solo con `set` normali), `vk` (già letta con la versione) e una `pad` della lunghezza
massima accettata, cercata a 16 caratteri di precisione (`4194208`).

| Chiamata | Esito |
|---|---|
| `set` di una chiave nuova di 64 caratteri | rifiutata: «the store would be 4194372 characters, over the 4194304 limit» |
| lettura versionata di `meta`, mai letta con la versione | passa |
| `set` normale di `meta` con un `seenAt` di pari cifre (prova (1) di ICH-653) | passa |
| lettura versionata di `vk` | passa, stessa versione di prima |
| `set` di `vk` con `ifVersion`, valore di pari dimensione | passa |
| `delete` di `vk` con `ifVersion` | passa |
| di nuovo la chiave nuova dopo la `delete` di `vk` | rifiutata (pochi caratteri liberati) |

Il limite conta i caratteri del JSON: le righe delle versioni, dopo il JSON, non lo fanno superare.

## E4 — kit di `claude plugin test` (`spike/ich-654/tests/spike.test.ts`)

- Il kit non ha uno store di fondo: senza finti, `store.delete` risponde «no implementation for store.delete».
- Con i finti di oggi della mod (che rispondono `{ value }`) la lettura versionata rifiuta: «$.store.get: a hook
  answered with no version».
- Un finto che tiene le versioni funziona senza chiamare `next`: risponde `{ value, version }` alla lettura
  versionata e `{ value: { isSet | isDeleted, version } }` alle chiamate condizionali. `SPIKE-API` dà gli stessi esiti
  di E1.
- Il fondo di `prompt.submit` (`{ text: e.text }`) serve al kit solo quando un gestore chiama `next`, cioè qui con
  un testo che non è `SPIKE-…`: senza, «no implementation for prompt.submit». Con `SPIKE-API` il gestore non chiama
  `next`, e i tre test passano anche senza il fondo.
- Il caricatore delle mod rifiuta un alias di `$` (`const s = $.store`): «$ is always spelled $.noun.event(...) at the
  call site».

## Per l'ADR

`ifVersion` chiude le due finestre della issue: il consumo di una chiave da parte di più processi (ICH-260) e la
`delete` dopo una rilettura con una scrittura in mezzo (ICH-264). La mod deve tenere conto di quattro fatti: una
lettura versionata può riscrivere il file e quindi rifiutare; una chiave assente ha la versione 0 e la sua `delete`
condizionale risponde `isDeleted: true`; una versione cambiata si tratta come «qualcun altro ha scritto», anche se i
tipi ammettono un cambio senza scritture (un falso conflitto); i finti dello store nei test vanno estesi con le
versioni.
