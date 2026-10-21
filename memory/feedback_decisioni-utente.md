---
name: decisioni-utente
description: come portare le decisioni all'utente: comportamenti e scelte in linguaggio naturale, una domanda alla volta, mai liste di funzioni da approvare
metadata:
  type: feedback
---

# Come chiedere le decisioni all'utente

- **Comportamenti, non funzioni.** L'utente non può giudicare funzioni scritte da un agente: «non so
  cosa bisogna tenere o lasciare» (ICH-190, 2026-10-21). Le domande riguardano cosa vede l'utente e
  cosa si salva. La mappa sulle righe (funzioni, chiavi, file) la scrive l'agente con una regola
  approvata, e la controlla un revisore indipendente.
- **Una domanda alla volta, in testo.** Niente dialoghi `AskUserQuestion` con blocchi di domande:
  l'utente li ha respinti due volte. Una domanda per messaggio, in linguaggio naturale; l'utente
  risponde in testo e l'agente si segna la risposta.
- **Termini spiegati prima della domanda.** Nomi come `trinity-memory`, shim MCP o export/import
  vanno spiegati in parole semplici: l'utente chiede chiarimenti quando un termine non è chiaro.
- **Nomi chiari nei config.** `"consent": { "recall": "all" }` si legge al contrario («approva
  tutto»). I valori dicono cosa fa la mod per ogni tipo di caso: `use`, `ask`, `drop`, `keep`.

**Perché:** in ICH-190 le domande per file e per funzione non hanno prodotto risposte; il QA sui
comportamenti ha chiuso il Gate A.

**Come applicare:** a ogni decisione che spetta all'utente (ADR di ICH-192, spec di ICH-193): prima
la regola o il comportamento, con un esempio; poi una sola domanda. Le conseguenze tecniche le
scrive l'agente.
