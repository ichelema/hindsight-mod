# Spike ICH-677 — `ifVersion: 0` su chiavi scritte con una `set` normale e tempi di `raiseLost` vicino ai 4 MiB

Data: 2026-12-09 · Claude Code 2.1.340 · VPS (`ov-beb073`) · sessione interattiva con l'utente.

Sono le due prove dal vivo della riga ICH-654 di `memory/project_prove-dal-vivo.md`, chieste da ICH-677. La mod di
prova sta in `spike/ich-677/` e scrive solo nel proprio `$.store`
(`~/.claude/plugins/store/ich677-spike_inline-d8df7ed17665.json`). Ogni prova è un prompt `SPIKE-…` che il gestore
`prompt.submit` scarta con `{ drop }`, quindi senza chiamate al modello. Le sessioni sono `claude -p` avviate con
`.claude/skills/verify/avvia.sh spike/ich-677 ~/.claude/tmp/ich677 -p "SPIKE-…"`: niente Trinity, niente server MCP,
legacy spento, nessun server Hindsight. Gli esiti tornano nel testo scartato.

## Prova 1 — `set` e `delete` con `ifVersion: 0` su una chiave presente (`SPIKE-PLAIN`, `SPIKE-ZERO`)

Le chiavi sono presenti, scritte con una `set` normale e mai lette con la versione prima della chiamata. Due chiavi
indipendenti per coppia, una per la `set` e una per la `delete`.

| Chiavi | Chi le ha scritte | `set` con `ifVersion: 0` | `delete` con `ifVersion: 0` | Valori dopo |
|---|---|---|---|---|
| `p1`, `p2` | un altro processo (`SPIKE-PLAIN`), prima | `isSet: false` | `isDeleted: false` | intatti (`{ n: 1 }`) |
| `s1`, `s2` | lo stesso processo, subito prima | `isSet: false` | `isDeleted: false` | intatti (`{ n: 1 }`) |

Esito atteso, confermato: `ifVersion: 0` vale «solo se assente» anche per una chiave che non ha mai avuto una lettura
versionata. La risposta porta una versione nuova della chiave (un numero grande), come nello spike ICH-654.

## Prova 2 — tempi di `raiseLost` con lo store vicino ai 4 MiB (`SPIKE-FILL 4000`, `SPIKE-TIME <n> <tag>`)

Lo store ha una `pad` di 4 190 288 caratteri (il massimo accettato, 4 194 288, meno 4 000 liberi), una scheda e una
domanda: il file è di 4 191 606 byte. `SPIKE-TIME` ripete la catena del conteggio di `session.end` e misura ogni
chiamata con `$.clock.now()` prima e dopo, lo stesso orologio che il conteggio legge prima di ogni chiamata:

- **prefisso:** `keys`, la `get` dell'avviso di `/exit`, la `get` della scheda;
- **assente:** chiave `ui:lost:` assente, lettura versionata e `set` con `ifVersion: 0` (un giro);
- **presente:** chiave scritta con una `set` normale con un conteggio più piccolo, lettura versionata (che riscrive
  il file) e `set` con `ifVersion` (un giro);
- **tre giri:** il caso peggiore. Prima di ogni `set` condizionale un altro scrive la chiave con una `set` normale,
  fuori dai tempi: la `set` non passa (`isSet: false` tutte e tre le volte) e la lettura dopo riscrive il file;
- **catena:** prefisso più tre giri, da confrontare con la scadenza di 1 s fissata all'inizio di `session.end`.

In serie, 8 processi da 30 ripetizioni (240 catene, 3 120 chiamate misurate), tempi in ms:

| | mediana per processo | minimo | massimo |
|---|---|---|---|
| prefisso (3 chiamate) | 17–21 | 13 | 39 |
| assente (2 chiamate) | 12–17 | 9 | 196 |
| presente (2 chiamate) | 24–32 | 20 | 980 |
| tre giri (6 chiamate) | 51–68 | 44 | 1 575 |
| catena (9 chiamate) | 69–88 | 60 | 1 595 |

- **La catena peggiore sta di solito sotto 0,1 s.** 10 catene su 240 hanno superato 0,5 s e **2 su 240 hanno
  superato 1 s** (1 031 e 1 595 ms).
- Le catene lente hanno dentro chiamate lente dello store: 43 chiamate su 3 120 (1,4%) hanno superato 100 ms; le
  più lente per processo sono state 22, 678, 489, 957, 959, 268, 1 428 e 958 ms. È lo stesso fatto misurato da
  ICH-571 per le `delete` («6–14 ms con punte vicine a 1 s»).
- Le due catene oltre 1 s non hanno la stessa causa. Quella da 1 595 ms sta nel processo con la chiamata da 1 428 ms,
  che passa la scadenza da sola, con uno o con tre giri. Quella da 1 031 ms sta in un processo dove la chiamata più
  lenta è di 959 ms: nessuna sua chiamata supera 1 s, e la catena passa la scadenza come somma delle sue 9 chiamate.
  Un giro solo fa 5 chiamate invece di 9: gli esiti raccolti, aggregati per processo, non dicono se quella catena
  con un giro solo restava sotto 1 s. Quindi i giri in più non sono la causa prima, ma possono fare la differenza
  quando una chiamata è già vicina a 1 s.
- La catena misurata parte dalla prima chiamata del conteggio, non dall'inizio di `session.end`: prima ci sono
  l'attesa della coda e delle scritture in volo, dentro la stessa scadenza. «2 su 240» è quindi un limite inferiore.
- In un primo giro di 3 processi (90 catene, non contato sopra) le catene più lente sono state 127, 715 e 396 ms.

In parallelo, 3 processi da 10 ripetizioni sullo stesso store: mediana della catena 96, 116 e 185 ms, massimo
403 ms, nessun rifiuto. In un giro precedente, con 3 processi da 12 ripetizioni, due processi hanno ricevuto un
rifiuto dello store: **«$.store.set failed: Lock file is already being held»** e lo stesso per `$.store.delete`. Lo
spike ICH-654, con lo store piccolo, non aveva visto rifiuti per il lock nemmeno con 4 sessioni.

## Per la mod

- La regola 3 dell'ADR 0036 e la `set` con `ifVersion: 0` di `raiseLost` sulla chiave assente poggiano su un
  comportamento provato anche per le chiavi scritte con una `set` normale.
- I fino a 3 giri di `raiseLost` stanno di solito dentro la scadenza di 1 s, ma non sempre: una chiamata lenta dello
  store può passare da sola la scadenza, con uno o con tre giri, e una chiamata vicina a 1 s la passa insieme alle
  altre della catena. Valgono allora le regole già scritte: passata la
  scadenza il conteggio non avvia altre chiamate e non è un rifiuto, le chiavi restano con la scheda e le domande le
  conta la ricerca delle sessioni morte (spec UI §11).
- Un rifiuto per il lock dello store è reale con più processi e lo store grande: vale come ogni rifiuto dello store
  (ADR 0036, regola 4).
