---
name: decisioni-prese
description: gate su claude-haiku-5-5 effort low + addendum; precisione prima della copertura; prompt EN, documenti IT; solo $.model.complete; progetto unico fuori da Trinity (G2)
metadata:
  type: project
---

# Decisioni prese

- **Modello del retain gate:** `claude-haiku-5-5`, effort `low`, prompt di produzione
  `GATE_PROMPT` **in inglese** + addendum alla regola 3 sul lavoro non concluso (testo esatto in
  `spec/spec.md` §5.2).
- **Priorità dell'utente:** una memoria sbagliata costa più di una memoria persa. A parità di
  condizioni vince la variante più precisa.
- **Lingua:** prompt dei modelli in inglese; issue e spec Linear in inglese; documenti di lavoro
  e risposte all'utente in italiano.
- **Niente API key Anthropic, niente `claude -p`, niente processi nuovi** per le chiamate LLM:
  solo `$.model.complete` dentro la mod.
- **Progetto unico fuori da Trinity** (G2, 2026-10-10): `D:\Sviluppo\Progetti\hindsight-mod\`
  contiene progettazione e codice della mod (`trinity-memory/`). L'utente vuole progettarla e
  svilupparla come progetto a sé; più avanti deciderà se usarla dentro Trinity o dal
  marketplace. Il Python e il cutover in `hooks.json` restano PR su Trinity.
