---
name: decisioni-utente
description: come portare le decisioni all'utente: comportamenti e scelte in linguaggio naturale, con il dialogo AskUserQuestion e la scelta consigliata per prima, una domanda alla volta, mai liste di funzioni da approvare
metadata:
  type: feedback
---

# Come chiedere le decisioni all'utente

- **Comportamenti, non funzioni.** L'utente non può giudicare funzioni scritte da un agente: «non so
  cosa bisogna tenere o lasciare» (ICH-190, 2026-10-21). Le domande riguardano cosa vede l'utente e
  cosa si salva. La mappa sulle righe (funzioni, chiavi, file) la scrive l'agente con una regola
  approvata, e la controlla un revisore indipendente.
- **Con il dialogo `AskUserQuestion`, la scelta consigliata per prima (decisione dell'utente del
  2026-11-22).** Le decisioni si chiedono con `AskUserQuestion`, non in testo. Quando una scelta è
  migliore, è la prima opzione e l'etichetta finisce con «(consigliata)»; la descrizione dice
  perché. Una domanda per dialogo: i blocchi di domande l'utente li ha respinti due volte. La
  domanda si regge da sola, perché l'utente può vedere solo il dialogo. Fino al 2026-11-22 la regola
  voleva la domanda in testo: l'utente l'ha cambiata («voglio che usi AskUserQuestion e mi
  raccomandi quando possibile la scelta migliore»). Nel loop autonomo il dialogo è spento: vale
  `LOOP.md` (la domanda va in `handoff.md` e sulla issue).
- **Termini spiegati dentro la domanda.** Nomi come `trinity-memory`, shim MCP o export/import
  vanno spiegati in parole semplici: l'utente chiede chiarimenti quando un termine non è chiaro.
- **Nomi chiari nei config.** `"consent": { "recall": "all" }` si legge al contrario («approva
  tutto»). I valori dicono cosa fa la mod per ogni tipo di caso: `use`, `ask`, `drop`, `keep`.

**Perché:** in ICH-190 le domande per file e per funzione non hanno prodotto risposte; il QA sui
comportamenti ha chiuso il Gate A.

**Come applicare:** a ogni decisione che spetta all'utente (ADR di ICH-192, spec di ICH-193): prima
la regola o il comportamento, con un esempio; poi una sola domanda con `AskUserQuestion`, con la
scelta consigliata per prima. Le conseguenze tecniche le scrive l'agente.
