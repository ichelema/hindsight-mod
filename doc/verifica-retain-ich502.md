# Verifica di retain e consenso della mod (ICH-502)

Rapporto prima del passaggio a `live` del retain (ICH-508): shadow, benchmark del gate, consenso in sessioni vere e
resilienza. Un comportamento senza prova è UNVERIFIED.

| Ambiente | Valore |
|---|---|
| Macchina | VPS `ov-beb073` (Arch Linux), server Hindsight 1.4.1 su `127.0.0.1:8888` |
| Claude Code | 2.1.358, aggiornamento automatico spento |
| Mod | `hindsight-mod` 0.1.0, codice di `master` `0099c58` (il branch non cambia la mod) |
| Prove di laboratorio | 2026-12-30, 18:11–18:49 UTC, bank usa-e-getta `hsmod-prova-ich502`; contatori e gate sovrapposti 19:24–19:27 UTC, in `shadow`, dopo la prima review |
| Uso vero | da fare (§6) |
| Strumenti | `spike/ich-502/` |

## 1. Esito per criterio

| Criterio della issue | Esito | Prova |
|---|---|---|
| `pg_dump` prima della prima scrittura e della cancellazione del bank | PASS | §2, §8 |
| Shadow: nessuna scrittura, domanda o riga; cadenza uguale a `live`; contatore − 1 dopo un errore | PASS in laboratorio | §3 |
| Latenza del gate e di Jev nell'uso reale, accanto al legacy | UNVERIFIED fino all'osservazione | §6 |
| Prima corsa di `gate` con stima e consenso; file della corsa in `doc/` | fatta: qualità come il riferimento, soglia da confermare | §5 |
| Consenso: Sì, No, context cambiato, pannello e fascia, riavvio, prompt nuovo, riga di stato, `/exit`, domande perse | PASS, con i finding F2 e F3 | §4 |
| Doppioni da sovrapposizione e da evento ripetuto | evento ripetuto PASS; sovrapposizione: finding F1 e F5 | §4 |
| Due sessioni sullo stesso store: domande e contatori separati | PASS | §4 |
| Reload con una domanda aperta e con il gate in volo | PASS | §4 |
| Esc durante il gate | PASS | §4 |
| `claude -p` e subagenti | PASS | §4 |
| Config finale scelta dall'utente, nessuna modifica a Trinity | da fare alla fine | §8 |

## 2. Metodo e protezioni

- **Dump:** `mise -C $TRINITY_PLUGIN_DIR run db-dump` alle 18:11:03 UTC, prima di ogni scrittura (339 MB).
- **Copia con un altro nome.** `prepara.mjs` copia la mod in `~/.claude/tmp/ich502/mod` e cambia solo `name` in
  `plugin.json` (`hindsight-mod-prova`). Il file di `$.store` è `<nome>_inline-<primi 12 caratteri di
  sha256("<nome>@inline")>.json`: con lo stesso nome la mod installata, che gira nelle sessioni vere, raccoglierebbe
  gli avvisi `ui:lost:` delle prove. La copia ha anche una voce sua in `pluginPanes.asked`, quindi parte dalla soglia
  di 144 colonne, che per il nome vero era già a 110. Per i due reload veri la copia ha avuto due righe vuote in fondo
  a `hooks/register.ts`.
- **Proxy.** `proxy.mjs` inoltra solo `/v1/default/banks/hsmod-prova-ich502/…`, risponde 403 al resto e registra ogni
  richiesta. Un file `ritardo` rallenta il recall dei candidati, così il gate resta in volo più a lungo.
- **Sessioni.** `lancia.sh` avvia Claude Code (haiku) senza Trinity né MCP, con le chiavi in un file `0600` cancellato
  all'uscita. REPL in tmux. `recall_mode`, `failcheck_mode` e `knowledge_page_mode` a `off`; `core_bank` diverso dal bank
  di prova.
- **Controlli a fine prove:** nessun documento con l'id di una sessione di prova negli altri 17 bank; nessun file delle
  prove né transcript con una chiave (176 file); `~/.claude/settings.json` identico; nello store della mod vera solo le
  schede delle sessioni dell'utente; nessun `ui_lost` nei suoi log.

```bash
bun spike/ich-502/prepara.mjs
bun spike/ich-502/proxy.mjs ~/.claude/tmp/ich502/proxy                    # in background
ICH502_OPZIONI='"retain_mode":"live","retain_every_n_turns":1,"consent_retain_sure":"ask"' \
  bash spike/ich-502/lancia.sh <nome della prova>                         # dentro tmux -L hsverify
bun spike/ich-502/shadow.mjs <ISO di inizio> [ISO di fine] --n 3           # conteggi, tempi e cadenza dello shadow
bun test spike/ich-502/shadow.test.mjs
```

## 3. Shadow in laboratorio

Una REPL con `retain_every_n_turns` 3; il contatore è quello letto nello store dopo ogni gruppo di turni.

| Turni | Contatore | Evento | Richieste a Hindsight |
|---|---|---|---|
| 1, 2 | 1, 2 | `retain_skip` `throttling` | nessuna |
| 3 | 3 | `retain_gate` `save` (gate 3832 ms, Jev 0,75), poi `retain` | solo il recall dei candidati |
| 4, 5 (modello inesistente in `hindsight-mod.json`) | 5 | `throttling` | nessuna |
| 6 | 6 → **5** | `retain_gate` `error` `http 404`, `retain_skip` `gate_error` con `notified` vero | solo il recall |
| 7 (modello giusto, `consent_retain_sure: ask`) | 6 | `retain_gate` `ask` (Jev 0,71) | solo il recall |

- Dopo l'errore il gate è ripartito al turno successivo, non dopo tre.
- Con `decision: ask` nessuna domanda nello store, nessun pannello, nessuna riga di stato. Con `gate_error` nessun
  avviso sullo schermo.
- L'errore è provocato con un modello inesistente e non con la chiave in `/config`, che è dell'utente (decisione del
  2026-12-30): per il contatore un `http 404` e un `http 401` seguono la stessa strada.

## 4. Consenso e resilienza in `live`

Sessioni con `retain_every_n_turns` 1 e `consent_retain_sure: ask`, salvo dove è scritto.

**Superfici**

- **130 colonne, pannello mai chiesto:** la domanda va nella fascia, con le quattro righe della spec UI §8.
- **«Apri il pannello» nella fascia vale come apertura chiesta:** a 130 colonne, con il pannello mai chiesto, il tasto `p`
  sul bottone lo colloca e la mod di prova entra in `pluginPanes.asked` di `~/.claude.json`, prima di ogni
  `/hindsight-domande`. Il clic del mouse sul bottone non è provato.
- **Dopo la prima apertura chiesta:** a 130 colonne il pannello si apre da solo, senza focus. A 100 colonne la domanda
  resta nella fascia. A 200 il pannello si apre.
- **Riga di stato:** `Hindsight: N domande aperte`, aggiornata a ogni domanda e risposta; sparisce a 0. Claude Code la
  mostra con `⚠ hindsight-mod-prova: ` davanti.
- **Con le altre 14 mod dell'utente** (200 colonne, cadenza di default): pannello, riga di stato e `/exit` come senza;
  nella fascia, sotto il pannello, la riga di `prompt-rail`.

**Risposte**

- **Sì** dalla fascia e dal pannello: una POST con stato 200, riga «memoria salvata», la fila passa alla domanda dopo.
  `observation_scopes` è `[["claude-code", "repo:hsmod-prova-ich502"]]` con un `core_bank` diverso: era UNVERIFIED in
  `doc/prova-ich501.md`.
- **No** a un salvataggio e a un ritiro: `discarded`, nessuna richiesta, nessuna riga.
- **Context cambiato nel campo:** le lettere `s` e `n` scritte nel campo non rispondono. Sì manda il testo nuovo, con
  `context_source` `explicit` e l'etichetta «indicato da te». Un segreto finto (`password=…`) arriva come `[REDACTED]`
  nella POST, nella riga e nel log.
- **Domanda aperta dopo un prompt nuovo:** resta.
- **Ritiro:** GET e PATCH per ogni memoria (ADR 0037), una riga per memoria con l'URL di ripristino intero (ADR 0038).

**Fine sessione**

- **Primo `/exit`** con domande aperte: fermato, testo della spec, pannello con il focus. Il secondo esce e non lascia
  avvisi.
- **`/clear` e Ctrl+C:** chiave `ui:lost:` con il numero giusto. L'avviso compare al primo prompt
  che arriva almeno un minuto dopo la ricerca precedente, anche in un'altra sessione.
- **Processo ucciso con domande aperte** (decisione del 2026-11-21, ICH-241):
  - ripreso dopo pochi secondi: le domande tornano aperte, nella fascia, e un Sì salva;
  - ripreso dopo 10 minuti: domande scartate, `store_sweep`, avviso con il numero giusto.

**Resilienza**

- **Gate in errore** (`http 404`, due turni di fila): la riga dell'avviso del §14 della spec compare una volta sola nella
  sessione, `notified` è vero solo la prima volta e il contatore resta a 0.
- **Doppione da sovrapposizione:** con la memoria già nel bank e il fatto ripetuto, `gate_duplicate` con 2 duplicati su
  2 candidati. Con la memoria nel bank e un prompt neutro il gate salta (`trivial_or_ephemeral`). Con la domanda ancora
  aperta il fatto torna: finding F1.
- **Evento ripetuto:** la mod di prova `doppio/` chiama due volte `next(e)` a `turn.complete`. Due gate, due POST con lo
  stesso `document_id`, un solo documento sul server.
- **Memorie salvate due volte:** 1 fatto, negli 8 documenti salvati (finding F5).
- **Due sessioni sullo stesso store, domande:** la stessa smentita dà a ognuna le sue domande, sulle stesse due memorie.
  Ritirate dalla prima, la seconda fa solo le riletture e scrive «era già ritirata».
- **Due sessioni sullo stesso store, contatori** (`shadow`, `retain_every_n_turns` 3, turni alternati; valori letti nello
  store): dopo A1 1 e —, dopo B1 e A2 2 e 1, dopo A3 e B2 3 e 2, dopo B3 3 e 3. A valuta al suo terzo turno mentre B è a 2,
  B al suo terzo.
- **Due gate di turni diversi in volo insieme** (stessa sessione, candidati rallentati di 15 s): il primo dalle 19:26:17 alle
  19:26:35, il secondo dalle 19:26:25 alle 19:26:43. Ognuno valuta la sua finestra e scrive il suo `retain_gate`.
- **Reload con una domanda aperta:** domanda, pannello, focus e riga di stato restano; un Sì dopo dà una sola POST. Il
  battito della sessione continua anche senza eventi.
- **Reload con il gate in volo:** si perde quella finestra, senza eventi né chiavi (limite della spec §3). La
  valutazione dopo, che si sovrappone, ha riproposto il fatto.
- **Esc durante il gate:** `retain_skip` `turn_incomplete` per il turno interrotto; il gate del turno prima finisce
  5 secondi dopo e decide.
- **`claude -p` con `live`:** nessuna richiesta, nessuna chiave, nessun evento del retain.
- **Subagente:** due gate, uno per ogni turno della sessione principale (il secondo è il turno nato dalla notifica di
  fine); nessuno per il turno del subagente.

## 5. Benchmark `gate` su `jev2`

Prima corsa vera (2026-12-30, 18:39–18:51 UTC), con la stima mostrata (gate 600, Jev al massimo 600) e il consenso
dell'utente. 3 giri completi, 600 righe, nessun errore tecnico, nessuna risposta non valida, nessun timeout; 399
chiamate a Jev. File in `doc/benchmark-ich502/gate/` (`grezze.jsonl` resta fuori dal repo). Versione di Jev
`jev-1.14.0`, la stessa del riferimento.

| Metrica (mediana dei giri) | Corsa | Luna di ICH-194 | Legacy, soglia 0,47 (`doc/baseline-legacy.md`) |
|---|---|---|---|
| precisione, gate con Jev a 0,49 | **78,3%** | 76,2% | 76,7% |
| copertura, gate con Jev a 0,49 | **50,7%** | 47,8% | 49,3% |
| salvataggi / sbagliati | 43 / 10 | 42 / 10 | — |
| precisione / copertura senza Jev | 45,2% / 89,6% | 43,6% / 86,6% | — |
| gate p50 / p95 | 4456 / 6862 ms | 5499 / 8386 ms | — |
| Jev p50 / p95 | 146 / 221 ms | 211 / 292 ms | — |

**Soglia di Jev.** La regola dell'ADR 0015 (precisione più alta con una copertura di almeno 47,1% sulla metà di
selezione) qui sceglie 0,48. A 0,49 la copertura su quella metà è 44,1%: una finestra in meno su 34.

| Soglia | Tutto `jev2` | Selezione | Controllo | Salvataggi sbagliati |
|---|---|---|---|---|
| 0,48 | 73,5% / 53,7% | 66,7% / 47,1% | 80,8% / 60,6% | 13 su 49 |
| 0,49 (config) | 78,3% / 50,7% | 68,2% / 44,1% | 85,7% / 60,6% | 10 su 43 |

Valori come precisione / copertura. Cambiare la soglia è un cambio di logica (ADR 0015): decide l'utente (§8).

**Prove della CLI** (riga ICH-496 di `memory/project_prove-dal-vivo.md`): Ctrl+C dopo 59 righe → uscita 130 attraverso
`mise`, nessun riepilogo; una riga scritta a metà in fondo a `righe.jsonl` → tolta alla ripresa; ripresa sulla stessa
cartella → 541 righe da fare, 59 già fatte, uscita 0; `rapporto` in una pipe → stesso testo del file, intero.

## 6. Shadow nell'uso vero

Da fare dopo il merge delle PR #80 e #81 (decisione dell'utente del 2026-12-30). Soglia: 2 giorni, almeno 10 sessioni
nuove con almeno una valutazione, almeno 30 valutazioni.

**Precondizione:** per tutto il periodo restano uguali in `/config` `retain_every_n_turns` (3), `retain_gate_timeout`,
`retain_jev_timeout`, `recall_banks`, `debug_log_enabled` (acceso) e `knowledge_page_mode` (`live`). Il log porta i nomi delle
chiavi, non i valori: il primo si dichiara con `--n 3`, e lo script si ferma se in quel momento `/config` ne ha un altro; i
due timeout e i bank li legge da `/config` quando gira.

**Sessione nuova.** Per la soglia conta solo una sessione nata nel periodo. La prova è la `knowledge_page` di un avvio o di
`/clear` prima della prima riga del retain: la mod la scrive per un id nuovo, non dopo `--resume` o un reload. In più:

- la prima riga del log arriva almeno 10 minuti dopo l'inizio del periodo. La pagina segue la nascita, di solito di pochi
  secondi, quindi una sessione nata poco prima dell'inizio resta fuori. Limite: un avvio fermo per più di 10 minuti alla
  domanda di fiducia nella cartella, proprio a cavallo dell'inizio;
- il giorno nel nome del file (UTC) non è precedente a quello in cui il periodo comincia.

`session_start` non prova la nascita: lo scrive anche la ripresa di una sessione vecchia, e il giorno nel nome del file può
essere quello della ripresa, se `$.session.usage()` non risponde. Dal 2026-12-24, con `knowledge_page_mode` in `live`, la
pagina di avvio c'è in 79 sessioni su 82, e il log delle altre 3 ha solo le righe di apertura e di chiusura (2026-12-31).
In un progetto che spegne `knowledge_page_mode` nessuna sessione conta come nuova.

La cadenza è un'altra cosa: le basta che il contatore parta da 0, e lo provano sia la pagina di avvio sia `session_start`.
Una sessione che non conta come nuova si controlla lo stesso. Senza nessuna delle due righe il primo tratto vale UNVERIFIED:
il log può essere stato acceso a sessione aperta, con il contatore già avanti.

`shadow.mjs` controlla la cadenza sui totali di ogni tratto fra due ripartenze del contatore, non riga per riga: il turno
che avvia il gate non scrive niente e `retain_gate` arriva alla fine del lavoro staccato, quindi l'ordine delle righe non
dice a quale turno appartiene un gate. Per ogni tratto vale il primo caso che si verifica:

1. **UNVERIFIED, i totali non si guardano:** manca `--n`; il contatore di partenza non è noto (un reload a turni già iniziati,
   o una sessione di cui non si vede l'inizio; un reload prima del primo turno non cambia niente); c'è un `retain_error`; il
   log della sessione ha una riga che non si legge; il file del progetto applica `retain_every_n_turns`,
   `retain_gate_timeout`, `retain_jev_timeout` o `debug_log_enabled`. Le altre due chiavi della precondizione non contano
   qui: `recall_banks` nel file del progetto è bloccata; `knowledge_page_mode` non cambia la cadenza, ma spenta toglie la
   pagina di avvio, una delle due prove del contatore a 0.
2. **FAIL:** i totali non tornano, nemmeno con i gate che possono essere ancora in volo. Vale **anche per un tratto con errori
   del gate**: ogni errore allarga il margine di un gate, oltre quel margine la cadenza è sbagliata.
3. **UNVERIFIED:** i totali tornano, ma c'è un errore del gate o manca più di un gate.
4. **Controllato:** i totali tornano, al più con un gate ancora in volo.

Limiti:

- i gate in volo ammessi sono quelli che possono essere partiti prima della fine del tratto da meno del caso peggiore del
  §15 della spec del retain, calcolato sui valori di `/config` (95 s con i default): oltre, la cadenza è sbagliata. La fine
  del tratto è `session_end`, altrimenti la sua ultima riga: un `config` o un `session_start` successivo può venire da un
  processo nuovo, quindi non prova che quello di prima era vivo;
- il «contatore − 1» dopo un errore non si vede dai totali: lo prova il §3.

**Scritture.** Il server non registra le richieste, quindi lo script cerca i documenti con l'id di una sessione che ha un log
nel periodo, anche se quel log non ha righe del retain. Un documento creato nel periodo è un FAIL. Un documento di prima
riscritto nel periodo vale UNVERIFIED: `updated_at` si muove anche per un cambio di tag, quindi si controlla a mano. Se una
ricerca non riesce lo script prosegue con le altre: un documento già trovato resta un FAIL, e senza documenti il PASS non è
possibile. La riga dei documenti dice quali ricerche mancano. Non si vedono un documento già cancellato, una sessione con il
log spento e, con una fine nel passato, una riscrittura seguita da un'altra dopo la fine.

**Cosa dice un PASS.** La soglia riguarda il campione (ore, sessioni, valutazioni), senza le
sessioni con una riga che non si legge, e la cadenza riguarda i soli tratti
controllabili: sono due cose diverse. Un PASS può poggiare su pochi gate controllati, quindi lo script scrive sempre
`gate nei tratti controllati: X su Y`, e il rapporto finale riporta quel numero.

## 7. Finding

- **F1 — un fatto in attesa di risposta torna come seconda domanda (MEDIUM).** Finché la prima domanda è aperta la
  memoria non è nel bank, quindi il gate non la vede fra i candidati. La finestra dopo contiene ancora il turno
  (`retain_overlap_turns`) e lo stesso fatto diventa un'altra domanda. Visto con la cadenza 1 e con quella di default
  (Jev 0,51 la seconda volta). Con i default riguarda le memorie incerte e quelle senza context, che si chiedono; con
  `consent_retain_sure: ask` tutte. Il legacy scartava la domanda al prompt dopo, quindi il caso nasce con l'ADR 0007.
- **F2 — «Apri il pannello» non dà il focus al pannello (LOW).** Il bottone della fascia apre il pannello, ma i tasti
  restano al prompt o al bottone `Chiudi` della fascia (due prove su due). La spec UI §4 chiede il focus.
  `/hindsight-domande` lo dà. Causa non cercata.
- **F3 — dopo Invio il campo del context si vede vuoto (LOW).** Il focus passa a Sì, come vuole la spec UI §6, e la
  bozza è salvata: Sì manda il testo giusto. Ma il campo mostra `Context:` senza testo.
- **F4 — il ripristino suggerito vuole un header che la riga non nomina (LOW).** La PATCH della riga «memoria ritirata»
  dà 200 con `Content-Type: application/json` e 422 con il tipo di default di `curl -d`.
- **F5 — una finestra con un fatto già salvato e uno nuovo salva di nuovo anche il primo (LOW).** Una sessione aveva
  nella finestra un fatto appena salvato dall'altra. Il gate ha dato una sola memoria con tutti e due, con
  `duplicates` 0 e 4 candidati, e il server ha estratto il fatto una seconda volta.

## 8. UNVERIFIED e stato finale

- Il campo e i pulsanti su desktop, VS Code e mobile; la proposta del context del modello (nessuna memoria senza context
  in queste prove).
- `/reload-plugins` senza file cambiati non ricarica la mod (Claude Code 2.1.358): i reload provati sono quelli di
  `--plugin-dir` dopo un cambio di file. Un reload da `/config` con una domanda aperta non è provato.
- **Da decidere con l'utente alla fine dell'osservazione:** se la qualità basta per `live`, la soglia di Jev (0,49 o 0,48,
  §5), che fare dei finding del §7, il valore finale di `retain_mode`.
- **Bank di prova cancellato** il 2026-12-30 con il consenso dell'utente, dopo un secondo dump (watermark 18:46:10 UTC):
  `DELETE /v1/default/banks/hsmod-prova-ich502` → 200, `deleted_count` 71; `GET /banks` è tornato ai 17 bank di prima.
- Restano i transcript delle sessioni di prova in `~/.claude/projects/-mnt-data-home-offload-claude-tmp-ich502-*` e la
  cartella `~/.claude/tmp/ich502/`.
