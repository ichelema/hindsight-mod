---
status: accepted
date: 2026-12-07
---

# Operazioni condizionali di `$.store` dove due processi toccano la stessa chiave

Rivede l'ADR 0011.

L'ADR 0011 è scritta su uno store senza compare-and-set (spike ICH-191, Claude Code 2.1.308). Da lì vengono le sue
regole: una chiave per sessione o per domanda, le scritture in serie dentro la sessione. Restano però due finestre
quando due processi, o due istanze della mod a cavallo di un reload, toccano la stessa chiave fra due chiamate:

- **ICH-260, decisione A1:** con un reload che rilegge il modulo da zero, due pressioni sulla stessa domanda leggono
  tutte e due la domanda prima della `delete`, e partono due richieste con lo stesso `document_id`;
- **ICH-264, seconda review, #1:** fra la rilettura di una chiave `ui:lost:` e la sua `delete`, una scrittura di un
  altro processo si perde; lo stesso fra la `get` e la `set` di `raiseLost`.

Dalla 2.1.335 i tipi di `$.store` hanno la lettura con la versione (`get(key, { isVersioned: true })`) e la scrittura
e la cancellazione condizionali (`set` e `delete` con `{ ifVersion }`), decise sotto il lock dello store, fra le
sessioni. Lo spike ICH-654 (`doc/spike-ich654.md`, Claude Code 2.1.337) le ha provate dal vivo:

- una `set` normale cambia la versione, e dopo `delete` e una nuova `set` la versione è nuova (niente ABA);
- con 4 sessioni in parallelo un contatore con `set` condizionale arriva esatto (160 su 160), quello normale no (140);
- 30 chiavi consumate da 2 e da 4 sessioni con lettura versionata e `delete` condizionale hanno 30 vincitori distinti;
- una `set` normale di un altro processo fra la lettura e la `delete` fa fallire la `delete`, e il valore nuovo resta;
- con lo store al limite dei 4 MiB la lettura versionata e le chiamate condizionali su chiavi esistenti passano.

## Decisione

1. **Leggere con la versione, poi scrivere o cancellare con la condizione,** dove la mod legge una chiave e poi la
   cancella o la riscrive, e un altro processo o un'altra istanza della mod può scrivere la stessa chiave in mezzo.
   Questa ADR copre tre casi:
   - il consumo di una domanda (`take` di `session-state.ts`, chiamato dalla risposta);
   - la rilettura prima della `delete` nella raccolta delle domande perse (`collectLost`);
   - la lettura e la scrittura di `raiseLost` (conteggio a `session.end`, `recordLostQuestions`, ripristino).

   Restano fuori, con i loro limiti già scritti, due casi in cui un altro processo tocca la stessa chiave: la `delete`
   della scheda di una sessione morta nella ricerca di un'altra sessione, che può togliere la scheda nuova di una
   ripresa (spec UI §11, limiti di ICH-653); la cancellazione intera delle chiavi `fc:rr:` delle altre sessioni
   (`memory/project_architettura-mod.md`, failcheck).
2. **Una condizione che non regge vuol dire «un altro ha scritto la chiave».** Vale così anche un falso conflitto: i
   tipi dicono che la versione può cambiare senza scritture, e lo spike non lo esclude. Le tre conseguenze qui sotto
   reggono anche in quel caso: la domanda resta nello store e una nuova pressione la consuma, la chiave `ui:lost:`
   resta alla raccolta dopo, `raiseLost` riprova.
   - Nel consumo di una domanda vale come domanda già presa: nessuna richiesta parte, come oggi per chi arriva secondo
     nella stessa istanza.
   - Nella raccolta la chiave resta, e la raccolta dopo consegna il conteggio intero: una ripetizione, come oggi con
     un conteggio cambiato.
   - In `raiseLost` la mod rilegge e rifà il confronto «solo un numero più grande», al massimo 3 volte; se la chiave
     cambia ancora, vale come un rifiuto, con le regole di oggi per un rifiuto.
3. **Una chiave assente non si cancella con la condizione.** Una lettura versionata che trova la chiave assente
   (versione 0) non chiama `delete` con `ifVersion: 0`: lo store risponde `isDeleted: true` anche senza la chiave, e
   la mod conterebbe un consumo che non c'è stato.
4. **I rifiuti restano rifiuti.** La prima lettura versionata dopo una `set` normale riscrive il file, quindi può
   rifiutare come una scrittura (lock non preso in tempo, I/O): vale come la lettura rifiutata di oggi in quel
   punto. Una versione è un gettone: la mod non la confronta, non la ordina e non la salva nello store.
5. **Il resto dell'ADR 0011 non cambia:** una chiave per sessione o per domanda, mai una lista condivisa; scritture
   in serie dentro la sessione; una domanda si consuma una volta; pulizia a `session.end` e dalle sessioni morte. Le
   scritture che nessun altro processo contende (il contatore del retain, una domanda nuova) restano `set` normali.
   Anche la scheda resta con `set` normali: la scrive solo la sua sessione, ma la pulizia delle altre la cancella, con
   il limite della ripresa scritto alla regola 1. Resta anche la chiave per morte di ICH-650: la condizione chiude la finestra fra due chiamate, ma non dice
   di quale morte è un conteggio.
6. **Test.** I finti dello store nei test della mod tengono le versioni: rispondono `{ value, version }` alla lettura
   versionata e `{ value: { isSet | isDeleted, version } }` alle chiamate condizionali, senza `next`. Il kit non ha
   uno store di fondo, e un finto che risponde solo `{ value }` fa rifiutare la lettura versionata.
7. **Il codice cambia in issue nuove,** una per finestra: il consumo delle domande (ICH-260) e la raccolta con
   `raiseLost` (domande perse). Ogni issue porta i test che oggi riproducono la sua gara.

## Perché

Senza un'operazione condizionale ogni correzione delle gare ha solo spostato la finestra: nelle quattro review di
ICH-264 ogni ramo aggiunto ha prodotto finding nuovi, e i limiti rimasti sono scritti nella spec UI §11. Lo spike
mostra che lo store decide la condizione sotto il suo lock anche fra processi diversi, quindi le due finestre si
chiudono senza regole nuove nei valori.

Costo: la prima lettura versionata dopo una `set` normale riscrive il file dello store. Con lo store piccolo lo spike
ha misurato circa 4 ms per una coppia lettura versionata più `delete` condizionale, contro 2 ms delle chiamate normali.
Con lo store vicino ai 4 MiB lo spike non ha preso tempi; da ICH-571 una scrittura costa 6–14 ms, a volte quasi 1 s.
Che nel conteggio di `session.end` le chiamate in più, con i fino a 3 giri di `raiseLost`, stiano dentro la scadenza
di 1 s è quindi dedotto, non misurato: la issue di `raiseLost` lo misura. Oltre la scadenza valgono le regole di oggi.

## Scartati

- **Lasciare i limiti scritti** (decisione A1 di ICH-260, limiti di ICH-264): le gare restano, e ogni review le
  ritrova.
- **Un lock della mod** con una chiave di possesso scritta con `ifVersion: 0`: una chiave in più da pulire e un
  possessore che può morire tenendola, per lo stesso effetto della condizione sulla chiave stessa.
- **Un'identità nel valore di `ui:lost:`** (`{ n, life }`, scartata con ICH-650): regole nuove in quattro funzioni,
  e la finestra fra rilettura e `delete` restava.
- **La condizione su ogni scrittura:** dove nessun altro processo scrive la chiave non c'è una gara da chiudere, solo
  il costo della riscrittura del file.

## Rispetto al legacy

Nessuno scostamento: il consumo delle domande e le domande perse sono meccanismi della mod (ADR 0007, ADR 0011). Il
legacy tiene lo stato in file per sessione con lock best-effort (`flock`/`msvcrt`); la matrice di
`doc/inventario-legacy.md` resta quella dell'ADR 0011.
