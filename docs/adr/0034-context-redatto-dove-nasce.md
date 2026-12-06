---
status: accepted
date: 2026-12-06
---

# Context del gate e della proposta redatto dove nasce

INTENTIONAL CHANGE.

**Al tag `legacy-baseline`:** il context di una memoria salvata ha quattro origini: il gate, la proposta del modello,
la riga di ripiego e il testo della persona. Il legacy manda alla POST il context del gate com'è (spec del retain §11).
La mod, fino a ICH-633, faceva lo stesso anche con la proposta; solo il testo della persona passava da `redact` (ADR
0013, ADR 0020). La finestra che il gate legge è già redatta, ma i testi dei candidati, cioè le memorie già salvate,
non si redigono di nuovo (decisione dell'utente su ICH-254). Se una memoria vecchia contiene una credenziale e il
modello la ripete nel context, la credenziale entra in una memoria nuova, anche in un altro bank.

**Con la mod:**

1. Il context del gate passa da `redact` all'uscita della validazione (§8): `redact(strip(context))`. La proposta del
   modello passa da `redact` dopo la compressione degli spazi (§12): `redact(squeeze(context))`. `redact` viene per
   ultimo, così il testo che resta non cambia più con `redact`. Domanda nello store, campo della UI, riga del §14, log
   e POST hanno lo stesso testo redatto. Un context non vuoto resta non vuoto (il segnaposto), quindi la decisione
   «sicura o incerta» del §10 non cambia.
2. La riga di ripiego non passa da `redact`: porta lo slug vero, come i tag della memoria.
3. Al Sì (§13) il testo della persona, senza spazi ai bordi e redatto, si confronta con il context della domanda
   redatto anche lui. Così un campo confermato com'è non diventa `explicit`, nemmeno con la riga di ripiego.
4. Nel log, con lo slug che `bankEvent` nasconde, il `context` di `retain`, `retain_question` e `retain_consent`
   segue la regola già usata per il motivo di `invalidate_question` (ICH-259): la mod calcola i due ordini, prima la
   maschera dello slug e poi `redact`, oppure il contrario; se danno lo stesso testo lo scrive, altrimenti scrive solo
   il segnaposto. La maschera cerca lo slug in quattro forme: vera, con gli spazi compressi, redatta, redatta con gli
   spazi compressi. La forma redatta serve perché il context ora nasce redatto, e `redact` può aver già tolto un pezzo
   dello slug. La regola chiude anche il limite di ICH-259 sul testo della persona: con l'ordine fisso «maschera, poi
   `redact`» uno slug come `repo?password` toglieva la chiave e lasciava il valore del segreto nel log.
5. Le domande già nello store prima di questa modifica tengono il loro context, senza migrazione: la mod non era
   ancora in uso.

**Decisione dell'utente del 2026-12-05** (commento su ICH-633), assunzioni dei punti 2, 3, 4 e 5 approvate con il piano
il 2026-12-06. Scartate:

- `redact` solo subito prima della POST, nel salvataggio diretto e nella risposta: domanda nello store, campo della UI
  e log avrebbero tenuto il segreto, e il confronto per `explicit` avrebbe dovuto redigere il context della domanda;
- nessun cambio, con il limite scritto nella spec.

**Limite che resta.** Se `redact` cambia un pezzo dello slug dentro il context in modo diverso da come lo cambia sullo
slug da solo (per esempio perché il testo dopo lo slug allunga il valore trovato), nessuna delle quattro forme si trova
e un frammento dello slug può restare nel log. È lo stesso limite già accettato per una domanda rimessa dopo una POST
fallita (ICH-258).

**Perché:** un segreto che il modello ripete dai candidati non deve diventare una memoria nuova. Redigere dove il
context nasce dà un solo testo a tutte le uscite, e il confronto per `explicit` torna giusto da solo.
