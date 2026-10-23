# Benchmark dei modelli del gate e del filtro (ICH-194)

Misure del 2026-10-23, tra le 18:34 e le 18:50 UTC, sulla VPS `infomaniak`, con Claude Code 2.1.309.
Il benchmark gira dentro la mod usa-e-getta `spike/ich-194/mod`, caricata con `--plugin-dir` in
sessioni `claude -p`. La variante «Haiku via API» (19:28–19:35 UTC) è stata aggiunta su richiesta
dell'utente ed è fuori dal vincolo dell'issue (niente chiave API Anthropic). I testi di prompt,
schemi e domande di Jev vengono dal tag `legacy-baseline` (commit `2e58aaf`). Nessuna chiamata ai
bank di Hindsight. Dati per finestra e per domanda in `doc/benchmark-modelli/`: solo id, numeri ed
etichette.

| Misura (mediana di 3 giri) | luna (`gpt-5.6-luna`) | Haiku in abbonamento (`$.model.complete`) | Haiku via API (schema nativo) |
|---|---|---|---|
| Gate con Jev a 0.47, `jev2` (200 finestre) | 69,2% / 52,2%, 16 falsi `retain` | 65,5% / 53,7%, 19 falsi | 74,4% / 43,3%, 10 falsi |
| Gate senza Jev | 43,6% / 86,6% | 44,1% / 85,1% | 46,7% / 64,2% |
| Latenza del gate p50 / p95 | 5,6 / 8,3 s | 4,6 / 6,4 s | 2,2 / 3,1 s |
| Risposte non valide / errori tecnici (600 chiamate) | 0 / 0 | 9 / 0 | 3 / 0 |
| Soglia di Jev candidata (ADR 0015) | 0.49 | 0.44 | 0.42 |
| Su tutto `jev2` alla soglia candidata | 76,2% / 47,8%, 10 falsi | 66,2% / 64,2%, 22 falsi | 69,8% / 55,2%, 16 falsi |
| Filtro, 18 domande gold: pertinenti tra le iniettate | 28 su 41 (68%) | 29 su 37 (78%) | 27 su 33 (82%) |
| Filtro: pertinenti perse, medium proposte | 4, 1 | 3, 4 | 5, 2 |
| Latenza del filtro p50 / p95 | 1,9 / 3,4 s | 2,6 / 4,3 s | 1,5 / 3,5 s |
| Costo per chiamata del gate (§6) | fino a 0,0012 $ | quota dell'abbonamento | 0,00068 $ |

Precisione `retain` / copertura.

**Scelta dell'utente (2026-10-23):** gate con luna + Jev a 0.49, filtro con Haiku via API (ADR 0014
e 0015).

In breve:

- **La mod riproduce il legacy.** luna da solo dà gli stessi numeri della baseline. luna + Jev ha
  7,5 punti di precisione in meno (69,2% contro 76,7%): la differenza viene da Jev, non dalla mod
  (§2).
- **Sul gate luna è un po' più preciso di Haiku in abbonamento su `jev2`.** Senza Jev la precisione
  è 44,1% (Haiku) contro 43,6% (luna); con Jev 65,5% contro 69,2%, con 1,5 punti di copertura in più
  per Haiku. Il vantaggio di ICH-170 (72,2% contro 54,9% su `jev`) non si ripete. Haiku è più
  veloce di circa 1 s e varia di più tra i giri.
- **Sul filtro Haiku inietta meno memorie e più pertinenti**, ma è più lento e propone più medium.
- **Nessun limite d'uso:** 654 chiamate a Haiku senza un rifiuto.
- **Haiku via API con lo schema nativo si comporta in un altro modo:** è più prudente (precisione
  74,4%, copertura 43,3% con Jev), ragiona molto meno e risponde in metà tempo. Richiede una chiave
  API Anthropic (§3, §6).
- **Alla soglia candidata di ciascuno luna resta avanti.** luna + Jev 0.49 dà 76,2% / 47,8% con 10
  falsi; Haiku via API dà 74,4% / 43,3% con 10 falsi a 0.47 e 69,8% / 55,2% con 16 falsi a 0.42.

## 1. Metodo

**Passo 1, testi esatti (Architect).** Un subagente ha letto il legacy alla copia del tag e ha
scritto `spike/ich-194/testi.ts` (33 costanti generate), `spike/ich-194/LEGACY.md` (i fatti con
`percorso:riga`) e `spike/ich-194/test/vettori-legacy.json` (richieste e verdetti catturati dal
codice vero, senza rete). Il generatore è `spike/ich-194/estrai-legacy.py`: due esecuzioni danno
gli stessi byte.

**Passo 2, mod di benchmark (clean room).** Chi ha scritto la mod non ha letto il Python: ha
lavorato da `LEGACY.md`, `testi.ts` e vettori. Il codice è diviso così:

- `spike/ich-194/mod/hooks/register.ts`: il prompt `ICH194 <file del lavoro>` esegue le chiamate e
  viene scartato, quindi il modello della sessione non lavora. Haiku passa da `$.model.complete`,
  luna e Jev da `$.http.fetch`. Le chiavi arrivano da `$.env` e non finiscono nei file. La mod
  salva la risposta grezza di ogni chiamata, con la latenza misurata intorno alla chiamata.
- `spike/ich-194/core.ts`: costruisce le richieste e valuta le risposte con le regole del legacy.
  I test lo confrontano con i vettori e con le 18 richieste al filtro registrate in
  `fixtures/hs-golden/`: corpi uguali, chiave per chiave e nello stesso ordine.
- `spike/ich-194/analisi.ts`: metriche, divisione di `jev2` e scelta della soglia.
- `spike/ich-194/bench.ts`: i comandi `dividi`, `prepara`, `esegui` e `analizza`.

**Richieste.**

- **luna:** stesso corpo del legacy: `model`, i messaggi system (`GATE_PROMPT`) e user, e
  `response_format` con lo schema strict `retain_gate_decision`. La finestra è tagliata agli ultimi
  10.000 code point.
- **Haiku:** `$.model.complete` con `claude-haiku-5-5`, `effort: 'low'`, `maxTokens: 4096` e
  `timeoutMs: 20000`. Il system è `GATE_PROMPT` con l'addendum di `spec/spec.md` §5.2, inserito
  dopo la frase della regola 3, più lo schema scritto come testo. Il messaggio user è lo stesso di
  luna. Il codice toglierebbe un recinto ```` ```json ```` intorno alla risposta; Haiku non l'ha mai
  scritto. Lo schema di Haiku non lo applica il fornitore: la mod controlla la risposta contro lo
  schema scritto nel prompt (campi richiesti, niente campi in più, tipi, enum, al massimo 5
  `durable_claims`) e poi con le regole del legacy. Lo stesso vale per il filtro.
- **Jev:** POST a `https://api.typesafe.ai/v1/systemone`, modello `jev-latest`, con le 10 domande e
  la finestra intera. Le risposte dicono `jev-1.14.0`.
- **Filtro:** i primi 3 risultati registrati del recall, con il bypass a `scores.reranker >= 0.8`.
  Gli altri vanno al classificatore: luna con lo schema strict `recall_result_classification`,
  Haiku con `FILTER_PROMPT` più lo schema come testo.

- **Haiku via API (variante):** POST a `https://api.anthropic.com/v1/messages` con `$.http.fetch`,
  `claude-haiku-5-5`, `max_tokens: 4096`, `output_config.effort: "low"` e
  `output_config.format` con lo schema JSON. System e messaggio user sono gli stessi della variante
  in abbonamento, schema come testo compreso. L'API rifiuta `maxItems` (errore 400): lo schema
  inviato non lo ha e la mod lo controlla nella risposta. Manca il blocco di identità che
  `$.model.complete` mette prima del system. La chiave stava in un file `0600` fuori dal repo, è
  passata solo a queste sessioni come `ICH194_ANTHROPIC_API_KEY` ed è stata cancellata a fine giro.

**Timeout del legacy.** Haiku ha `timeoutMs` nella richiesta. Il fetch della mod non ha timeout:
per luna (20 s nel gate, 10 s nel filtro) e per Jev (5 s) il timeout si applica dopo, sulla
latenza misurata. Nessuna chiamata l'ha superato.

**Esecuzione.** Tre catene in parallelo, una per fornitore (luna, Haiku, Jev). Ogni catena esegue
i lavori in serie, giro per giro, con 4 chiamate in parallelo come `--workers 4` della baseline.
Durata totale: 15,7 minuti, ogni lavoro completo al primo tentativo.

**Jev appaiato.** Jev riceve la finestra intera, non l'uscita del gate (`LEGACY.md`, «Jev»): il
suo punteggio non dipende dal modello del gate. Per questo il benchmark calcola Jev una volta per
finestra e per giro e lo applica ai `retain` di entrambi i modelli. «luna da solo» e «luna + Jev»
usano le stesse chiamate a luna, così come le due configurazioni di Haiku: Jev cambia solo i
`retain`, come nel legacy.

**Definizioni**, come ICH-170 e ICH-186:

- precisione = finestre `retain` giuste su tutte le finestre decise `retain`;
- copertura = finestre `retain` giuste sulle 67 attese `retain`;
- le `uncertain` restano fuori dalla precisione e contano come mancate nella copertura;
- una risposta non valida o un errore tecnico danno `skip` con `gate_error`;
- la mediana è calcolata colonna per colonna sui tre giri;
- percentili a rango più vicino.

## 2. Riproduzione della baseline

Criterio dell'issue: luna + Jev nella mod deve stare entro 5 punti da 76,7% / 49,3%
(`doc/baseline-legacy.md` §2). La copertura ci sta (52,2%); la precisione no (69,2%, −7,5 punti).

| Confronto con la baseline ICH-186 (2026-10-21) | Baseline | Mod (2026-10-23) |
|---|---|---|
| luna prima di Jev: `retain`, precisione, copertura | 127–133, 42,1–44,9%, 83,6–85,1% | 131–136, 41,9–44,3%, 85,1–86,6% |
| Latenza di luna p50 / p95 | 5,5 / 8,4 s | 5,6 / 8,3 s |
| luna + Jev: precisione per giro | 69,6%, 77,3%, 76,7% | 69,2%, 68,6%, 69,4% |
| luna + Jev: falsi `retain` per giro | 14, 10, 10 | 16, 16, 15 |

Il gate di luna riproduce la baseline: stesso numero di `retain`, stessa precisione, stessa
latenza. La differenza nasce in Jev:

- Tra i tre giri del 2026-10-23 Jev prende la stessa decisione su 189 finestre su 200; il
  punteggio cambia al massimo di 0,059.
- Sulle 389 coppie (finestra, giro) che luna ha messo `retain` nella baseline, la decisione di
  Jev di oggi, nello stesso giro, è diversa da quella del 2026-10-21 in 51 casi (15, 18 e 18 per
  giro). In 34 oggi Jev lascia passare una finestra che allora respingeva, e 19 di queste sono da
  scartare; in 17 oggi Jev respinge una finestra che allora passava.
- Il Jev di oggi applicato ai verdetti di luna della baseline stessa (stessi giri, stesse
  finestre) dà precisione 67,9%, 70,0% e 72,3% e copertura 53,7%, 52,2% e 50,7%. La mediana,
  70,0% / 52,2%, sta a meno di un punto dalla mod. Il calcolo è in `doc/benchmark-modelli/riepilogo.json`
  (`riproduzione_baseline`) e si rifà con `analizza <dir> ~/.claude/tmp/ich186/out-gate`.

**Conclusione:** la mod riproduce il legacy; Jev è diventato più permissivo tra il 2026-10-21 e il
2026-10-23. Il legacy chiama `jev-latest`, un alias che segue l'ultima versione; oggi risponde
`jev-1.14.0`. La versione del 2026-10-21 non è nota: né il log di debug di Trinity né gli output di
ICH-186 la registrano. Il confronto tra Haiku e luna resta valido, perché nello stesso giro tutti e
due usano lo stesso Jev.

## 3. Gate su `jev2`

| Configurazione | Giro | Precisione `retain` | Copertura | Falsi `retain` | `uncertain` | Respinte da Jev | Non valide | Errori | Latenza del gate p50 / p95 |
|---|---|---|---|---|---|---|---|---|---|
| luna da solo | 1 | 44,3% (58/131) | 86,6% | 73 | 23 | 0 | 0 | 0 | 5,4 / 7,8 s |
| luna da solo | 2 | 43,6% (58/133) | 86,6% | 75 | 21 | 0 | 0 | 0 | 5,6 / 8,3 s |
| luna da solo | 3 | 41,9% (57/136) | 85,1% | 79 | 17 | 0 | 0 | 0 | 5,6 / 8,5 s |
| **luna da solo** | **mediana** | **43,6%** | **86,6%** | **75** | **21** | **0** | **0** | **0** | **5,6 / 8,3 s** |
| luna + Jev 0.47 | 1 | 69,2% (36/52) | 53,7% | 16 | 23 | 79 | 0 | 0 | 5,4 / 7,8 s |
| luna + Jev 0.47 | 2 | 68,6% (35/51) | 52,2% | 16 | 21 | 82 | 0 | 0 | 5,6 / 8,3 s |
| luna + Jev 0.47 | 3 | 69,4% (34/49) | 50,7% | 15 | 17 | 87 | 0 | 0 | 5,6 / 8,5 s |
| **luna + Jev 0.47** | **mediana** | **69,2%** | **52,2%** | **16** | **21** | **82** | **0** | **0** | **5,6 / 8,3 s** |
| Haiku da solo | 1 | 44,1% (60/136) | 89,6% | 76 | 13 | 0 | 3 | 0 | 4,5 / 6,3 s |
| Haiku da solo | 2 | 39,2% (56/143) | 83,6% | 87 | 21 | 0 | 2 | 0 | 4,7 / 6,6 s |
| Haiku da solo | 3 | 44,5% (57/128) | 85,1% | 71 | 11 | 0 | 4 | 0 | 4,6 / 6,4 s |
| **Haiku da solo** | **mediana** | **44,1%** | **85,1%** | **76** | **13** | **0** | **3** | **0** | **4,6 / 6,4 s** |
| Haiku + Jev 0.47 | 1 | 69,1% (38/55) | 56,7% | 17 | 13 | 81 | 3 | 0 | 4,5 / 6,3 s |
| Haiku + Jev 0.47 | 2 | 61% (36/59) | 53,7% | 23 | 21 | 84 | 2 | 0 | 4,7 / 6,6 s |
| Haiku + Jev 0.47 | 3 | 65,5% (36/55) | 53,7% | 19 | 11 | 73 | 4 | 0 | 4,6 / 6,4 s |
| **Haiku + Jev 0.47** | **mediana** | **65,5%** | **53,7%** | **19** | **13** | **81** | **3** | **0** | **4,6 / 6,4 s** |
| Haiku API da solo | 1 | 45,3% (43/95) | 64,2% | 52 | 18 | 0 | 2 | 0 | 2,3 / 3,3 s |
| Haiku API da solo | 2 | 46,7% (43/92) | 64,2% | 49 | 23 | 0 | 0 | 0 | 2,2 / 3,1 s |
| Haiku API da solo | 3 | 48,4% (44/91) | 65,7% | 47 | 22 | 0 | 1 | 0 | 2,2 / 3,1 s |
| **Haiku API da solo** | **mediana** | **46,7%** | **64,2%** | **49** | **22** | **0** | **1** | **0** | **2,2 / 3,1 s** |
| Haiku API + Jev 0.47 | 1 | 69,8% (30/43) | 44,8% | 13 | 18 | 52 | 2 | 0 | 2,3 / 3,3 s |
| Haiku API + Jev 0.47 | 2 | 75,7% (28/37) | 41,8% | 9 | 23 | 55 | 0 | 0 | 2,2 / 3,1 s |
| Haiku API + Jev 0.47 | 3 | 74,4% (29/39) | 43,3% | 10 | 22 | 52 | 1 | 0 | 2,2 / 3,1 s |
| **Haiku API + Jev 0.47** | **mediana** | **74,4%** | **43,3%** | **10** | **22** | **52** | **1** | **0** | **2,2 / 3,1 s** |

- La latenza è quella della sola chiamata del gate, con 4 chiamate in parallelo. Jev aggiunge
  p50 213 ms e p95 294 ms (600 chiamate, nessun errore).
- **Stabilità:** luna dà lo stesso verdetto nei tre giri su 134 finestre su 200, Haiku su 125,
  Haiku via API su 112. La precisione di Haiku + Jev va dal 61,0% al 69,1% tra i giri, quella di
  Haiku via API + Jev dal 69,8% al 75,7%, quella di luna + Jev dal 68,6% al 69,4%.
- **Risposte non valide di Haiku:** 9 su 600 (3, 2 e 4 per giro), ognuna `gate_error` senza
  salvataggio. Tre sono JSON rotto: virgolette doppie non escapate dentro una stringa di
  `durable_claims`, quando la claim cita codice o una stringa. Sei rispettano il JSON ma non lo
  schema: 6 `durable_claims` contro il massimo di 5 (la finestra `hbe63ae46263c6c3` due volte).
  Tre di queste sei sarebbero state `retain`. luna, con lo schema strict, non ha risposte non
  valide.
- **Token di uscita di Haiku:** p50 759, p95 1129, massimo 1462. Con il default di
  `$.model.complete` (`maxTokens` 1024) 66 risposte su 600 (11%) sarebbero tagliate.
- **Haiku via API:** 3 risposte non valide su 600, tutte con più di 5 `durable_claims` (l'API non
  applica `maxItems`); con lo schema nativo non ci sono più errori di JSON. I token di uscita sono
  p50 311 contro 759 in abbonamento, e il thinking compare in 3 risposte su 600: la variante API
  ragiona molto meno. È anche più prudente: nel giro 1, 46 finestre che Haiku in abbonamento metteva
  `retain` diventano `skip`. Le due varianti differiscono in tre cose insieme (schema imposto,
  quantità di thinking, blocco di identità di Claude Code): il benchmark non dice quale pesa di più.
- **ICH-170 non si ripete.** Su `jev` (117 finestre) Haiku con l'addendum aveva 72,2% contro 54,9%
  di luna, senza Jev. Su `jev2`, senza Jev, i due modelli sono alla pari (44,1% contro 43,6%).
  L'addendum era stato scritto guardando le finestre di `jev`: il risultato conferma il rischio di
  adattamento che ICH-170 segnalava.

## 4. Soglia di Jev (ADR 0015)

Metodo: `fixtures/jev2/split.json` divide le 200 finestre in due metà da 100. La **selezione** ha
34 finestre da salvare e 66 da scartare, il **controllo** 33 e 67. Per ogni soglia da 0,00 a 1,00
(passo 0,01) e per ogni giro il benchmark calcola precisione e copertura sulla selezione, poi la
mediana dei tre giri. Vince la precisione più alta con copertura almeno pari a quella di luna + Jev
a 0.47 sulla stessa metà (47,1%). A parità vince la copertura più alta, poi la soglia più bassa.
Il confronto usa i rapporti esatti; le percentuali si arrotondano solo nel rapporto.
La soglia scelta si controlla sull'altra metà.

| Configurazione | Selezione: precisione / copertura | Controllo: precisione / copertura | Intero `jev2` |
|---|---|---|---|
| luna + Jev 0.47 (riferimento) | 63,3% / 47,1% (10 falsi) | 76,0% / 57,6% (6 falsi) | 69,2% / 52,2% (16 falsi) |
| **luna + Jev 0.49 (candidata)** | 70,8% / 47,1% (6 falsi) | 83,3% / 51,5% (3 falsi) | 76,2% / 47,8% (10 falsi) |
| Haiku + Jev 0.47 | 57,7% / 47,1% (12 falsi) | 72,4% / 60,6% (8 falsi) | 65,5% / 53,7% (19 falsi) |
| **Haiku + Jev 0.44 (candidata)** | 62,9% / 55,9% (13 falsi) | 70,0% / 69,7% (10 falsi) | 66,2% / 64,2% (22 falsi) |
| Haiku API + Jev 0.47 | 72,2% / 38,2% (5 falsi) | 76,2% / 48,5% (5 falsi) | 74,4% / 43,3% (10 falsi) |
| **Haiku API + Jev 0.42 (candidata)** | 69,6% / 47,1% (7 falsi) | 70,0% / 63,6% (9 falsi) | 69,8% / 55,2% (16 falsi) |

- **luna, 0.49:** sulla metà di controllo la precisione sale di 7,3 punti (da 76,0% a 83,3%), ma
  la copertura scende di 6,1 punti (da 57,6% a 51,5%), sotto quella di oggi su quella metà.
- **Haiku, 0.44:** sulla selezione la curva di Haiku non sale con la soglia come quella di luna:
  a 0.44 Haiku ha 62,9% di precisione, 0,4 punti sotto luna + Jev 0.47 (63,3%), con 8,8 punti di
  copertura in più. Sul controllo Haiku a 0.44 ha 6 punti di precisione in meno di luna + Jev 0.47
  e 12,1 punti di copertura in più.
- **Haiku via API, 0.42:** a 0.47 la copertura sulla selezione (38,2%) resta sotto il minimo; la
  regola di scelta dà 0.42. Sul controllo dà 70,0% / 63,6%: 6 punti di precisione in
  meno di luna + Jev 0.47 e 6 di copertura in più.
- **Rumore:** ogni metà ha 33 o 34 finestre da salvare. Una finestra vale circa 3 punti di
  copertura e da 3 a 5 punti di precisione. Le differenze tra 0.42, 0.44, 0.47 e 0.49 stanno
  dentro poche finestre.
- La curva completa a passi di 0,05 è in `doc/benchmark-modelli/riepilogo.json`
  (`soglia_jev.<modello>.curva`).

## 5. Filtro del recall

Scenario: le 18 domande gold registrate con un bank (`gold-trinity` in `fixtures/hs-golden/`), con i
primi 3 risultati del recall: 54 candidati. In 5 domande 6 risultati passano con il bypass (q05,
q06, q14 e q18 uno, q10 due). Pertinenza come `hindsight_recall_quality_bench.py`: un risultato è pertinente
se almeno un pattern della domanda trova una corrispondenza regex nel testo abbassato. Routing come
l'hook: bypass e `high` entrano; se non entra niente, le `medium` diventano la domanda di
consenso; il resto cade.

| Modello | Giro | Iniettate (pertinenti / totale) | Pertinenti perse | Domande di consenso (medium proposte) | Fail-open |
|---|---|---|---|---|---|
| luna | 1 | 29 / 42 | 3 | 1 (1) | 0 |
| luna | 2 | 28 / 38 | 4 | 2 (3) | 0 |
| luna | 3 | 28 / 41 | 4 | 1 (1) | 0 |
| Haiku | 1 | 29 / 37 | 3 | 2 (3) | 0 |
| Haiku | 2 | 31 / 39 | 1 | 2 (4) | 0 |
| Haiku | 3 | 28 / 36 | 4 | 2 (5) | 0 |
| Haiku API | 1 | 27 / 33 | 5 | 0 (0) | 0 |
| Haiku API | 2 | 27 / 33 | 5 | 2 (2) | 0 |
| Haiku API | 3 | 27 / 33 | 5 | 1 (2) | 0 |
| senza filtro (tutti i primi 3) | — | 32 / 54 | 0 | 0 | — |

- Mediane: luna inietta 41 memorie, di cui 28 pertinenti (68%), e ne perde 4; Haiku ne inietta 37,
  di cui 29 pertinenti (78%), e ne perde 3. Nessuna medium proposta è pertinente, per nessuno dei
  tre modelli.
- In 4 domande nessuno dei primi 3 risultati è pertinente: nessun filtro può iniettare qualcosa di
  utile.
- Haiku via API inietta 33 memorie, di cui 27 pertinenti (82%), e ne perde 5, uguale in tutti e
  tre i giri.
- Latenza del classificatore p50 / p95: luna 1,9 / 3,4 s, Haiku 2,6 / 4,3 s, Haiku via API
  1,5 / 3,5 s (54 chiamate per modello). Haiku in abbonamento è il più lento qui, al contrario del
  gate.
- Nessuna risposta non valida e nessun fail-open.
- Il risultato è indicativo (ADR 0014): 18 domande, un solo bank, risultati del recall registrati
  il 2026-10-21.

## 6. Limiti d'uso e costi

654 chiamate a `$.model.complete` (600 del gate, 54 del filtro), fino a 4 in parallelo, in circa
13 minuti: nessun `api-error`, nessun `aborted`, nessuna risposta vuota. Nessun limite d'uso
visibile a questo volume; i limiti dell'abbonamento restano non documentati. Prova del 2026-10-23,
prima del benchmark: `prompt.submit` ha aspettato 73 s (60 chiamate a Haiku in serie) ed è arrivato
in fondo senza errori; ogni lavoro del benchmark ha aspettato fino a 80 s.

Token e costo delle 600 chiamate del gate e delle 54 del filtro, dai campi `usage` delle risposte:

| | Gate: ingresso / uscita | Costo del gate | Filtro: ingresso / uscita | Costo del filtro |
|---|---|---|---|---|
| luna | 1,68 M (1,44 M dalla cache) / 0,31 M (0,18 M di ragionamento) | fino a 0,71 $ | 37 k / 9 k | fino a 0,02 $ |
| Haiku via API | 3,12 M / 0,19 M | 0,41 $ | 88 k / 10 k | 0,01 $ |

- **Haiku via API:** listino ufficiale di Haiku 5.5, 0,10 $ per milione in ingresso e 0,50 $ in
  uscita. Nessuna richiesta usa la cache dei prompt di Anthropic (`cache_control` assente).
- **luna:** 0,20 $ e 1,20 $ per milione secondo siti di terze parti; OpenAI non pubblica il listino
  di `gpt-5.6-luna` in una pagina che ho trovato. Il costo «fino a» non applica lo sconto sui token
  in cache, che sono l'86% dell'ingresso.
- Haiku riceve la stessa finestra di luna ma quasi il doppio dei token in ingresso. Il suo prompt
  contiene anche lo schema e l'addendum, e il tokenizer è diverso: il benchmark non separa le due
  cause.

## 7. Limiti del benchmark

- `jev-latest` è un bersaglio mobile (§2). Una soglia scelta oggi può non valere dopo il prossimo
  cambio di versione di Jev.
- Le due metà di `jev2` non sono un holdout pulito: le regole del prompt di luna sono state scritte
  guardando esempi di tutto il dataset (ADR 0015). I numeri delle metà sono piccoli (§4).
- Nessuna memoria esistente: duplicati, `covered_by` e contraddizioni non sono misurati.
- Il prompt di Haiku è quello di ICH-170 con lo schema come testo; nessuna variante del prompt è
  stata provata (fuori scope). La variante via API cambia insieme schema, thinking e blocco di
  identità.
- La latenza è misurata intorno alla chiamata nella mod, con 4 chiamate in parallelo per
  fornitore e tre fornitori insieme; non è la latenza di un turno reale. La variante via API ha
  girato da sola, dopo gli altri: la sua latenza non subisce il carico degli altri fornitori.
- Il filtro usa i risultati registrati del recall, non un recall nuovo; 18 domande e un bank.

## 8. Comandi

Sulla VPS, dalla radice del repo, con `OPENAI_API_KEY` e `TYPESAFE_API_KEY` nella shell. Le
risposte grezze contengono testo delle finestre: `<dir>` sta fuori dal repo.

```bash
# test di core e metriche (confronto con i vettori del legacy)
bun test spike/ich-194/test
# tipi e struttura della mod (i tipi vanno copiati da una mod installata)
cp -r ~/.claude/mods/turn-inspector/.claude-plugin/types spike/ich-194/mod/.claude-plugin/
bunx -p typescript@5 tsc -p spike/ich-194/mod/tsconfig.json
claude plugin validate spike/ich-194/mod
# benchmark: lavori, esecuzione (circa 16 minuti), analisi
bun spike/ich-194/bench.ts prepara ~/.claude/tmp/ich194/giro 3
bun spike/ich-194/bench.ts esegui ~/.claude/tmp/ich194/giro
bun spike/ich-194/bench.ts analizza ~/.claude/tmp/ich194/giro ~/.claude/tmp/ich186/out-gate
```

I lavori `haikuapi` (variante via API) partono solo se esiste `~/.config/ich194/anthropic.key`
(permessi `0600`); senza il file `esegui` li salta. Cancella il file a fine giro.

`esegui` accetta una regex per eseguire solo alcuni lavori (es. `'p1|filtro'` per un pilota) e
rilancia fino a 2 volte un lavoro con risultati mancanti: la mod salta i compiti già scritti.
`analizza` riscrive `doc/benchmark-modelli/`; il secondo argomento (uscite della baseline ICH-186,
fuori dal repo) è facoltativo e serve solo alla controprova della §2.

Per rigenerare i testi del legacy serve la copia del tag (Architect, non chi scrive la mod):

```bash
mkdir -p ~/.claude/tmp/ich194/legacy && git -C "$TRINITY_PLUGIN_DIR" archive legacy-baseline hooks/hindsight hindsight.config.json | tar -x -C ~/.claude/tmp/ich194/legacy
PYTHONUTF8=1 "$(mise -C "$TRINITY_PLUGIN_DIR" which python)" -I spike/ich-194/estrai-legacy.py ~/.claude/tmp/ich194/legacy spike/ich-194
```

## 9. File

| File | Contenuto |
|---|---|
| `doc/benchmark-modelli/gate.jsonl` | una riga per giro, modello e finestra (1800, `modello` `luna`, `haiku` o `haikuapi`): verdetto, motivo, latenza, errore, risposta non valida, punteggio e latenza di Jev, token di uscita di Haiku |
| `doc/benchmark-modelli/filtro.jsonl` | una riga per giro, modello e domanda (162): latenza, esito, e per ogni candidato indice, pertinenza, bypass e classe |
| `doc/benchmark-modelli/riepilogo.json` | tutte le metriche di questo rapporto, con la curva delle soglie |
| `fixtures/jev2/split.json` | le due metà di `jev2` (ADR 0015) |
| `spike/ich-194/` | mod, codice del benchmark, test, testi e fatti del legacy (`LEGACY.md`) |
