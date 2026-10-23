---
status: accepted
date: 2026-10-23
---

# Soglia di Jev: ricalibrata con il benchmark, precisione prima a parità di copertura

La soglia di Jev, oggi 0.47 (commit `f28ae74` di Trinity, 2026-10-06), non è mai stata ricalibrata.
Dopo il cambio del prompt di luna in ICH-162, le memorie sbagliate sulla metà di test di `jev2`
sono passate da 7 a 11 (misura del 2026-10-07, commento su ICH-192).

La soglia si ricalibra con il benchmark dell'ADR 0014, per il modello del gate scelto, anche se
resta `gpt-5.6-luna`. Metodo:

1. il benchmark registra il punteggio di Jev di ogni finestra `retain`;
2. la soglia si sceglie su una metà delle 200 finestre di `jev2` e si controlla sull'altra metà;
3. vince la soglia con la precisione `retain` più alta tra quelle con una copertura almeno pari a
   quella di oggi (luna + Jev a 0.47) sulla stessa metà.

Precisione e copertura hanno le definizioni di ICH-170 e ICH-186: le `uncertain` restano fuori
dalla precisione e contano come mancate nella copertura. Il valore scelto aggiorna questa ADR e
la spec: cambiare la soglia è un cambio di logica.

**Perché:** una memoria sbagliata costa più di una memoria persa, ma la copertura di oggi (49,3% su
`jev2`) è già bassa.

**Opzioni scartate:** precisione più alta con copertura almeno del 40%; tenere 0.47 se il modello
resta luna.

**Limite noto:** la metà di test di `jev2` non è un holdout pulito, perché le regole del prompt di
luna (2026-10-07) sono state scritte guardando esempi di tutto il dataset. Il risultato è
indicativo.
