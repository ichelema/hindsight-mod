---
name: regole-porting
description: regole di lavoro sulla mod secondo l'opzione B (stessa logica, meccanismi nuovi, ADR per ogni scostamento, clean room, core puro, legacy funzionante fino al passaggio, una issue per sessione, tipi generati, G1) e i divieti
metadata:
  type: feedback
---

# Regole di lavoro sulla mod

Valgono in ogni sessione del progetto. Fonte: `PLAYBOOK.md` (§1, §8, §10). Sostituiscono le regole
di porting 1:1 del piano rev. 2, rimosso il 2026-10-16.

1. **Stessa logica, meccanismi nuovi (opzione B).** Dal legacy si prendono finestre, soglie,
   filtri, prompt del gate e payload verso Hindsight. Tempi, consenso, stato e processi si
   riprogettano per la mod. Niente gemelli file per file.
2. **Ogni scostamento dalla logica del legacy richiede una ADR approvata** (`docs/adr/`). Un
   comportamento del legacy che sembra un bug si segnala e si decide in ADR, non si corregge in
   silenzio.
3. **Clean room.** Chi scrive il TypeScript non legge il Python di `hooks/hindsight/` di
   Trinity (regola `deny` con i percorsi del PC e della VPS, `PLAYBOOK.md` §5): lavora da
   specifiche, ADR e casi registrati. Prompt e costanti esatti stanno nelle specifiche.
4. **Core puro, `$` solo ai bordi.** La logica riceve porte iniettate (`HttpPort`, `StorePort`,
   `ClockPort`, `EnvPort`, `FsPort`, `ModelPort`); solo `hooks/register.ts` e gli adapter
   conoscono `$`.
5. **Legacy funzionante fino al passaggio.** Il percorso hook resta com'è, senza semplificazioni.
   Ogni funzione passa alla mod con il suo interruttore e si torna indietro riaccendendolo.
6. **Una issue = una sessione = un branch**, con PR e merge dell'utente (`PLAYBOOK.md` §10). Se una
   issue cresce oltre una sessione, si spezza.
7. **Tipi Hindsight generati, mai scritti a mano**, dal contratto del server sulla VPS, con il
   comando di `doc/api/endpoints.md` (`--default-non-nullable false`). Il `.d.ts` si copia in
   `src/hindsight/`. Un cambio di versione del server è una issue a sé.
8. **G1 sul percorso hook:** nessuna funzione della mod si appoggia al Python con `$.process.run` o
   con flag del worker. Esempio: al «Sì» del consenso la POST la fa la mod.

## Divieti

- import di `claude-code` in `src/core`;
- `any` o cast per nascondere problemi;
- modifiche ai casi registrati della baseline e ai file generati in `doc/api/`;
- scritture su bank Hindsight di produzione nei test;
- `$.process.run` verso il Python.

**Perché:** la logica del legacy è il riferimento verificato; i suoi meccanismi (processi staccati,
outbox, file di pending, consenso in chat) sono il problema che la mod risolve. Il core senza
`claude-code` resiste ai cambi dell'API delle mod, che è in EARLY ACCESS, e si testa con i fake;
`any` spegne il controllo che rende `limit` nel recall un errore di compilazione.

**Come applicare:** a ogni issue della mod e prima di ogni commit. Se un passo richiede di violare
una regola: fermarsi e chiedere.
