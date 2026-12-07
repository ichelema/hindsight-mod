---
status: accepted
date: 2026-12-07
---

# Chiavi di S3 lette da destra a sinistra

INTENTIONAL CHANGE.

**Al tag `legacy-baseline`:** il legacy applica i pattern del §11 con una sostituzione da sinistra a destra. S3 trova
una chiave come `password:` e prende come valore tutti i caratteri fino al primo spazio, se sono almeno 8. Se quel
valore contiene una seconda chiave, il tratto della prima chiave la consuma, e il valore della seconda chiave resta in
chiaro. La mod ripeteva le passate fino al punto fisso (ICH-526), con gli stessi esiti:

| Testo | Prima |
| -- | -- |
| `password: password: hunter22` | `[REDACTED] hunter22` |
| `pwd:abcdefgh-pwd: 12345678` | `[REDACTED] 12345678` |
| `api_key = "password: abcdefgh"` | `[REDACTED] abcdefgh"` |

Il legacy non redigeva il dialogo (ADR 0013), quindi il limite nasce con la redazione della mod: il prompt del recall
e il dialogo del retain avrebbero mandato il valore in chiaro a Hindsight, a Voyage e ai modelli.

**Con la mod:**

1. S3 legge le chiavi da destra a sinistra: ogni chiave prende il suo valore prima della chiave alla sua sinistra.
   La chiave più a destra diventa `[REDACTED]`; la chiave a sinistra trova il segnaposto nel suo valore, che così ha
   almeno 10 caratteri, e diventa `[REDACTED]` anche lei. I tre testi sopra diventano `[REDACTED]`.
2. I pattern S1–S5 del §11 non cambiano, e nemmeno l'ordine delle passate: PEM, S2, S3, S4, S5. Il ciclo fino al punto
   fisso resta come rete di sicurezza, quindi `redact` resta idempotente. Il segnaposto non allunga mai il testo e il
   costo resta lineare.
3. **Effetto sul residuo fra due segnaposto.** S3 ora prende una chiave attaccata a un token S4 o S5 prima che S4 o S5
   la consumino, quindi la punteggiatura rimasta fra i due segnaposto può cambiare. Esempio:
   `sk-ant-<23 caratteri>-pwd: pwd: abcdefgh` dava `[REDACTED]: [REDACTED]` e ora dà `[REDACTED]-[REDACTED]`. I
   segreti restano redatti in tutti e due i casi.
4. **Token S4 o S5 troncato.** Se un token S4 o S5 arriva alla lunghezza minima del suo pattern (20 caratteri dopo il
   prefisso per S4, 10 per l'ultima parte di S5) solo con il nome della chiave attaccata, S3 prende la chiave e il resto
   del token, ormai sotto il minimo, resta in chiaro: `sk-ant-<16 caratteri>-pwd: pwd: abcdefgh` dava
   `[REDACTED]: [REDACTED]` e ora dà `sk-ant-<16 caratteri>-[REDACTED]`. La `redact` di prima faceva già lo stesso con
   una chiave sola (`sk-ant-<16 caratteri>-pwd: abcdefgh` → `sk-ant-<16 caratteri>-[REDACTED]`), perché S3 viene prima
   di S4; ora vale anche con una catena. Un token vero è molto più lungo del minimo e resta redatto: il prefisso in
   chiaro è solo quello di un token troncato o finto.

**Confronto differenziale (2026-12-07):** 1,6 milioni di testi casuali in quattro semi, circa 1,4 milioni distinti, con
chiavi vicine e token S4 e S5 attaccati alle chiavi con `-`, `_` e `.`, anche di lunghezza vicina al minimo.

- Contro un riferimento che applica la regola alla lettera, cioè il pattern S3 del §11 chiave per chiave da destra a
  sinistra: nessuna differenza. Nessun testo viola l'idempotenza o si allunga.
- Contro la `redact` di prima cambiano circa 439.000 testi, perché il generatore mette molte chiavi vicine. In circa
  343.000 restano in chiaro meno caratteri alfanumerici; in circa 94.000 cambia solo la punteggiatura fra due
  segnaposto (punto 3); in circa 1.600 resta in chiaro un token troncato (punto 4). Nessun altro caso.
- L'esito nuovo non cambia più con la `redact` di prima.

Un primo confronto, con token solo più lunghi del minimo, non aveva trovato il punto 4: l'ha trovato la review.

**Decisione dell'utente del 2026-12-05** (commento su ICH-599); il punto 3 e il ciclo fino al punto fisso sono
assunzioni approvate con il piano il 2026-12-07; il punto 4 è una decisione dell'utente del 2026-12-07, dopo la review
della PR #62 (scartato: cambiare il codice per conservare l'esito di prima). Scartate per la regola:

- redigere anche il gruppo di non-spazi dopo una chiave consumata: copre una seconda chiave, non una catena più lunga;
- nessun cambio, con il limite scritto nella spec.

**Perché:** una credenziale scritta come valore di una chiave dentro un'altra chiave, per esempio dentro le virgolette
di `api_key = "…"`, non deve uscire dalla macchina in chiaro.
