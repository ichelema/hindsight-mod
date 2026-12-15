# Spec — Benchmark della mod `hindsight-mod`

Milestone: M5 — Verification · Area: strumenti, benchmark (1 di 4) · Stato: approvata (2026-11-14) · Issue: ICH-193, spec su Linear ICH-466 ·
ADR: 0002, 0003, 0004, 0013, 0014, 0015, 0018, 0021

Fonti: `PLAYBOOK.md` §6 (M5) e il piano di test; `spec/ticket-m2-m6.md` (ticket 36 e 38, «Strumenti»);
`spec/retain/spec.md` (§8 gate, §9 Jev); `spec/recall/spec.md` (§4–§11); `spec/fondamenta/spec.md` (catalogo, porte);
`doc/benchmark-modelli.md` e `doc/benchmark-modelli/` (ICH-194); `spike/ich-194/` (`analisi.ts`: metriche, divisione e
scelta della soglia); `doc/baseline-legacy.md` (ICH-186); `docs/adr/0004`, `0014`, `0015`, `0021`; dataset in
`fixtures/` (`jev2/`, `benchmark/gold_questions.json`, `hs-golden/`); legacy al tag `legacy-baseline` (Trinity
`2e58aaf`): `benchmark/hindsight_retain_gate_bench.py`, `retain_gate_jev_bench.py`, `retain_gate_jev_dataset.py`,
`hindsight_recall_result_filter_bench.py`, `hindsight_recall_quality_bench.py`, `hindsight_embed_bench.py`,
`test_hindsight_retain_gate_bench.py`; server Hindsight 1.2.1 sulla VPS (bank presenti il 2026-11-14; contratto e tipi 1.2.1 con ICH-468).

Questa spec contiene le definizioni esatte che servono alla clean room (ADR 0003): chi sviluppa i benchmark non legge il
Python e lavora da qui e dalle spec di retain e recall; `spike/ich-194/analisi.ts`, `bench.ts` e `test/analisi.test.ts` sono
TypeScript già scritto in clean room e si possono leggere come esempio, ma la spec basta da sola (gli altri file della
cartella, `estrai-legacy.py` e `LEGACY.md`, sono per chi scrive le spec). I benchmark non hanno prompt
propri: usano le richieste del gate, di Jev, del filtro e del recall delle spec di area.

## Problema

Prima di ogni passaggio a `live` (M5, ticket 36 e 38) l'utente vuole sapere se gate, Jev, filtro e recall della mod
decidono bene quanto il riferimento. Oggi questi numeri vengono da strumenti che non vanno più bene:

- i benchmark del legacy misurano il Python di Trinity, non la mod, e spariscono con il Python (ADR 0004);
- il bench del filtro non si può lanciare: il suo input veniva da un bench rimosso con ICH-97;
- il bench di qualità del recall misura un bank grezzo, senza più bank, rerank e soglie: non è il recall che vede
  l'utente. Due dei tre bank di default (`Bank_test1`, `Bank_test2`) non esistono più;
- quasi tutti escono con 0 anche quando ogni chiamata fallisce; usano tre metodi diversi per i percentili;
- `--evaluate` del gate tiene acceso Jev senza dirlo, e il bench di Jev ha la griglia centrata su 0.47, non su 0.49;
- lo spike ICH-194 ha misurato i modelli dentro una mod usa-e-getta, con sessioni `claude -p`, perché allora Haiku passava
  da `$.model.complete`. Con le scelte delle ADR 0014 e 0015 ogni chiamata passa da HTTP.

## Soluzione

Tre benchmark, scritti come script Bun sul core della mod e lanciati con `mise` sulla VPS:

1. **gate**: il gate `gpt-5.6-luna` più Jev sulle 200 finestre etichettate di `jev2`, con la curva delle soglie di Jev e
   la scelta della soglia con il metodo dell'ADR 0015;
2. **filtro**: il filtro Haiku via API sulle 18 domande gold registrate, con la pertinenza decisa dalle regex delle
   domande;
3. **recall**: la qualità del recall della mod (un bank o più bank, rerank Voyage, soglie, taglio) sul server locale,
   in sola lettura, con le 18 domande gold.

Ogni benchmark usa i moduli del core della mod, quindi misura il codice che gira in produzione. Il rapporto mette ogni
metrica accanto al riferimento e mostra la differenza. Il benchmark non decide se la qualità basta: decide l'utente nel
ticket di verifica. L'exit code segnala solo errori tecnici e dati mancanti.

Il bench degli embedding resta fuori dalla mod, accanto al server; duplicati, confronto dei contenuti, Jev sui claim e
costruzione dei dataset non passano (ADR 0021).

## User story

1. Come utente, voglio misurare il gate della mod su `jev2` prima del passaggio a `live`, così so se salva le memorie giuste.
2. Come utente, voglio i numeri del gate con Jev alla soglia della config e senza Jev, così vedo quanto conta Jev.
3. Come utente, voglio la curva di precisione e copertura per ogni soglia di Jev, così capisco cosa cambierebbe spostandola.
4. Come utente, voglio che il benchmark scelga la soglia con il metodo dell'ADR 0015, così una ricalibrazione segue sempre la stessa regola.
5. Come utente, voglio che il benchmark registri la versione di Jev che ha risposto, così una differenza dovuta a `jev-latest` si vede subito.
6. Come utente, voglio la mediana di tre giri, così un giro fortunato o sfortunato non decide.
7. Come utente, voglio i falsi `retain`, le `uncertain`, le risposte non valide e gli errori contati a parte, così so perché un numero cambia.
8. Come utente, voglio le latenze p50 e p95 del gate, di Jev, del filtro e del recall, così le confronto con la baseline.
9. Come utente, voglio misurare il filtro sulle 18 domande gold, così so quante memorie pertinenti entrano e quante si perdono.
10. Come utente, voglio sapere quante domande di consenso il filtro farebbe nascere, così vedo quanto mi interromperebbe.
11. Come utente, voglio misurare la qualità del recall della mod con MRR, R@1 e R@3, così so se le memorie giuste arrivano in cima.
12. Come utente, voglio scegliere i bank del benchmark del recall, così misuro sia un bank solo sia più bank con il rerank.
13. Come utente, voglio sapere quante domande hanno una memoria pertinente nel server ma fuori dai risultati tagliati, così distinguo un problema di ricerca da un problema di taglio.
14. Come utente, voglio che il benchmark del recall non scriva mai nei bank, così posso lanciarlo sul server di produzione.
15. Come utente, voglio ogni metrica accanto al riferimento con la differenza, così leggo il confronto senza fare conti.
16. Come utente, voglio scegliere il file di riferimento, così confronto con ICH-194 o con una corsa precedente.
17. Come utente, voglio che il benchmark non fallisca per la qualità, perché `jev-latest` può cambiare i numeri senza che cambi la mod.
18. Come utente, voglio che il benchmark esca con un codice diverso da 0 se mancano risultati per errori tecnici, così una misura incompleta non sembra completa.
19. Come utente, voglio che una chiave mancante fermi il benchmark prima della prima chiamata, così non spendo per una corsa inutile.
20. Come utente, voglio rilanciare il comando sulla stessa cartella dopo un'interruzione e rifare solo le righe mancanti, così non pago due volte.
21. Come utente, voglio sapere prima della corsa quante chiamate farà il benchmark, così stimo tempo e costo.
22. Come utente, voglio i token usati per fornitore nel rapporto, così calcolo il costo con il listino del giorno.
23. Come utente, voglio cambiare un valore della config per una corsa (per esempio la soglia di Jev o il modello del filtro), così provo una variante senza toccare la config della mod.
24. Come utente, voglio che il benchmark usi i default del catalogo della mod, così misura quello che gira davvero.
25. Come utente, voglio le chiavi dalle variabili d'ambiente della shell, così il benchmark gira fuori da Claude Code.
26. Come utente, voglio che il benchmark non usi mai `ANTHROPIC_API_KEY`, così Claude Code non passa all'API per la sessione.
27. Come utente, voglio i file con il testo delle finestre fuori dal repo e i file con soli id e numeri copiabili nel repo, così i risultati si versionano senza testo.
28. Come utente, voglio un rapporto in markdown leggibile, così lo incollo nel ticket di verifica.
29. Come utente, voglio ricalcolare il rapporto da una corsa già fatta, così cambio il riferimento senza rifare le chiamate.
30. Come utente, voglio che il rapporto dica config, dataset con il loro sha256, versione della mod e data, così una corsa si può rifare.
31. Come utente, voglio che le domande gold restino quelle di oggi, così i numeri restano confrontabili con il legacy e con ICH-194.
32. Come utente, voglio che il rapporto segnali che la domanda `q02` ha una formulazione superata, così non la leggo come un errore del recall.
33. Come utente, voglio che il benchmark degli embedding resti accanto al server, perché l'embedding è una scelta del server.
34. Come utente, voglio che i benchmark del Python spariscano da Trinity solo quando i benchmark della mod li sostituiscono.
35. Come sviluppatore, voglio i benchmark sui moduli del core, senza `$`, così li provo con `bun test` e porte finte.
36. Come sviluppatore, voglio le metriche di ICH-194 come vettori di contratto, così so che le formule danno gli stessi numeri.
37. Come sviluppatore, voglio le definizioni delle metriche esatte nella spec, così non leggo il Python e non dipendo dallo spike.
38. Come revisore, voglio che nessun test usi la rete, il server Hindsight, OpenAI, TypeSafe, Anthropic o Voyage.
39. Come utente, voglio che il benchmark del gate chiami Jev solo dove lo chiamerebbe la produzione, così costa meno di ICH-194.
40. Come utente, voglio che una risposta non valida del modello conti come in produzione, cioè `skip` con `gate_error` o fail-open, così il benchmark misura anche la robustezza.

## Decisioni di implementazione

### 1. Moduli

- **Moduli nuovi nel core** (`src/core/bench/`): dataset (lettura e controllo dei file dei fixture, del file della corsa
  e del riferimento), argomenti (parsing di argv e di `--set`), esecuzione (giri, concorrenza, ripresa, cartella della
  corsa), metriche (gate, filtro, recall, percentili, mediana dei giri, divisione e scelta della soglia), rapporto
  (riepilogo e markdown, confronto con il riferimento). Nessun import di `claude-code` né di API di Node o Bun: i moduli
  ricevono le porte e i file (decisione A1 dell'utente su ICH-496).
- **Moduli usati, non duplicati:** il gate (spec del retain §8) e Jev (§9) come due funzioni separate; la preparazione
  della query, la richiesta di recall con un bank e con più bank, il rerank, il taglio, il filtro e la scelta delle
  memorie (spec del recall §4–§11); il catalogo della config con default e validità (spec della fondamenta). Se una di
  queste funzioni non è chiamabile da sola, la issue del benchmark la rende chiamabile senza cambiarne il comportamento.
- **Porte:** `HttpPort` e `ClockPort` della fondamenta, una porta HTTP per fornitore. Lo script dà un adapter di
  `HttpPort` su `fetch` di Bun e un orologio vero; il timeout della chiamata resta quello di `fetchWithin` (fondamenta
  §8), e l'adapter annulla la richiesta con un segnale che scade un secondo dopo, così `fetchWithin` vince sempre la gara
  e l'annullamento libera solo la richiesta rimasta in volo. L'adapter non segue i redirect: un 3xx arriva al core con il
  suo stato ed è un errore tecnico (review di ICH-496).
- **File della corsa:** un'interfaccia `RunFiles` che il core riceve: elenco di una cartella, creazione con `0700` solo
  se la cartella non c'è, lettura in byte, scrittura con file temporaneo e rinomina (`corsa.json`, `riepilogo.json`,
  `rapporto.md`), aggiunta in fondo (`righe.jsonl`, `grezze.jsonl` creato con `0600`), troncamento a una lunghezza in
  byte. Il core riceve anche le scritture su stdout e stderr, la cartella home, la versione della mod e i testi del
  dataset (con lo sha256 dei byte) e del riferimento di default. Niente store, niente log della mod, niente UI.
- **Script CLI:** uno solo, `bench/main.ts` alla radice del repo, con i sottocomandi del §2, fuori dal codice che Claude
  Code carica: non entra nel manifest e non registra hook. Costruisce porte e file su `node:fs`, passa al core argomenti
  e variabili d'ambiente ed esce con il codice che il core restituisce.
- **Task `mise`** nel `mise.toml` del repo: `bench` lancia lo script con gli argomenti passati
  (`mise run bench -- gate ...`).
- **Dove gira:** sulla VPS, dalla radice del repo, come ogni misura del progetto (`PLAYBOOK.md` §1). Il benchmark del
  recall chiama il server su `127.0.0.1:8888`.

### 2. Comandi

| Sottocomando | Cosa fa |
|---|---|
| `gate [<dir>]` | gate e Jev su `jev2` (§5) |
| `filtro [<dir>]` | filtro sulle 18 domande gold registrate (§6) |
| `recall [<dir>]` | qualità del recall sul server locale (§7) |
| `rapporto <dir>` | ricalcola riepilogo e rapporto di una corsa esistente, senza chiamate |

Opzioni comuni a `gate`, `filtro` e `recall`:

| Opzione | Default | Effetto |
|---|---|---|
| `<dir>` | `~/.local/state/hindsight-mod/bench/<sottocomando>-<AAAAMMGG-hhmmss UTC>` | cartella della corsa; una cartella esistente riprende la corsa (§4) |
| `--giri N` | 3 per `gate` e `filtro`, 1 per `recall` | giri completi del dataset |
| `--concorrenza N` | 4 | chiamate in volo per fornitore, come `--workers 4` della baseline |
| `--set chiave=valore` | — | cambia una chiave del catalogo per questa corsa; si può ripetere |
| `--riferimento <cartella o file>` | §8 | righe con cui confrontare |

`recall` ha anche `--banks <nome>,<nome>` (default `trinity-project`). `rapporto` accetta `--riferimento`.

- `--set` accetta solo le chiavi del catalogo che il sottocomando legge (il rapporto le elenca nella sua testa), con la
  stessa validità della config (fondamenta, ADR 0018). Il valore si legge come JSON se è JSON valido (`0.5`, `false`,
  `["world"]`), altrimenti come stringa; `chiave=` senza valore vuol dire «vuoto», per le chiavi «numero o vuoto»
  del catalogo (oggi `recall_max_results_multibank`, `recall_min_rerank_score` e le quattro `recall_min_*` del payload). Una chiave sconosciuta, una chiave che il sottocomando
  non legge (per esempio `recall_banks`, che `--banks` sostituisce), un valore non valido o una chiave segreta fermano il
  comando con exit 2, prima di ogni chiamata.
- L'ordine dei controlli di `--set`: chiave segreta (il messaggio non ripete il valore), chiave sconosciuta, chiave che
  il sottocomando non legge, poi il valore. `chiave=null` non vale: la config salta `null`, quindi non cambierebbe niente.
- `rapporto <dir>` accetta solo `--set retain_jev_threshold=<valore>`: la soglia di Jev si applica nelle metriche (§5),
  quindi un'altra soglia non chiede nuove chiamate. La soglia data si scrive anche in `corsa.json`; senza
  `--riferimento` `rapporto` usa il riferimento di default e lo nomina in testa (decisione A5 su ICH-496). Su una corsa
  `filtro` o `recall`, che non leggono la soglia, `--set retain_jev_threshold` dà exit 2 prima di ogni scrittura (ICH-497,
  ICH-498). `rapporto`
  esce con i codici del §4: 1 se la corsa ha righe mancanti o 4xx contati.
- Gli altri valori sono i default del catalogo: modello del gate e del filtro, timeout, soglia di Jev, soglie e tetti del
  recall. Il benchmark non legge `/config` né `hindsight-mod.json`.
- Argomenti sconosciuti, sottocomando mancante, numero non valido: messaggio d'uso su stderr ed exit 2. Il messaggio
  non ripete il testo dell'argomento rifiutato, che può essere una chiave scritta nel posto sbagliato: di un flag
  sconosciuto solo il nome prima di un eventuale `=`, di un valore di `--set` non valido solo la chiave (review di
  ICH-496). Una cartella vuota (`gate ""`, per esempio da una variabile non impostata) è un errore d'uso, non la
  cartella di default.

### 3. Chiavi

Il benchmark gira fuori da Claude Code, dove `/config` non esiste: legge le chiavi dall'ambiente, con questi nomi.

| Chiave della mod | Variabile | Serve a |
|---|---|---|
| `openai_api_key` | `OPENAI_API_KEY` | `gate` |
| `typesafe_api_key` | `TYPESAFE_API_KEY` | `gate`, se `retain_jev_enabled` è vero |
| `anthropic_api_key` | `HINDSIGHT_ANTHROPIC_API_KEY` | `filtro`, se `recall_result_filter_enabled` è vero |
| `voyage_api_key` | `VOYAGE_API_KEY` | `recall`, con più di un bank |

- Il benchmark non legge mai `ANTHROPIC_API_KEY` (ADR 0014).
- Prima della prima chiamata il benchmark controlla le chiavi che servono al sottocomando con la config della corsa. Una
  chiave vuota, di soli spazi o assente: messaggio con il nome della variabile su stderr ed exit 2, senza chiamate.
- Le chiavi non finiscono in nessun file della corsa né nel rapporto. Le risposte grezze si salvano senza gli header
  della richiesta. Una chiave che un fornitore ripete nella risposta (per esempio in un diagnostico di un 4xx) diventa
  `[chiave]` in `righe.jsonl` e `grezze.jsonl`: il benchmark la sostituisce in ogni stringa della riga prima di
  serializzarla, nella forma nuda e in quella con l'escape di JSON, che una risposta JSON salvata come testo contiene
  (review di ICH-496).

### 4. Corsa, ripresa ed errori

- **Riga:** l'unità di misura è la coppia (giro, id): una finestra di `jev2` per `gate`, una domanda gold per `filtro` e
  `recall`. Ogni tentativo si aggiunge in fondo a `righe.jsonl` appena finisce (§9).
- **Prima delle chiamate** il benchmark scrive su stdout la cartella della corsa, le righe da fare, quelle già fatte e la
  stima delle chiamate per fornitore; alla fine ripete la cartella, così una ripresa la passa come `<dir>`. Per `gate` la stima di Jev è il numero di finestre da fare, perché Jev parte solo sui `retain` (§5).
- **Esiti di una chiamata:**
  - risposta valida: la riga è completa;
  - risposta non valida (`json`, `format: <campo>`, `refusal`) o `timeout`: è un esito di produzione, la riga è completa
    e l'esito segue la spec di area (gate: `skip` con `gate_error`; Jev: `skip` con `gate_error`; filtro: fail-open;
    recall: errore del §6 o del §7 della spec del recall);
  - `http <stato>` con uno stato 4xx diverso da 401, 403, 408 e 429: è un esito di produzione come il precedente (in
    produzione è un errore del gate o di Jev, fail-open nel filtro, recall o rerank fallito), contato a parte nel
    rapporto. Così una finestra che il fornitore rifiuta sempre non lascia la corsa senza metriche. Con almeno un 4xx
    contato, però, la corsa esce con 1 e il rapporto lo dice in testa («N risposte rifiutate dal fornitore»): un modello
    scritto male o un credito esaurito danno 4xx su ogni chiamata e numeri che sembrano plausibili (tutto fail-open
    somiglia alla riga «senza filtro»);
  - `network`, `http 408`, `http 429` o `http 5xx`: errore tecnico, la riga **non** è completa e si rifà al lancio
    successivo. Vale per ogni fornitore, Voyage compreso. È un errore tecnico anche ogni errore che la tabella non
    nomina (`http 3xx`, `missing_key`, una stringa inattesa: decisione A8 su ICH-496);
  - `http 401` o `http 403`: chiave rifiutata. Il benchmark smette di partire con nuove chiamate, aspetta quelle in volo,
    scrive riepilogo e rapporto ed esce con 2. Dopo lo stop non parte nemmeno Jev di una riga con il gate già fatto:
    quella riga si scrive come tentativo incompleto con Jev `non_partito`, che non è un errore tecnico né una latenza, e
    la ripresa la rifà intera. Una riga mai partita non scrive tentativi (decisione A2 su ICH-496).
  - Ogni tentativo, completo o no, va in `righe.jsonl` (§9) e nelle risposte grezze.
- **Concorrenza:** ogni riga prende il posto del fornitore prima della chiamata e lo rende al suo ritorno, così l'attesa
  in coda non diventa mai timeout né latenza; dopo aver preso il posto ricontrolla lo stop. Le righe partono giro per
  giro: prima tutto il giro 1.
- **Cartella:** una cartella assente o vuota è una corsa nuova; una cartella con `corsa.json` è una ripresa; una cartella
  con altri file e senza `corsa.json`, o con un `corsa.json` o un `righe.jsonl` non valido o illeggibile, o un
  `grezze.jsonl` illeggibile alla ripresa, ferma il comando con exit 2, anche in `rapporto`; la ripresa legge tutti e due
  i file prima di troncarne uno. Il benchmark non
  cambia mai i permessi di una cartella esistente. Tutti i controlli (uso, `--set`, chiavi, dataset, riferimento
  leggibile, compatibilità con `corsa.json`) passano prima di creare la cartella, scrivere `corsa.json` o troncare.
- **Ripresa:** con una cartella esistente il benchmark legge `righe.jsonl` e rifà solo le righe senza un tentativo
  completo. La config della corsa (modelli, soglie, timeout, bank, dataset con il loro sha256, giri) sta in `corsa.json`:
  se il lancio chiede una config diversa, il benchmark si ferma con exit 2 e dice quale valore cambia. Un flag omesso vale
  il suo default, quindi conta come un valore chiesto (decisione A4 su ICH-496). Fanno eccezione
  `retain_jev_threshold`, che si applica nelle metriche e non entra nel confronto (il lancio la scrive in `corsa.json`,
  così `rapporto` usa la soglia dell'ultimo riepilogo), e `--giri`, che può solo crescere: i giri in più si aggiungono,
  gli altri restano; un numero minore ferma il comando con exit 2. `--concorrenza` non sta in `corsa.json`. Una riga
  scritta a metà in fondo al file (corsa interrotta durante la scrittura) conta come mancante: prima di aggiungere, il
  benchmark tronca il file dopo l'ultimo a capo, contando in byte; lo stesso vale per `grezze.jsonl`. `rapporto` e
  `--riferimento` saltano la riga a metà senza troncare.
- **Nessun retry** dentro la corsa: un errore tecnico aspetta il lancio successivo.
- **Interruzione** (Ctrl+C): le righe già scritte restano; il benchmark esce con 130 senza riepilogo.
- **Exit code:**
  - 0: tutte le righe complete; riepilogo e rapporto scritti;
  - 1: alcune righe senza esito per errori tecnici, oppure almeno un 4xx contato; riepilogo e rapporto scritti lo
    stesso, con l'avviso («misura incompleta: N righe mancanti», «N risposte rifiutate dal fornitore») in testa al
    rapporto e su stdout;
  - 2: uso sbagliato, chiave mancante o rifiutata (401, 403), dataset mancante o non valido, bank assente o server
    irraggiungibile nel controllo dei bank (§7), config diversa dalla corsa ripresa.
- La qualità non cambia mai l'exit code: nessuna soglia di superamento (decisione dell'utente del 2026-11-14).

### 5. Benchmark `gate`

**Dataset:** `fixtures/jev2/windows.jsonl` (200 finestre, campi `id` e `content`), `fixtures/jev2/retain_labels.jsonl`
(campo `expected_action`: 67 `retain`, 133 `skip`), `fixtures/jev2/split.json` (metà `selezione` e `controllo`, 100
finestre ciascuna). Il benchmark controlla che i tre file abbiano gli stessi 200 id; altrimenti exit 2.

**Per ogni riga:**

1. **Gate** con la richiesta del §8 della spec del retain: contenuto = `content` della finestra, nessun candidato
   (MEMORIE = `(none)`), Jev spento nella chiamata. La riga tiene azione, motivo, numero di `durable_claims`, latenza,
   esito (valida, non valida, timeout) e `usage` della risposta.
2. **Jev** con la richiesta del §9 della spec del retain, solo se `retain_jev_enabled` è vero e l'azione del gate è
   `retain`, come in produzione. La riga tiene la F1, le 10 probabilità, la latenza, l'esito e il campo `model` della
   risposta (oggi `jev-1.14.0`).

La soglia di Jev si applica dopo, nelle metriche: così la stessa corsa dà i numeri a ogni soglia. La regola è quella
della spec del retain §9: con F1 strettamente minore della soglia l'azione diventa `skip` con `jev_rejected`; un esito
di produzione di Jev diverso da una risposta valida (§4: risposta non valida, timeout, 4xx contato) dà `skip` con
`gate_error`. Il gate conta come `retain` anche con il context vuoto: il benchmark misura l'azione, non il consenso, che
in produzione trasforma quel caso in una domanda (spec del retain §10).

**Metriche**, per giro e poi mediana dei giri, come ICH-170, ICH-186 e ICH-194:

- `retain` = finestre con azione finale `retain`; `tp` = di queste, quelle con etichetta `retain`;
- precisione = `tp / retain`; copertura = `tp / finestre con etichetta retain`;
- le `uncertain` restano fuori dalla precisione e contano come mancate nella copertura;
- falsi `retain` = `retain − tp`; `uncertain`; respinte da Jev (`jev_rejected`); risposte non valide; timeout; errori;
- latenza del gate p50 e p95 sulle chiamate del gate (un errore di Jev non la cambia); latenza di Jev p50 e p95 sulle
  chiamate di Jev; le latenze seguono il §8 (tutte le chiamate di tutti i giri);
- tre viste: **gate senza Jev**, **gate con Jev alla soglia della config** (0.49) e la **curva**: per ogni soglia
  `i/100` con `i` da 0 a 100 (calcolata come divisione, non come somma di passi da 0,01), precisione, copertura e
  `retain` su tutto `jev2`, su `selezione` e su `controllo`;
- precisione e copertura sono percentuali con un decimale; i conteggi della mediana sono la mediana colonna per colonna
  dei giri;
- **precisione assente** quando `retain` è 0 (in JSON `null`, nel rapporto `—`); copertura assente se le finestre con
  etichetta `retain` sono 0. Un valore assente non entra nella mediana; una mediana senza valori è assente.
- **Jev spento** (`retain_jev_enabled` falso): il benchmark dà solo la vista senza Jev. Vista con Jev, curva e scelta
  della soglia sono assenti, anche nel confronto.

**Scelta della soglia** (ADR 0015), sulla metà `selezione`:

1. per ogni soglia della griglia, mediana dei giri di precisione e copertura come rapporti esatti (da 0 a 1), senza
   arrotondare;
2. copertura minima = copertura su `selezione` del **riferimento** (§8) con Jev alla soglia di **default del catalogo**
   (0.49), mai al valore di `--set`: così una soglia provata con `--set` non si conferma da sola. È la «copertura di
   oggi» dell'ADR 0015, che oggi è luna + Jev 0.49; sulle righe di luna di ICH-194 vale 47,1%, uguale a quella a 0.47
   (ADR 0021). Il riferimento di default sono le righe di luna di ICH-194, quindi la copertura minima viene da luna anche
   quando la corsa prova un altro modello con `--set`, come in ICH-194. Con la copertura minima assente (riferimento
   senza giri completi o con Jev spento) la soglia scelta è assente;
3. vince la precisione più alta tra le soglie con precisione e copertura presenti e copertura maggiore o uguale alla
   minima (tolleranza 1e-12); a parità di precisione la copertura più alta; a parità di tutte e due la soglia più bassa;
   nessuna soglia candidata → soglia scelta assente;
4. il rapporto mostra la soglia scelta con i numeri su `selezione`, su `controllo` e su tutto `jev2`, ognuno con il
   riferimento alla stessa soglia e la differenza (review di ICH-496), accanto alla
   soglia della config e alla copertura minima con il riferimento, il suo `retain_gate_model` e la soglia da cui viene.
   Se il modello del riferimento è diverso dal default del catalogo, il rapporto lo dice in testa: la minima non è più
   «la copertura di oggi». Il benchmark non cambia la config: cambiare la soglia
   è un cambio di logica (ADR 0015).

### 6. Benchmark `filtro`

**Dataset:** le 18 registrazioni di `fixtures/hs-golden/` con gruppo `gold-trinity` (una per domanda, un bank) e
`fixtures/benchmark/gold_questions.json` per i pattern.

- Le righe di `fixtures/hs-golden/esiti.jsonl` con `group` `gold-trinity` e `rec` vero danno la domanda (`id`, per
  esempio `q01`) e il file (`file`), che sta in `fixtures/hs-golden/hindsight-recall/<file>`.
- Nella registrazione: il prompt è `stdin.prompt`; la risposta del server è `response_body` della voce di `http` con
  `url` che finisce con `/memories/recall`, e le memorie sono il suo campo `results`. L'altra voce di `http` è la
  chiamata del filtro del legacy a OpenAI e non si usa.
- In `gold_questions.json` ogni voce di `queries` ha `id`, `query`, `expected` (le espressioni regolari della
  pertinenza) e `min_hits`.
- Lo sha256 del dataset copre `esiti.jsonl`, i 18 file delle registrazioni e `gold_questions.json`.
- Il benchmark controlla che le domande siano 18 e che ogni registrazione abbia la sua domanda gold e una voce di recall
  con `results`; altrimenti exit 2. Danno exit 2 anche, prima di ogni scrittura, una memoria con `text` vuoto o non
  stringa, un pattern che non compila come espressione regolare e una registrazione che manca o non si legge (ICH-497).
- `--set` accetta le chiavi che query, taglio, filtro e scelta leggono: `recall_max_prompt_chars`, `recall_max_results`,
  `recall_result_filter_enabled`, `recall_result_filter_model`, `recall_result_filter_timeout`,
  `recall_result_filter_threshold`, `consent_recall_high`, `consent_recall_medium`. Non `recall_min_prompt_chars`: la
  soglia del §4 della spec del recall decide se fare il recall, non com'è la query (ICH-497).

**Per ogni riga:**

1. query = la preparazione del prompt della spec del recall (§4) sul prompt della registrazione;
2. risultati = le memorie della risposta registrata del server, tagliate a `recall_max_results` (§9 della spec del
   recall), come in ICH-194 (54 candidati con i default);
3. **filtro** con il §10 della spec del recall: bypass, richiesta ad Anthropic, validazione, fail-open;
4. **scelta** con il §11 della spec del recall e i valori di `consent_recall_high` e `consent_recall_medium` della corsa;
   con i default: bypass e `high` entrano, le `medium` diventano la domanda di consenso solo se non entra niente, il resto
   cade. Il benchmark non apre domande: le memorie da chiedere sono «proposte».

La riga tiene, per ogni risultato, indice, pertinenza, bypass, classe e destino (iniettata, proposta, caduta), più la
latenza del filtro, l'esito, l'eventuale errore del fail-open e `usage`. Nessun testo di memoria.

**Pertinenza** (come il legacy e ICH-194): un risultato è pertinente se almeno `max(1, min_hits)` pattern della domanda
trovano una corrispondenza nel testo in minuscolo, con ogni pattern di `expected` in minuscolo usato come espressione
regolare.

**Metriche**, per giro e poi mediana dei giri: iniettate e iniettate pertinenti (con la percentuale), pertinenti perse
(pertinenti cadute), domande di consenso (righe con almeno una proposta), proposte, proposte pertinenti, domande senza
nessuna pertinente iniettata, fail-open. Latenza del filtro p50 e p95 ed errori per tipo seguono il §8. Il rapporto
riporta anche la riga fissa «senza filtro», dai giri completi: tutti i risultati iniettati (32 pertinenti su 54 con il
dataset di oggi).

- **Proposte** (decisione dell'utente su ICH-497): tutte le memorie che la scelta del §11 manda alla domanda di
  consenso. Con i default sono solo medium, come «medium proposte» di ICH-194; con `consent_recall_high` `ask` sono anche
  bypass, high, fail-open e filtro spento. Iniettate, proposte e cadute danno sempre il numero dei risultati.
- La percentuale delle iniettate pertinenti si calcola nel giro, con un decimale, poi entra nella mediana come le altre
  colonne (come la precisione del §5); con 0 iniettate è assente.
- Una risposta del filtro con `stop_reason` `refusal` è una risposta non valida (§4): riga completa, fail-open.
- Una riga senza chiamata (filtro spento, nessun candidato dopo i bypass) è completa e non scrive risposte grezze.
- Il riferimento ricalcola il destino con la config della corsa e la scelta del §11 di produzione, anche quando è la
  cartella di un'altra corsa (§8, «stessa config»): una riga senza chiamata o con un esito diverso da una risposta
  valida ha tutti i risultati automatici. Il rapporto avvisa in testa se `recall_max_results` del riferimento è diverso
  da quello della corsa; per le righe di ICH-194 vale 3.

### 7. Benchmark `recall`

**Dataset:** le 18 domande di `fixtures/benchmark/gold_questions.json`, come sono (decisione dell'utente del
2026-11-14). Il rapporto segnala che `q02` chiede l'embedder «ora in produzione» e si aspetta ZeroEntropy, spento il
2026-09-04; `q01` e `q14` chiedono fatti storici. Una correzione futura delle domande sarà un dataset nuovo, con un nome
nuovo.

**Bank:** quelli di `--banks`, nell'ordine dato; non quelli risolti dal repo. Con un bank vale il §6 della spec del
recall, con più bank il §7 (ricerche in parallelo, doppioni, rerank Voyage, soglia, alternanza). Prima della prima
domanda il benchmark legge l'elenco dei bank con `GET <api_base>/banks` (default della fondamenta,
`http://127.0.0.1:8888/v1/default`), pagina per pagina con `limit` e `offset` fino a `total`, timeout `recall_timeout`
per pagina, e controlla che ogni nome di `--banks` sia un `banks[].bank_id` (non `name`, che è il nome mostrato e può
essere `null`). Un bank assente o un server che non risponde fermano il comando con exit 2. Il benchmark non manda mai
richieste su `<api_base>/banks/<nome>` diverse dal recall: il contratto ha `PUT` su quel percorso, che crea il bank.

**Per ogni riga:** query = §4 della spec del recall sulla domanda; recall con il payload del §5; poi rerank e taglio dei
§7 e §9. Il filtro non gira: lo misura `filtro`. Il benchmark manda solo richieste di recall al server: nessuna
scrittura. La riga tiene, per ogni bank, il numero di risultati, la latenza e l'errore (con un bank, l'errore del recall);
per la lista finale, la pertinenza di ogni posizione; `nel_server` (vero se una lista dei bank, intera, ha un risultato
pertinente); `merge`, `rerank_error` e la latenza totale.

**Metriche**, per giro e poi mediana dei giri come gli altri benchmark, con `K` = numero massimo di risultati della lista
finale (`recall_max_results` con un bank, `max_n` con più bank) e `n` = 18:

- `rango` = posizione (da 1) del primo risultato pertinente nella lista finale; assente se non ce n'è;
- MRR = somma di `1/rango` sulle domande con un rango, diviso `n`;
- R@k = domande con `rango ≤ k` diviso `n`, per k = 1 e k = 3, solo se k ≤ K (il legacy contava R@3 anche con K = 1);
- trovate in K = domande con un rango;
- trovate nel server = domande con `nel_server` vero: almeno un risultato pertinente in una qualsiasi lista dei bank
  così come il server la restituisce, prima del taglio per bank a `recall_per_bank_candidates`, dei doppioni, del rerank e
  del taglio finale;
- risultati medi nella lista finale.
- Fuori dalla mediana dei giri (§8): errori per tipo e latenza del recall p50 e p95, cioè la latenza totale della riga
  (dalla prima richiesta al taglio finale, rerank compreso).
- MRR e R@k con 3 decimali; pertinenza come il §6.

**Decisioni approvate con il piano di ICH-498 (2026-12-15):**

- `--set` accetta le chiavi di query, payload, timeout, più bank e taglio: `recall_max_prompt_chars`, `recall_budget`,
  `recall_max_tokens`, `recall_tags`, `recall_tags_match`, `recall_types`, `recall_include_entities`, le quattro
  `recall_min_*` del payload, `recall_timeout`, `recall_rerank_timeout`, `recall_per_bank_candidates`,
  `recall_max_results`, `recall_max_results_multibank`, `recall_min_rerank_score`. Non `recall_banks` (la sostituisce
  `--banks`), non `recall_min_prompt_chars` (decide se fare il recall, come in `filtro`), non `api_base`, né le chiavi di
  filtro e consenso, che non girano.
- `api_base` resta il default del catalogo e sta in `corsa.json` e in testa al rapporto: un URL con credenziali non
  finisce mai nei file della corsa.
- `--banks` alla lettera: niente `auto` o `core` risolti, niente spazi tolti. Un nome vuoto, `.`, `..`, un doppione o un
  `--banks` ripetuto sono errori d'uso. I bank, nello stesso ordine, sono config della corsa: alla ripresa un elenco
  diverso dà exit 2.
- `--concorrenza` conta le righe in volo: un posto per riga copre le ricerche dei bank, in parallelo come in
  produzione, e il rerank. Con B bank il server riceve fino a N×B ricerche insieme, Voyage al massimo N chiamate.
- Elenco dei bank con `limit=1000`, il massimo del contratto; la lettura si ferma a `offset ≥ total` o a una pagina
  vuota. Una corsa senza righe da fare non chiama il server, nemmeno per l'elenco.
- Esiti (§4) per ogni ricerca e per il rerank: risposta valida, `timeout`, `json` e 4xx contato sono esiti di
  produzione (con un bank lista vuota, con più bank quel bank vale vuoto o il rerank fallisce come nel §7 della spec del
  recall); `network`, 408, 429, 5xx ed errori sconosciuti lasciano la riga incompleta e, con più bank, il rerank non
  parte; 401 e 403 fermano la corsa. Una chiamata che lo stop non fa partire è `non_partito`: riga incompleta, nessuna
  grezza, nessuna latenza.
- Il numero di risultati di un bank è la lista intera del server, prima del taglio a `recall_per_bank_candidates`. Una
  risposta fuori formato vale come in produzione: lista vuota, `nel_server` falso.
- La riga tiene anche, per il rerank, esito, errore, latenza e `usage.total_tokens` di Voyage, che il rapporto somma come
  «Token: Voyage». La latenza della riga parte dal posto preso.
- `k` di `corsa.json` deve coincidere con quello che config e bank danno; altrimenti il file non è valido. Il
  riferimento usa il suo K: R@3 è assente se il suo K è minore di 3; un K diverso dà l'avviso e il confronto resta.

### 8. Riferimento e rapporto

- **Il riferimento sono righe, non numeri:** il benchmark ricalcola le metriche del riferimento con lo stesso codice,
  la stessa config (soglia di Jev compresa) e lo stesso metodo dei percentili della corsa. Così ogni vista ha il suo
  confronto, anche a 0.49, che `riepilogo.json` di ICH-194 dà solo sulle due metà.
- **Riferimento di default:** per `gate` le righe di `doc/benchmark-modelli/gate.jsonl` con `modello` `luna`; per
  `filtro` le righe di `doc/benchmark-modelli/filtro.jsonl` con `modello` `haikuapi` (ICH-194, 3 giri). Il benchmark le
  converte con la tabella qui sotto; i file di ICH-194 non cambiano. Per `recall` non esiste ancora un riferimento sul
  recall della mod: senza `--riferimento` il rapporto mostra solo i numeri della corsa. Il ticket di verifica conserva la
  prima corsa del recall come riferimento (`corsa.json` e `righe.jsonl`).
- `--riferimento` accetta la cartella di una corsa del benchmark (ne legge `righe.jsonl` e `corsa.json`) o, per `gate`
  e `filtro`, uno dei due file di ICH-194, sempre con il `modello` del default (`luna`, `haikuapi`). Una cartella o un
  file che non si legge, o di un altro sottocomando: exit 2.
- **Riferimento diverso dalla corsa:** se dataset (sha256), bank o `K` del riferimento differiscono da quelli della corsa,
  il rapporto lo dice in testa; il confronto resta.
- **Conversione delle righe di ICH-194:**

  | ICH-194 | Riga della mod |
  |---|---|
  | `gate.jsonl`: `giro`, `id` | giro, id |
  | `verdetto`, `motivo`, `latenza_ms` | azione, motivo e latenza del gate |
  | `non_valida` vero | esito «non valida», azione `skip`, motivo `gate_error` |
  | `errore` senza `non_valida` | esito di produzione con errore, azione `skip`, motivo `gate_error` |
  | `jev.f1`, `jev.latenza_ms`, `jev.errore` | Jev della riga, **solo** se `verdetto` è `retain` (ICH-194 chiamava Jev su ogni finestra; la mod solo sui `retain`); `model` = `jev-1.14.0` per tutte le righe, da `riepilogo.json` (`riproduzione_baseline.versioni_jev`, se ha una sola versione) |
  | modello del gate | il letterale `gpt-5.6-luna`, non il default del catalogo |
  | `filtro.jsonl`: `giro`, `domanda`, `latenza_ms` | giro, id, latenza del filtro |
  | `candidati[]`: `indice`, `pertinente`, `bypass`, `classe` | risultati della riga; il destino si ricalcola con la scelta del §6 e la config della corsa |
  | `fallito` vero | fail-open con esito di produzione con errore: tutti i risultati automatici, la latenza conta |

  Le righe di ICH-194 non hanno `usage` né tentativi falliti: token ed errori tecnici del riferimento sono assenti.
  Non hanno nemmeno lo sha256 del dataset: il rapporto lo dice in testa con una nota fissa e controlla che ogni giro
  del riferimento abbia gli stessi id della corsa; un giro diverso è un avviso, come un dataset diverso (decisione A6 su
  ICH-496). Etichette e metà delle righe di ICH-194 vengono dall'elenco della corsa. `--riferimento` con un file di
  ICH-194 legge `riepilogo.json` nella stessa cartella.
- **Confronto:** per ogni metrica presente nella corsa e nel riferimento, il rapporto mostra corsa, riferimento e
  differenza (in punti per le percentuali, in unità per i conteggi, in ms per le latenze). Con un valore assente da una
  delle due parti la differenza è assente. Nessun giudizio: niente PASS, niente FAIL.
- **Corse incomplete:** un giro con almeno una riga mancante è incompleto. Le metriche di qualità (precisione,
  copertura, curva, soglia scelta, conteggi del filtro, MRR, R@k) usano solo i giri completi; se non ce n'è nessuno sono
  assenti. Righe mancanti, errori tecnici, 4xx contati, token e versioni di Jev usano tutti i tentativi di
  `righe.jsonl`; le latenze usano solo le chiamate con un esito di produzione (valida, non valida, timeout, 4xx contato),
  mai `network`, 408, 429 o 5xx, come le righe di ICH-194, in tutti i tentativi e con il numero di chiamate accanto
  (decisione A7 su ICH-496). Lo stesso vale per il riferimento. Le metriche di qualità usano l'elenco degli id di
  `corsa.json`, non i fixture correnti (decisione A3 su ICH-496).
- **Versioni di Jev:** il rapporto elenca i valori di `model` delle risposte di Jev con il numero di chiamate; se il
  riferimento ha una versione diversa, lo dice in testa. Una versione assente da una delle due parti non è diversa.
- **Testa del rapporto:** sottocomando, data UTC, versione della mod e data di inizio da `corsa.json` (il manifest al
  primo lancio, non quello corrente), config della corsa (le chiavi lette, senza segreti), dataset con sha256, giri,
  righe complete e mancanti, errori tecnici di tutti i tentativi (anche delle righe poi rifatte), token per fornitore
  (ingresso e uscita da `usage`), versioni di Jev, riferimento usato. Se
  i lanci della stessa corsa hanno versioni della mod diverse, lo dice in testa. Il rapporto non calcola costi: il
  listino cambia.
- **Percentili:** un metodo solo, a rango più vicino: valore in posizione `ceil(p/100 · n)` (da 1) della lista ordinata;
  nessun valore → assente. Mediana dei giri = percentile 50 dei valori non assenti, colonna per colonna.
- **Latenze:** p50 e p95 su tutte le chiamate di tutti i giri, non mediana dei giri (come il filtro di ICH-194; il gate
  di ICH-194 usava la mediana dei giri, quindi i suoi numeri pubblicati non si confrontano: il riferimento si ricalcola).

### 9. File della corsa

Nella cartella della corsa:

| File | Contenuto | Testo delle finestre o delle memorie |
|---|---|---|
| `corsa.json` | sottocomando, config, dataset con sha256, giri, bank, `K` e `api_base` (per `recall`), versione della mod, data di inizio, i lanci (data e versione della mod di ognuno), per `gate` gli id con etichetta e metà | no |
| `righe.jsonl` | una riga JSON per tentativo (§5, §6, §7): id, giro, completa sì o no, esiti, errori tecnici, numeri, etichette (per `gate` anche la metà, `selezione` o `controllo`), `usage` e `model` presi al momento della chiamata; per ogni (giro, id) vale l'ultimo tentativo completo | no |
| `grezze.jsonl` | ogni chiamata, scritta al suo ritorno: riga (giro e id), fornitore, richiesta senza header, stato, corpo della risposta, latenza, esito, errore; in timeout esito `timeout` e nessun corpo, anche se la risposta arriva dopo | sì |
| `riepilogo.json` | tutte le metriche, la curva delle soglie, il confronto con il riferimento | no |
| `rapporto.md` | il rapporto in markdown, uguale a quello su stdout | no |

- La cartella sta fuori dal repo per default. `corsa.json`, `righe.jsonl`, `riepilogo.json` e `rapporto.md` si possono
  copiare nel repo (per esempio in `doc/`), come `doc/benchmark-modelli/` di ICH-194, e bastano a `rapporto` e a
  `--riferimento`; `grezze.jsonl` no.
- L'elenco degli id di `corsa.json` ha 200 id diversi; alla ripresa sono gli id del dataset. Altrimenti `corsa.json`
  non è valido ed è exit 2 (review di ICH-496).
- Il benchmark crea la cartella con permessi `0700`, solo se non c'è, e `grezze.jsonl` con `0600`. Le chiavi non
  finiscono in nessuno dei cinque file.

### 10. Rapporto con il legacy

| Legacy | Mod |
|---|---|
| `retain_gate_jev_bench.py` e `hindsight_retain_gate_bench.py --evaluate`, senza duplicati | `gate`: catena di produzione, Jev solo sui `retain`, curva da 0 a 1, scelta dell'ADR 0015 al posto della griglia fissa da 0.41 a 0.53 |
| `hindsight_recall_result_filter_bench.py` (giudice LLM, input perso) | `filtro`: domande gold registrate, pertinenza con le regex, nessun giudice (ICH-194) |
| `hindsight_recall_quality_bench.py` (un bank grezzo, R@3 fisso) | `recall`: recall della mod, R@k solo con k ≤ K |
| `hindsight_embed_bench.py` | resta in Trinity accanto al server (ADR 0021) |
| duplicati, `--compare-content`, `--claims`, `--build-corpus`, `retain_gate_jev_dataset.py` | non passano (ADR 0021) |
| exit 0 anche con il 100% di errori | exit 1 con righe mancanti per errori tecnici |
| tre metodi di percentile | rango più vicino |
| chiavi dall'ambiente | chiavi dall'ambiente, con `HINDSIGHT_ANTHROPIC_API_KEY` per Anthropic |

Nel bench di Jev la regola di produzione aveva solo una griglia fissa (0.41, 0.44, 0.47, 0.50, 0.53); il costo
`2·fp + fn` sceglieva le regole sui singoli claim (ICH-164), che non passano. Il benchmark del gate usa la regola
dell'ADR 0015, già usata da ICH-194: è la regola che l'utente ha approvato per la soglia di oggi.

## Decisioni sui test

- **Un buon test** guarda solo il comportamento esterno di un modulo: dato un dataset e le risposte delle porte finte,
  controlla le richieste fatte, le righe, il riepilogo e l'exit code. Non guarda funzioni interne.
- **Punto unico: core dei benchmark con `bun test`** e porte finte, approvato dall'utente il 2026-11-14. Niente rete,
  niente server, niente attese vere. Lo script CLI non ha test propri: lo prova la prima corsa vera nel ticket di verifica.
  - **gate:** richiesta uguale a quella del §8 della spec del retain per una finestra (MEMORIE `(none)`); Jev chiamato
    solo sui `retain` e mai con `retain_jev_enabled` falso; F1 uguale alla soglia (resta `retain`) e appena sotto
    (`jev_rejected`); errore e timeout di Jev → `gate_error`; risposta non valida del gate → `gate_error` e riga
    completa; `http 400` → esito di produzione contato, riga completa, exit 1 e avviso; `network`, `http 429` e `http 500` → riga
    mancante ed exit 1; `http 401` → stop ed exit 2; `model` di Jev registrato; curva con soglie `i/100`;
  - **filtro:** 3 risultati tagliati da più risultati registrati; bypass a 0,8 esatto senza chiamata; scelta con i default
    e con `consent_recall_medium` `drop`; fail-open → tutte iniettate e contate; pertinenza con `min_hits` 1 e 2, maiuscole
    nel testo e nel pattern;
  - **recall:** un bank (nessuna chiamata a Voyage); due bank con rerank; rerank fallito con soglia (lista vuota, rango
    assente); Voyage con `http 500` → riga mancante; bank assente e elenco paginato su due pagine (`total` 150) → exit
    2 senza recall; R@3 assente con K = 1; «trovate nel server» con il pertinente oltre `recall_per_bank_candidates`;
    nessuna richiesta diversa da `GET <api_base>/banks` e dal recall;
  - **corsa:** ripresa che rifà solo le righe mancanti; riga scritta a metà in fondo e ripresa che non rovina la riga
    nuova; config diversa → exit 2; `retain_jev_threshold` diversa e `--giri` cresciuto → ripresa ammessa; chiave mancante
    → exit 2 senza chiamate; `--set` con chiave sconosciuta, chiave non letta dal sottocomando, valore non valido, valore
    JSON, valore vuoto e chiave segreta; `rapporto --set retain_jev_threshold`; stima delle chiamate su stdout; nessuna
    chiave in `corsa.json`, `righe.jsonl`, `grezze.jsonl` e `rapporto.md`;
  - **rapporto:** confronto con differenze e segni; metrica assente nel riferimento o nella corsa (differenza assente);
    riferimento ricalcolato alla soglia della corsa; copertura minima dal riferimento alla soglia di default con un
    modello diverso e con `--set retain_jev_threshold=0.55` (la minima resta 47,1%); avviso con dataset, bank o `K`
    diversi; conversione delle righe di ICH-194 secondo la tabella del §8;
    versione di Jev diversa segnalata; avviso «misura incompleta»; percentile a rango più vicino con 1, 2 e 20 valori;
  - **casi limite:** un giro con una riga mancante e un giro senza righe (metriche di qualità solo dai giri completi,
    assenti senza giri completi); tutte le finestre `skip` (precisione assente, soglia scelta assente); Jev spento (solo
    la vista senza Jev, curva e soglia assenti).
- **Vettori di contratto: i dati di ICH-194**, dentro il punto unico.
  - Le righe di `doc/benchmark-modelli/gate.jsonl` con `modello` `luna`, passate alle metriche del gate, devono dare i
    numeri di `riepilogo.json`: con Jev 0.47 precisione 69,2% e copertura 52,2% con 16 falsi `retain` (`gate`, `luna +
    Jev 0.47`); senza Jev 43,6% / 86,6%; sulla metà `selezione`, con copertura minima da 0.47 o da 0.49 (47,1% in tutti e
    due i casi), la scelta deve dare 0.49, con 70,8% / 47,1% su `selezione` e 83,3% / 51,5% su `controllo`
    (`soglia_jev.luna`); i 22 punti di `soglia_jev.luna.curva` devono coincidere con i punti della curva della mod **su
    `selezione`** alle stesse soglie. Su tutto `jev2` con Jev 0.49: 76,2% / 47,8% con 10 falsi
    (`doc/benchmark-modelli.md` §4). Latenze su tutte le chiamate: gate 5499 / 8386 ms (600), Jev sulle righe `retain`
    211 / 292 ms (400).
  - Le righe di `doc/benchmark-modelli/filtro.jsonl`, per ogni modello, devono dare le mediane di `riepilogo.json`: per
    luna 41 iniettate di cui 28 pertinenti, 4 perse; per Haiku via API 33 di cui 27, 5 perse; latenza p50 / p95 su tutte
    le chiamate: luna 1950 / 3389 ms, Haiku via API 1528 / 3489 ms.
  - La latenza del gate di `riepilogo.json` (5613 / 8294 ms) è una mediana dei giri: non è un vettore (§8, «Latenze»).
  - Il test converte le righe di ICH-194 con la tabella del §8; i file di `doc/benchmark-modelli/` non cambiano.
- **Dataset veri nei test:** i test leggono `fixtures/jev2/` e `fixtures/benchmark/gold_questions.json` per controllare
  i conteggi (200 finestre, 67/133, metà da 100, 18 domande) e lo sha256 nel file della corsa.
- **Mai** rete, server Hindsight, OpenAI, TypeSafe, Anthropic o Voyage nei test; mai scritture nei bank.
- **Esempi già nel repo:** `spike/ich-194/test/analisi.test.ts` (metriche e scelta della soglia), le decisioni sui test
  delle spec di retain e recall.
- **Comando unico:** `mise run test-mod`. I test di `bun` si chiamano `*.spec.ts` (`spec/ticket-m2-m6.md`, «Regole della
  suddivisione»).

## Fuori perimetro

- Il benchmark degli embedding: resta in Trinity, accanto alla config del server (ADR 0021).
- Il controllo dei duplicati del gate (target exact e semantic, guardie): serve un bank popolato apposta. I duplicati da
  overlap e da evento ripetuto li prova il ticket 38 sul comportamento, non con un benchmark.
- Il confronto dei contenuti con `dry-run-extract` (ICH-149, ICH-162), Jev sui singoli claim (ICH-164), la costruzione
  del corpus e del dataset `jev2`: studi chiusi o dataset già congelati in `fixtures/` (ADR 0021).
- Un giudice LLM dell'utilità delle memorie.
- Un recall nuovo nel benchmark del filtro: usa i risultati registrati il 2026-10-21, così i giri restano confrontabili.
- Soglie di superamento e decisioni automatiche sul passaggio a `live`.
- Costi in dollari, tetti di spesa e una modalità di prova senza chiamate: il rapporto dà le chiamate previste e i token.
- Benchmark di più modelli nella stessa corsa: una variante si prova con `--set` in una corsa a parte.
- Un benchmark del reranker Voyage da solo e i tempi del turno intero: le latenze di produzione le misura il ticket 36.
- Il benchmark sul PC: le misure si fanno solo sulla VPS.

## Note

- **Ticket proposti** per il secondo giro di `/trinity:to-tickets`, prima dei ticket di verifica 36 e 38:
  - benchmark `gate`, con corsa, ripresa, rapporto e task `mise` (bloccato da 21, Jev);
  - benchmark `filtro` (bloccato da 13, filtro, e dal ticket del `gate`, che porta corsa e rapporto);
  - benchmark `recall` (bloccato da 14, più bank, e dal ticket del `gate`).
  Il ticket 36 diventa bloccato da `filtro` e `recall`, il 38 da `gate`.
- **Rimozione del legacy:** gli script Python dei benchmark del gate, di Jev, del dataset, del filtro e della qualità del
  recall, con `test_hindsight_retain_gate_bench.py` e la verifica testuale di `test_hindsight_check_migrated.py`, si
  tolgono da Trinity dopo la prima corsa completa dei benchmark della mod. `hindsight_embed_bench.py`, i suoi due corpus e
  il task `embed-bench` restano (ADR 0021).
- **Prima corsa:** `gate` con i default fa circa 600 chiamate al gate e circa 400 a Jev in 3 giri (in ICH-194 luna diceva
  `retain` su circa 130 finestre su 200 prima di Jev); `filtro` fa al massimo 18 chiamate per giro (una per domanda, 54 in 3 giri); `recall` 18 recall per
  bank e, con più bank, 18 chiamate a Voyage.
- **Jev:** la mod chiama `jev-latest`, come il legacy e la spec del retain. Fissare una versione è un cambio di logica
  del retain, fuori da questa spec; il benchmark la registra.
- **Bank:** il 2026-11-14 il server ha `trinity-project` e `hindsight-mod`, e non ha `Bank_test1` né `Bank_test2`. Le
  domande gold parlano di fatti del bank `trinity-project`.
- **Provati in ICH-496 (2026-12-15):** `fetch` di Bun con `AbortSignal.timeout` come adapter di `HttpPort`, contro un
  server locale, dà gli esiti della porta della mod (2xx, `http <stato>`, `timeout` da `fetchWithin`, `network`); una
  chiamata vera a TypeSafe risponde con il campo `model` (`jev-1.14.0`) e `usage` con `input_tokens` e `output_tokens`.
  La prima corsa vera del benchmark resta al ticket di verifica.
