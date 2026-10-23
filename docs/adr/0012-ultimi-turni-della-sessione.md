---
status: accepted
date: 2026-10-23
---

# Gli ultimi turni della sessione non si valutano, come oggi

Alla fine della sessione restano da 1 a 3 turni dopo l'ultima finestra valutata. Come oggi, la mod
non li valuta e si perdono. La mod non ha una coda di fine sessione in `$.store`.

`session.end` dà alla mod 1,5 s in tutto (spike ICH-191, `doc/spike-ich191.md` §5), mentre il gate
dura circa 3,5 s al p50 nell'uso reale (`doc/baseline-legacy.md` §1). Quindi la valutazione non
entra nella chiusura.

**Opzioni scartate dall'utente (2026-10-23):**

- salvare gli ultimi turni dopo ogni turno e valutarli in background alla sessione dopo nello
  stesso progetto, con lo scarto dopo 7 giorni: copriva anche crash e terminale chiuso;
- in più, con `/exit`, trattenere l'uscita 5–10 s per valutarli subito.

**Rispetto al legacy:** PRESERVE (A.1 di `PLAYBOOK.md`: l'ultimo turno non si valuta mai e fino a
3 turni dopo l'ultimo multiplo di 3 si perdono). Cadono il beneficio «Nessun turno perso» di
`PLAYBOOK.md` §3 e il contratto «coda di fine sessione» del retain (§6, §11).
