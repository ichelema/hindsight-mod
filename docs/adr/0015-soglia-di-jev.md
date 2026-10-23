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

**Soglie candidate (ICH-194, 2026-10-23).** Divisione in `fixtures/jev2/split.json`: selezione con
34 finestre da salvare e 66 da scartare, controllo con 33 e 67. Mediana di 3 giri; riferimento
luna + Jev 0.47 sulla selezione: copertura 47,1%. Rapporto in `doc/benchmark-modelli.md` §4.

| Configurazione | Selezione | Controllo | Intero `jev2` |
|---|---|---|---|
| luna + Jev 0.47 (oggi) | 63,3% / 47,1% | 76,0% / 57,6% | 69,2% / 52,2% |
| luna + Jev **0.49** | 70,8% / 47,1% | 83,3% / 51,5% | 76,2% / 47,8% |
| Haiku + Jev 0.47 | 57,7% / 47,1% | 72,4% / 60,6% | 65,5% / 53,7% |
| Haiku + Jev **0.44** | 62,9% / 55,9% | 70,0% / 69,7% | 66,2% / 64,2% |
| Haiku via API + Jev 0.47 | 72,2% / 38,2% | 76,2% / 48,5% | 74,4% / 43,3% |
| Haiku via API + Jev **0.42** | 69,6% / 47,1% | 70,0% / 63,6% | 69,8% / 55,2% |

Valori come precisione `retain` / copertura. Ogni metà ha 33 o 34 finestre da salvare: una finestra
vale circa 3 punti di copertura. `jev-latest` è cambiato tra il 2026-10-21 e il 2026-10-23 (oggi
`jev-1.14.0`): una soglia scelta su una versione può non valere sulla successiva. Il valore finale
dipende dal modello che l'utente sceglie nell'ADR 0014.

**Valore scelto (2026-10-23):** 0.49, con luna nel gate (ADR 0014). Il valore è misurato con
`jev-1.14.0`.

**Perché:** una memoria sbagliata costa più di una memoria persa, ma la copertura di oggi (49,3% su
`jev2`) è già bassa.

**Opzioni scartate:** precisione più alta con copertura almeno del 40%; tenere 0.47 se il modello
resta luna.

**Limite noto:** la metà di test di `jev2` non è un holdout pulito, perché le regole del prompt di
luna (2026-10-07) sono state scritte guardando esempi di tutto il dataset. Il risultato è
indicativo.
