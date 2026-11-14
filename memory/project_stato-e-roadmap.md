---
name: stato-e-roadmap
description: stato al 2026-10-23 (PLAYBOOK.md piano unico, Linear M0-M6 con M0 chiusa e M1 corrente, Gate A approvato, 15 ADR di ICH-192 unite (PR #10), benchmark ICH-194 Done (PR #11) con modelli scelti, ICH-171 cancellata, server 1.0.0 sulla VPS) e dove sta la roadmap
metadata:
  type: project
---

# Stato (2026-10-23)

| Elemento | Stato |
|---|---|
| Piano | `PLAYBOOK.md` è il piano unico (commit `710a462`). Il piano rev. 2 è rimosso (ultima versione nel commit `502cfa2`); playbook v1, revisione e piano di semplificazione in `C:\Download` sono cancellati |
| Linear | Progetto «Hindsight-mod», milestone «M0 — Evidence» … «M6 — Release». **M0 chiusa** il 2026-10-22 (merge della PR #8, ICH-186 Done). Milestone corrente: **M1 — Design & Feasibility**: ICH-190 Done (Gate A, matrice approvata il 2026-10-21), ICH-191 (spike) Done il 2026-10-22 (PR #9, risposte in `doc/spike-ich191.md`), ICH-192 (ADR) Done il 2026-10-23 (PR #10, 15 ADR in `docs/adr/`, la 0014 accettata dopo ICH-194); ICH-194 (benchmark di Haiku e luna su gate e filtro) misurato il 2026-10-23 (`doc/benchmark-modelli.md`, `reference_benchmark-ich194`), Done il 2026-10-23 (PR #11 unita, `c487e5c`): l'utente ha scelto gate luna + Jev 0.49 e filtro Haiku via API (ADR 0014 accettata, ADR 0015); ICH-193 (spec per area) senza blocchi aperti, in Backlog |
| ICH-186 | Done: baseline del 2026-10-21 sulla VPS, PR #8 unita il 2026-10-22 (`reference_baseline-legacy`, `doc/baseline-legacy.md`) |
| ICH-170 | Done: benchmark Haiku contro luna (`reference_benchmark-ich170`) |
| ICH-171 | Canceled il 2026-10-16: il bridge via file teneva vivo il Python (opzione B) |
| ICH-173 | Done: recorder `HINDSIGHT_RECORD=1`; le prime 96 registrazioni le ha fatte ICH-186 |
| Server Hindsight | `hindsight-api-slim` 1.2.1, solo sulla VPS (verificato il 2026-11-14: pacchetto e `info.version` di `/openapi.json`; 1.0.0 dal 2026-10-16; contratto e tipi in `doc/api/`, ICH-468) |
| Contratto API in `doc/api/` | Allineato al server con ICH-187; versione e differenze in `doc/api/endpoints.md` |
| Consenso (`spec/retain/us-01`) | D4 (2026-10-21) e ADR 0006-0008 (2026-10-23): pannello laterale con Sì / No, casi configurabili, domanda del recall che trattiene il prompt fino al clic (al massimo 60 s), fascia sotto la soglia del pannello con i tasti `s` / `n`; D2 superata dall'opzione B; specifiche in ICH-193 |
| Mod `hindsight-mod/` | Non ancora creata (M2) |

La roadmap sta in `PLAYBOOK.md` §6; cosa fare adesso sta su Linear. Questa memoria tiene solo la
milestone corrente.
