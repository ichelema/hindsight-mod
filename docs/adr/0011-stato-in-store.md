---
status: accepted
date: 2026-10-23
---

# Stato in `$.store`: una chiave per sessione o per domanda, niente lock

**Rivista dall'ADR 0036 (2026-12-07):** dalla 2.1.335 `$.store` ha la lettura con la versione e `set`/`delete`
condizionali (`ifVersion`), provati dal vivo dallo spike ICH-654. Dove un altro processo può scrivere la stessa chiave
fra una lettura e una scrittura, la mod usa la condizione; le regole qui sotto restano.

Lo stato che deve sopravvivere a un reload della mod sta in `$.store`: un file JSON per plugin,
4 MiB in tutto, permessi `0600`. `$.store` ha solo `get`, `set`, `delete` e `keys`, senza
compare-and-set (così con Claude Code 2.1.308; dalla 2.1.335 c'è, e l'ADR 0036 dice dove si usa). Lo spike ICH-191 (`doc/spike-ich191.md` §1) ha mostrato due fatti: le chiavi
distinte di più sessioni non si perdono, ma il read-modify-write della stessa chiave da due sessioni
perde scritture. Da qui le regole:

1. **Una chiave per sessione o per domanda** (per esempio il contatore dei prompt della sessione, una
   chiave per ogni domanda aperta). Mai una lista condivisa riscritta da più sessioni. Così non
   servono lock tra sessioni.
2. **Una scrittura alla volta dentro la sessione.** Due gate della stessa sessione possono finire
   insieme (ADR 0010): la mod mette in serie le scritture sulla stessa chiave.
3. **Una domanda si consuma una volta.** La risposta cancella la sua chiave. Se la POST dopo il Sì
   fallisce, la domanda torna aperta, come oggi.
4. **Lo stato di una sessione nasce al primo evento con un id sconosciuto.** Dopo `/clear` Claude
   Code apre un id nuovo senza `session.start` (spike §5).
5. **Pulizia.** A `session.end` la mod cancella le chiavi della sessione: le domande aperte si
   scartano (ADR 0007). Le chiavi di una sessione chiusa senza `session.end` (crash) le cancella una
   sessione successiva, dopo una soglia di inattività fissata dalla spec, e mostra l'avviso. La
   soglia serve perché un'altra sessione aperta in parallelo può essere ancora viva.

**Perché:** lo store è unico per plugin e condiviso da tutte le sessioni; il limite di 4 MiB vale
per tutte insieme.

**Rispetto al legacy:** oggi lo stato sta in file per `session_id` e cwd, con lock best-effort
`flock`/`msvcrt` e scritture atomiche. Nella matrice di `doc/inventario-legacy.md`: `acquire` e
`unlock` (POSIX e Windows) passano a REMOVE; `file_lock` passa a REPLACE con la scrittura in serie
nella sessione; i file di pending e di stato passano alle chiavi di `$.store`.
