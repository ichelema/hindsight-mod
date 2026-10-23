---
status: accepted
date: 2026-10-16
---

# Passaggio una funzione alla volta, con gli interruttori del legacy

Le funzioni passano dal legacy alla mod in quest'ordine: knowledge page (mental model all'avvio),
failcheck, recall, retain. Dopo il retain passano gli strumenti, uno alla volta (decisione del
2026-10-21, ICH-190; perimetro in ADR 0004).

- Ogni funzione nasce nella mod dietro un flag `off | shadow | live` in `userConfig`.
- Al passaggio, nello stesso momento, il flag della mod va a `live` e l'interruttore del legacy si
  spegne. Mai tutti e due attivi, per non elaborare due volte.
- Rollback: flag `off` nella mod e interruttore riacceso nel legacy.
- Fino al passaggio il percorso hook del legacy resta congelato: solo correzioni di bug che
  bloccano la baseline. Dopo l'ultimo passaggio si toglie, con una PR su Trinity.

**Perché:** il rischio resta su una funzione alla volta, il ritorno indietro è immediato e lo
shadow confronta mod e legacy sugli stessi eventi.
