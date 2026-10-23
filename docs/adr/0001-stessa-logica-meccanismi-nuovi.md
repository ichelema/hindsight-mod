---
status: accepted
date: 2026-10-16
---

# Stessa logica del legacy, meccanismi nuovi (opzione B)

La mod prende dal legacy di Trinity (`hooks/hindsight/`) la **logica**: finestre, soglie, filtri,
prompt del gate, testi mostrati e payload verso Hindsight. Riprogetta i **meccanismi**: tempi,
consenso, stato e processi. Il codice si riscrive da zero in TypeScript.

Ogni scostamento dalla logica del legacy richiede una ADR approvata dall'utente. Un comportamento
del legacy che sembra un bug si segnala e si decide in una ADR: non si corregge in silenzio.

**Perché:** la logica del legacy è il riferimento misurato (baseline ICH-186,
`doc/baseline-legacy.md`). I suoi meccanismi (processo staccato, outbox, pending su file, consenso
in chat) sono il problema che la mod risolve.

**Opzioni scartate:**

- porting 1:1 del piano rev. 2, con gemelli file per file e replay golden identico;
- bridge via file verso il Python (ICH-171, cancellata il 2026-10-16): teneva vivo il Python.

**Conseguenze:** la parità con il legacy si misura sulla logica (decisioni e chiamate a Hindsight),
non sui meccanismi. Le differenze di logica ammesse sono solo quelle marcate INTENTIONAL CHANGE in
una ADR: 0007 (durata delle domande) e 0013 (redazione dei segreti); 0006 quando l'utente sceglie
un valore non di default nel config del consenso; 0014 e 0015 se cambiano modello o soglia.
