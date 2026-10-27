---
status: accepted
date: 2026-10-24
---

# Knowledge page anche dopo `/clear` e dopo la compattazione

La mod mette il blocco delle knowledge page nel contesto quando `classic.SessionStart` arriva con `source` `startup`,
`clear` o `compact`. Con `resume` e `fork` non lo mette: il transcript ha già il blocco.

- Blocco, pagine, attesa del server e taglio restano quelli di oggi (spec «knowledge page e failcheck», §4).
- Ogni iniezione costa un blocco fino a `mental_models_inject_max_chars` caratteri (9500); il 2026-10-24 le due pagine
  fanno circa 3200 caratteri.

**Perché:** decisione dell'utente del 2026-10-24 (spec «knowledge page e failcheck», D2). Dopo `/clear` la conversazione
si svuota e il modello perde il blocco; dopo la compattazione del blocco resta al massimo quello che entra nel riassunto.
In tutti e due i casi il modello riparte senza profilo e convenzioni fino alla sessione dopo.

**Opzione scartata dall'utente (2026-10-24):** solo all'avvio della sessione, come oggi.

**Rispetto al legacy:** oggi `hindsight-mm-inject.sh` gira solo con il matcher `startup` (HJ:22-26). Cambia quando la
mod inietta; il contenuto del blocco resta PRESERVE.
