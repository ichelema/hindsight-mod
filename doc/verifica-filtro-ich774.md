# Risposte del filtro fuori formato con due bank (ICH-774)

Diagnosi del finding §9 di `doc/verifica-recall-ich503.md`: il filtro Haiku del recall (spec recall §10, ADR 0014) dava
`classifier_error` `json` con due bank. Prove del 2026-12-18 sulla VPS `ov-beb073`, con lo spike `spike/ich-774/`.

## 1. Esito

- **Causa:** quando gli indici dei candidati inviati al filtro hanno un buco e partono da 0, Haiku risponde con una
  voce in più per l'indice del buco. Per esempio, con gli indici `0, 2, 3, 4` la risposta ha le voci `0, 1, 2, 3, 4`.
  Prima dell'ADR 0039 `parse` rifiutava la risposta perché gli indici non erano quelli dei candidati, e la mod andava
  in fail-open.
- **Riprodotta:** i 3 insiemi falliti in ICH-503 hanno oggi gli stessi 5 risultati, nello stesso ordine: 4 candidati e
  1 bypass in mezzo. Danno `json` in 10, 8 e 10 chiamate su 10. Gli stessi candidati senza i bypass, quindi con indici
  contigui, danno 0 `json` su 15.
- **Perché con due bank:** il bypass vale per `scores.reranker` del server, ma con due bank l'ordine è quello di
  Voyage. Un risultato in bypass può finire in mezzo alla lista e lasciare un buco negli indici dei candidati.
- **Il conteggio di ICH-503 era sbagliato:** i candidati inviati nelle 3 chiamate fallite erano 4, non 5 (§6).
- **Correzione (ADR 0039):** etichette `0..n-1` per i candidati. Dopo la correzione, sugli stessi insiemi: 0 `json` su
  81, e nessun peggioramento sulle golden (§8).

## 2. Metodo

Lo spike usa le funzioni vere della mod, nello stesso ordine di `recall()`, con la config di default e i bank
`hindsight-mod` e `trinity-project`.

```bash
bun spike/ich-503/proxy.ts ~/.claude/tmp/ich774/proxy                      # in background
bun spike/ich-503/prompt-veri.mjs ~/.claude/tmp/ich774/prompt.jsonl 40 774
bun spike/ich-774/candidati.ts ~/.claude/tmp/ich774 ~/.claude/tmp/ich503   # recall e rerank, una volta
bun spike/ich-774/filtro.ts ~/.claude/tmp/ich774 base base                 # G1, GB, G3
bun spike/ich-774/filtro.ts ~/.claude/tmp/ich774 g2 base                   # G2
bun spike/ich-774/classifica.mjs ~/.claude/tmp/ich774 base
```

- **`candidati.ts`** rifà il recall per 64 query: le 6 chiamate di ICH-503 con due bank e 5 candidati contati dal
  log (3 fallite e 3 passate), 40 prompt veri digitati in questo repo (seed 774) e le 18 domande gold. Passi:
  `strip`, soglia dei 24 caratteri (2 prompt saltati), `prepareQuery`, `payload`, `searchBank` sui due bank attraverso
  il proxy in sola lettura di ICH-503, `multiRecall` con Voyage. Lo script salva gli insiemi di risultati con il bank
  di origine di ogni risultato e la lista di ogni bank. Per le 3 query fallite confronta i nuovi candidati con i primi
  300 code point registrati nel log di ICH-503.
- **`filtro.ts`** rigioca la funzione vera `filterResults` sugli insiemi salvati, con chiamate vere ad Anthropic in
  ordine casuale (seed 774). Una porta registra solo la risposta di Anthropic, non la richiesta.
- **`classifica.mjs`** classifica ogni risposta rifiutata senza usare `parse` della mod. Stampa solo numeri, indici,
  enum e caratteristiche anonime dei candidati.
- **Proxy:** 126 POST di recall con stato 200, nessuna richiesta bloccata. Una ricerca di `trinity-project` è andata
  oltre i 10 s di `recall_timeout`: la query (L01) è stata rifatta con `candidati.ts --solo L01`.
- **Dati privati:** insiemi e risposte stanno in `~/.claude/tmp/ich774/` (file `0600`) e si cancellano a fine issue.
  Qui non c'è nessun testo di memoria.

## 3. Gruppi e tassi

Tasso = risposte `json` sulle risposte HTTP 200. Le 120 chiamate hanno avuto tutte HTTP 200.

| Gruppo | Cosa | Insiemi | `json` |
|---|---|---|---|
| G1 | due bank, 5 candidati inviati (indici `0..4`), × 4 | 9 | **0 / 36** |
| GB | due bank con un buco negli indici: le 3 fallite di ICH-503 × 10, le altre × 5 | 6 | **28 / 45** |
| G3 | le query di GB, un bank alla volta con 5 risultati, × 2 | 12 liste | 2 / 24 |
| G2 | le 3 fallite di ICH-503 senza i bypass (indici `0..3`), × 5 | 3 | **0 / 15** |

Per insieme, nei gruppi GB e G3 (indici inviati al filtro):

| Insieme | Indici inviati | `json` |
|---|---|---|
| L01 (fallita in ICH-503, `q18` gold) | `0, 2, 3, 4` | 10 / 10 |
| L05 (fallita in ICH-503) | `0, 1, 2, 4` | 8 / 10 |
| L06 (fallita in ICH-503) | `0, 2, 3, 4` | 10 / 10 |
| Gq10 | `1, 3, 4` | 0 / 5 |
| VH11 | `1, 3, 4` | 0 / 5 |
| VH26 | `2, 4` | 0 / 5 |
| Gq10, solo `trinity-project` (G3) | `0, 3, 4` | 2 / 2 |
| altre 11 liste a un bank (G3) | senza buco | 0 / 22 |

Tutti i casi con `json` hanno un buco e il primo indice 0. Con un buco ma il primo indice 1 o 2 non è successo (0 su
15).

## 4. Forma delle risposte rifiutate

Tutte le 30 risposte rifiutate hanno la stessa forma:

- HTTP 200, `stop_reason` `end_turn`, un solo blocco `text`, da 138 a 158 token in uscita;
- testo JSON valido che rispetta SCHEMA;
- una voce per ogni candidato inviato, più una voce per ogni indice del buco (due voci con `0, 3, 4`). Gli indici della
  risposta sono sempre `0..max`;
- la voce inventata è sempre `low`: 28 volte `irrelevant`, 2 volte `generic_or_redundant`.

Nessuna risposta è tagliata, nessuna ha voci mancanti o indici doppi. Le 90 risposte valide hanno da 2 a 5 voci, p50
134 e p95 651 token in uscita; 8 hanno anche un blocco `thinking`.

**Classificazioni delle voci vere.** Per L01, L05 e L06 la confidence più frequente di ogni memoria nelle risposte
con il buco è uguale a quella senza buco (G2) per 9 memorie su 12. Per 3 memorie cambia: con il buco `high` e senza
`medium`, con il buco `medium` e senza `high`, con il buco `medium` e senza `low`. Il buco non sposta i giudizi da una
memoria all'altra, ma cambia un po' il giudizio di Haiku.

## 5. Il buco nasce dal rerank di Voyage

I risultati in bypass sono quelli con `scores.reranker` del server ≥ 0.8 (spec §10). Prima dell'ADR 0039 gli indici dei
candidati erano le posizioni nella lista dei risultati, anche non contigue.

- **Un bank:** la lista è nell'ordine del server. Nelle prove di oggi il buco è raro: 3 liste su 105 con almeno un
  candidato, a K=5. In produzione un bank ha K=3 (`recall_max_results`).
- **Due bank:** la lista è nell'ordine di `relevance_score` di Voyage, che non segue `scores.reranker`. Un risultato
  in bypass finisce spesso in mezzo: 7 insiemi su 44 con almeno un candidato hanno un buco.

Il legacy usa gli stessi indici. Nelle 96 registrazioni golden (`fixtures/hs-golden/hindsight-recall`) 4 chiamate del
filtro hanno un buco, una anche `0, 2, 3, 4`: il modello del legacy (OpenAI) rispondeva con gli indici giusti. Il
difetto nasce con Haiku.

## 6. Correzione del conteggio di ICH-503

Il §9 di `doc/verifica-recall-ich503.md` contava i candidati inviati come `n_results - routing.bypass`. Con il
fail-open tutti i risultati, bypass compresi, hanno `route` `fail_open` (spec §10), quindi `routing.bypass` vale 0. Per
una chiamata fallita il conto dà sempre `n_results`. Le 3 chiamate fallite avevano 5 risultati e 1 bypass, cioè 4
candidati inviati con un buco. La conclusione «3 su 6 con 5 candidati inviati, 0 su 96 con 1–4» non vale: il numero
dei candidati non c'entra.

Prima dell'ADR 0039 l'evento `recall` non permetteva di contare i candidati inviati di una chiamata fallita: `routing`
con il fail-open non dice quanti risultati erano in bypass. Da ICH-774 l'evento ha il campo `classifier_candidates`.

## 7. Limiti

- 64 query di una sola giornata, con i bank di oggi. I tassi per insieme sono su 5 o 10 chiamate.
- Il trasporto dello spike è il fetch di Bun, non `$.http.fetch` di Claude Code. Lo spike riproduce i 3 casi
  falliti dal vivo con la stessa forma di errore, quindi il trasporto non c'entra.
- Non è provato perché il primo indice 0 conti: con `1, 3, 4` e `2, 4` Haiku non ha mai riempito il buco.

## 8. Correzione e misura dopo

**Correzione (ADR 0039, decisione dell'utente del 2026-12-18):** i candidati arrivano a Haiku con le etichette `0..n-1`
nell'ordine dei risultati, e la mod lega la voce k al k-esimo candidato. Il controllo della risposta resta stretto e
ogni rifiuto dà il fail-open di prima. L'evento `recall` ha il campo `classifier_candidates`, il numero dei candidati
inviati. Scartate: saltare la voce in più, le due cose insieme, lasciare il fail-open.

**Misura dopo** (stessi insiemi salvati, stesso seed, 81 chiamate vere, tutte HTTP 200):

```bash
bun spike/ich-774/filtro.ts ~/.claude/tmp/ich774 dopo dopo
bun spike/ich-774/classifica.mjs ~/.claude/tmp/ich774 dopo
```

| Gruppo | `json` prima | `json` dopo |
|---|---|---|
| G1: due bank, 5 candidati inviati | 0 / 36 | 0 / 36 |
| GB: due bank con un buco negli indici | 28 / 45 | **0 / 45** |
| di cui le 3 fallite in ICH-503 | 28 / 30 | **0 / 30** |

**Classificazioni.** La confidence più frequente di ogni memoria è la stessa prima e dopo per 58 memorie su 65. Delle 7
differenze, 6 sono in G1, dove il messaggio a Haiku è identico prima e dopo: è la variabilità di Haiku fra due corse.
In GB cambia 1 memoria su 20.

**Qualità sulle golden** (`mise run bench -- filtro` con 3 giri, riferimento la corsa di ICH-503
`doc/benchmark-ich503/filtro`; corsa in `doc/benchmark-ich774/filtro-dopo/`, senza `grezze.jsonl`):

| Metrica | Dopo | ICH-503 |
|---|---|---|
| iniettate | 36 | 36 |
| iniettate pertinenti | 28 | 27 |
| pertinenti perse | 4 | 5 |
| fail-open | 0 | 0 |
| latenza p50 / p95 | 1012 / 3017 ms | 1215 / 3302 ms |

La rinumerazione non peggiora la qualità sulle golden. Le latenze dipendono dal momento e non provano un effetto.
