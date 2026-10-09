---
name: decisioni-prese
description: gate su claude-haiku-5-5 effort low + addendum; precisione prima della copertura; prompt EN, documenti IT; solo $.model.complete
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
