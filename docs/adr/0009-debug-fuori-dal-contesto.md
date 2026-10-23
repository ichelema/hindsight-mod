---
status: accepted
date: 2026-10-21
---

# Debug nel pannello, mai nel contesto del modello

I dati di debug di oggi (`recall_debug_in_context`, `retain_debug_in_context`, `gate_debug_output`:
candidate, punteggi, verdetti, testo iniettato, tempi) vanno nel pannello di debug della mod
(Inspector, ICH-165) e nel log di debug della mod. Non entrano mai nel contesto del modello. I
contenuti restano quelli di oggi, redatti secondo l'ADR 0013.

**Perché:** il debug nel contesto sporca il contesto del modello e si accumula nel transcript
(decisione dell'utente del 2026-10-21, ICH-190).

**Rispetto al legacy:** meccanismo (REPLACE nella matrice di `doc/inventario-legacy.md`).
