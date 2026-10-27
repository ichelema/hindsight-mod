---
status: accepted
date: 2026-10-24
---

# Avviso del failcheck nella fascia sopra il prompt, fuori dal contesto

Il failcheck della mod controlla le anomalie (operazioni fallite sul server, retain non arrivati, reranker degradato)
senza trattenere il prompt. L'avviso compare nella fascia sopra il prompt e resta lì finché la persona lo chiude con
«Chiudi» (tasto `c`). Il modello non riceve l'avviso.

- **Stesse parole di oggi.** I titoli che oggi sono markdown (`##`, `**`) diventano testo in grassetto, perché la fascia
  non disegna il markdown. Logica del controllo, finestra di 24 h e avviso una volta sola restano come oggi.
- **Fascia condivisa:** valgono le regole dell'ADR 0008. La mod chiama sempre `next(e)` e mette l'avviso sotto; cede la
  fascia a un sondaggio di Claude Code; una domanda del consenso sta sopra l'avviso.
- **Solo terminale e desktop.** La fascia esiste solo lì: in `claude -p` e nei subagenti il failcheck non gira.
- **Solo i prompt della persona.** Il controllo parte per i prompt scritti dalla persona (`origin.kind` `composer`,
  senza `isMeta`), non per quelli di schedule, plugin o altre sessioni.
- **Avviso aperto nello stato della sessione** (ADR 0011): un reload della mod non lo toglie; a fine sessione si
  cancella.

**Perché:** decisione dell'utente del 2026-10-24 (spec «knowledge page e failcheck», D1). L'avviso è per la persona, non
per il modello: nel contesto sporca la conversazione e si accumula nel transcript, come il debug (ADR 0009). La fascia
resta visibile finché la persona la chiude. Il prompt non aspetta più un server lento. In `claude -p` il loop autonomo
non segna più gli avvisi come mostrati prima che la persona li veda.

**Opzioni scartate dall'utente (2026-10-24):**

- l'avviso nel contesto del modello, come oggi;
- una riga di avviso nella conversazione con `$.ui.log`: visibile e fuori dal contesto, ma scorre via con la
  conversazione.

**Rispetto al legacy:** oggi l'hook `UserPromptSubmit` trattiene il prompt (timeout dell'hook 30 s), gira anche in
`claude -p` e mette l'avviso in `additionalContext` (FC:283-313). Cambiano il canale, l'attesa del prompt e il
comportamento in `claude -p`. Il testo e la logica del controllo restano PRESERVE.
