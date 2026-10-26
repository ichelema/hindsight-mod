---
status: accepted
date: 2026-10-26
---

# Context del salvataggio: campo modificabile con la proposta del modello

INTENTIONAL CHANGE.

**Oggi:** quando il gate non dà il context, il worker mette la POST in attesa e chiede a Claude, in `additionalContext`,
di proporre una riga di dominio dentro la domanda in chat (testo `propose`, W:1199-1204). Al «sì» il legacy sceglie il
context in quest'ordine (G:742-797):

1. la risposta `context: <testo>` della persona, anche dopo «sì,» (`retain_consent_context`);
2. il context del gate;
3. la proposta di Claude, ripescata dall'ultimo messaggio assistant con una regex (`retain_context_from_transcript`);
4. la riga di ripiego da repo e branch (`fallback_context`).

Nel log di oggi il context mancava in 14 domande su 103.

**Con la mod:** ogni domanda di salvataggio porta un context iniziale, che il pannello mostra in un campo modificabile
(spec della UI):

1. il context del gate, se non è vuoto;
2. altrimenti la proposta del modello: alla creazione della domanda la mod chiama `retain_gate_model` con un prompt
   nuovo, che riusa il testo `propose` di oggi (`spec/retain/spec.md` §12);
3. se la chiamata fallisce o la proposta è vuota, la riga di ripiego di oggi.

Con Sì la mod salva con il testo del campo; se la persona lo ha cambiato, il context è «indicato da te». Il testo scritto
dalla persona passa da `redact` prima di uscire dalla macchina (ADR 0013). Nei tipi 2.1.310 la superficie mobile non ha
ancora un campo di testo: dove il campo manca, la spec della UI decide come mostrare la domanda, e un Sì senza campo salva
con il context iniziale.

**Perché:** decisione dell'utente del 2026-10-26 (spec «retain», scelta D2). Con i bottoni la chat non c'è più (ADR
0006), quindi i passi 1 e 3 di oggi vanno sostituiti. Questa opzione rifà tutti e quattro i passi: il testo della
persona, il gate, la proposta, la riga di ripiego.

**Opzioni scartate dall'utente (2026-10-26):** solo la riga di ripiego, senza chiamate; la proposta del modello senza
campo modificabile.

**Costo:** una chiamata in più a OpenAI in circa 1 domanda di salvataggio su 7, e un campo di testo nel pannello.

**Rispetto al legacy:** in `doc/inventario-legacy.md` la riga `retain_consent_context` passa da «REPLACE (?)» a REPLACE
con il campo del pannello; `retain_context_from_transcript` resta REMOVE, sostituita dalla proposta del modello;
`fallback_context` resta PRESERVE.
