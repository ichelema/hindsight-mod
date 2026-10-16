---
name: stato-e-roadmap
description: stato al 2026-10-16 (PLAYBOOK.md piano unico, Linear M0-M6 con M0 corrente, ICH-171 cancellata, server 1.0.0 sulla VPS) e dove sta la roadmap
metadata:
  type: project
---

# Stato (2026-10-16)

| Elemento | Stato |
|---|---|
| Piano | `PLAYBOOK.md` è il piano unico (commit `710a462`). Il piano rev. 2 è rimosso (ultima versione nel commit `502cfa2`); playbook v1, revisione e piano di semplificazione in `C:\Download` sono cancellati |
| Linear | Progetto «Hindsight-mod», milestone «M0 — Evidence» … «M6 — Release». Milestone corrente: **M0** (ICH-184…189 e ICH-174) |
| ICH-170 | Done: benchmark Haiku contro luna (`reference_benchmark-ich170`) |
| ICH-171 | Canceled il 2026-10-16: il bridge via file teneva vivo il Python (opzione B) |
| ICH-173 | Done: recorder `HINDSIGHT_RECORD=1`, ancora 0 registrazioni; serve alla baseline (ICH-186) |
| Server Hindsight | `hindsight-api-slim` 1.0.0, solo sulla VPS (verificato il 2026-10-16: pacchetto e `info.version` di `/openapi.json`) |
| Contratto API in `doc/api/` | Allineato al server con ICH-187; versione e differenze in `doc/api/endpoints.md` |
| Consenso (`spec/retain/us-01`) | D1 (fascia sopra il prompt) valida; D2 superata dall'opzione B; specifiche da scrivere in M1 |
| Mod `trinity-memory/` | Non ancora creata (M2) |

La roadmap sta in `PLAYBOOK.md` §6; cosa fare adesso sta su Linear. Questa memoria tiene solo la
milestone corrente.
