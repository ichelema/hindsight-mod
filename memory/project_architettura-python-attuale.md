---
name: architettura-python-attuale
description: flusso retain/drain degli hook Python di oggi, numeri di produzione, soglia Jev, file chiave
metadata:
  type: project
---

# Architettura Python attuale (da sostituire)

- **Retain:** lo `Stop` accoda (`hindsight-retain.sh`) → al prompt dopo `hindsight-recall.sh` →
  `retain_at_prompt` lancia un processo **detached** `hindsight-retain-worker.py --queued` →
  `evaluate` → `evaluate_retain` (dedup: recall top-8 + completamento documenti, max 40; LLM;
  validazione fail-closed; Jev su `retain`) → POST `/memories` oppure pending + domanda →
  outbox `<session>.out.json`, raccolto dall'hook entro 6 s o al prompt dopo.
- **Drain:** `hindsight-sentinel.sh` gira **dopo** la chiusura di Claude e valuta le code
  rimaste (`--drain`). Una mod non può servirlo. Dal 2026-10-06: 14 finestre nel drain, 0 salvate.
- **Produzione dal 2026-10-06 (184 eventi):** 45 `jev_rejected`, 38 `retain`, 22 `uncertain`,
  26 `duplicate`. Log: `E:\AI\Claude\Trinity\logs\hindsight-debug.log`, evento `retain_gate`.
- **Soglia Jev** `0.47`: calibrata sui verdetti di Luna; da ricontrollare con Haiku.
- File chiave: `hooks/hindsight/hindsight-retain-worker.py` (2031 righe),
  `lib/hindsight_retain_gate.py` (916; `GATE_PROMPT`, `GATE_SCHEMA`, `evaluate_retain`),
  `lib/hindsight_recall_filter.py` (`api_json` verso OpenAI), `lib/hindsight_config.py`,
  `hindsight.config.json`.
