---
status: accepted
date: 2026-12-18
---

# Etichette 0..n-1 per i candidati del filtro del recall

Il filtro del recall (spec recall §10, ADR 0014) manda a Haiku i candidati, cioè i risultati che non sono in bypass. Come
il legacy, ogni candidato aveva come etichetta la sua posizione nella lista dei risultati, «anche se non contigua». Con
due bank l'ordine dei risultati è quello del rerank di Voyage, mentre il bypass segue `scores.reranker` del server: un
risultato in bypass finisce spesso in mezzo, e le etichette dei candidati hanno un buco.

ICH-774 (`doc/verifica-filtro-ich774.md`, VPS, 2026-12-18) ha trovato che con un buco ed etichette che partono da 0,
per esempio `0, 2, 3, 4`, Haiku risponde con le voci `0, 1, 2, 3, 4`: inventa una voce `low` per l'etichetta mancante.
La mod rifiuta la risposta (`classifier_error` `json`) e va in fail-open: tutte le memorie entrano senza filtro.

- I 3 insiemi falliti in ICH-503, con gli stessi candidati di allora: 28 risposte rifiutate su 30, tutte di questa
  forma.
- Gli stessi candidati con le etichette `0..3`: 0 rifiuti su 15.
- 5 candidati `0..4` senza bypass: 0 rifiuti su 36.
- Il modello del legacy (OpenAI) rispondeva giusto anche con il buco: 4 registrazioni golden su 96 lo mostrano.

## Decisione

Decisione dell'utente del 2026-12-18, dopo la diagnosi di ICH-774.

1. **Etichette 0..n-1.** Nel messaggio USER il k-esimo candidato, nell'ordine dei risultati, ha l'etichetta `[k]`. La
   mod lega la voce con `index` k al k-esimo candidato.
2. **Il resto non cambia:** bypass e soglia, ordine e testo dei candidati, SYSTEM, SCHEMA, modello e chiamata. Anche
   il controllo della risposta resta stretto: gli indici devono essere esattamente le etichette `0..n-1`, senza
   doppioni. Ogni altra risposta, anche con una sola voce in più, vale `json` e dà il fail-open di oggi, bypass
   compresi. Resta uguale anche l'ordine degli esiti: prima i bypass, poi gli high nell'ordine dei risultati.
3. **Campo `classifier_candidates` nell'evento `recall`** (spec §15): il numero dei candidati inviati al filtro.
   Vale `null` quando la chiamata non parte: filtro spento, nessun risultato, nessun candidato, chiave vuota.
   Serve perché con il fail-open `routing.bypass` vale 0: il conto `n_results - routing.bypass` di ICH-503 dava 5
   candidati inviati per le 3 chiamate fallite, che ne avevano 4.

## Perché

La rinumerazione toglie la causa misurata: con le stesse memorie e le etichette contigue Haiku non inventa voci. Il
controllo stretto resta, perché una voce in più dice che il modello ha letto male la lista: accettare il resto della
risposta vorrebbe dire accettare giudizi dati in quello stato. Nelle prove 3 memorie su 12 avevano un giudizio diverso
con il buco e senza. Il campo nuovo rende contabili i candidati anche nel fail-open, senza testi in più nel log.

## Scartati

- **Saltare la voce in più** e accettare la risposta se ogni candidato ha una voce (2026-12-18). Il prompt non cambia,
  ma un giudizio spostato sulla voce inventata farebbe cadere in silenzio una memoria utile come `low`. Per Voyage
  l'ADR 0018 salta le voci fuori dai candidati perché l'alternativa toglie anche le memorie buone; qui il fail-open non
  toglie niente.
- **Rinumerare e insieme saltare le voci in più** (2026-12-18): una tolleranza per un caso mai visto con le etichette
  contigue (0 su 51), che nasconderebbe un'anomalia nuova oggi visibile in `classifier_error`.
- **Lasciare il fail-open** (2026-12-18): il filtro resterebbe di fatto spento sui recall con un buco, e ICH-507
  resterebbe bloccata.
- **Rinumerare solo quando c'è un buco:** due forme del messaggio, e con un buco che parte da 1 o 2 ci sono solo 15
  chiamate senza rifiuti.
- **Un `enum` degli indici nello schema di ogni richiesta:** non limita il numero delle voci (l'API rifiuta
  `maxItems`, ADR 0014) e cambia lo schema a ogni richiesta.
- **Un nuovo tentativo dopo un rifiuto:** il rifiuto è quasi sicuro con lo stesso buco, e l'attesa del prompt
  raddoppia.
- **Il campo `classifier_indices`** con gli indici della risposta rifiutata (2026-12-18): basta il numero dei
  candidati; una forma di rifiuto nuova si studia con uno spike.

## Rispetto al legacy

Scostamento dalla logica del legacy (`memory/feedback_regole-porting.md`, regola 2): il legacy etichetta i candidati con
la posizione nei risultati. Il messaggio USER cambia solo quando un bypass precede un candidato: nelle registrazioni
golden 25 richieste al filtro su 81, una con il messaggio redatto. Il test `recall-golden.spec.ts` rinumera per rango
le classificazioni registrate e le righe delle memorie del messaggio USER registrato, e controlla che la mod mandi lo
stesso messaggio USER, tranne quello redatto; fixture ed esiti attesi non cambiano. L'evento `recall` ha un campo in più del legacy.
