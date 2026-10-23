---
status: accepted
date: 2026-10-23
---

# Gate a fine turno, senza processi staccati né outbox

A `turn.complete` la mod conta i prompt valutati. Quando tocca (ogni 3 prompt, finestra di 4 turni
con 1 in comune, come oggi), la mod lancia gate, Jev e controllo delle contraddizioni senza `await`:
il turno non aspetta. Quando il gate finisce, l'esito va nello stato (ADR 0011) e la domanda, se
serve, nel pannello o nella fascia (ADR 0008).

- **Niente processo staccato e niente outbox.** Spariscono il worker `--deferred`, il file di esito
  e la sua fusione nella risposta del recall al prompt dopo.
- **Gate sovrapposti ammessi.** Un turno nuovo o l'interruzione dell'utente non fermano un gate in
  volo (spike ICH-191, `doc/spike-ich191.md` §2). La mod non lo annulla: `$.http.fetch` non ha
  `signal`.
- **Turni interrotti.** `turn.complete` scatta anche per un turno interrotto (`isAborted`). Vale la
  logica di oggi, `turn_incomplete`: il turno si salta e rientra nella finestra dopo.
- **Tempi di oggi:** recall 10 s, Voyage 6 s, filtro 10 s, gate 20 s, Jev 5 s, POST e PATCH 10 s.
  `$.http.fetch` non ha un timeout per chiamata (30 s fissi): ogni fetch va in gara con
  `$.clock.sleep` del tempo di oggi, e la richiesta che perde resta in volo fino a 30 s, anche
  all'uscita di `claude -p`. Le chiamate a `$.model.complete` usano `timeoutMs`.

**Perché:** il processo staccato e l'outbox esistevano perché l'hook Python doveva uscire subito.
Nella mod `$` resta usabile dopo il ritorno dell'hook, quindi il gate gira nel processo di Claude
Code e la domanda compare a fine turno, non al prompt dopo.

**Rispetto al legacy:** la logica (finestre, gate, Jev, contraddizioni, tempi) è PRESERVE. Il
blocco outbox di W passa a REMOVE: `retain_outbox_dir`, `_remove_quiet`, `outbox_path`,
`_write_outbox`, `_read_outbox`, `_strip_marker`, `_spawn_deferred`, `PromptRetain.gate_output`,
`run_deferred`. I testi che oggi l'outbox porta al prompt dopo passano nella spec.
