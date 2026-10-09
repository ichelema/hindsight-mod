---
name: stato-e-roadmap
description: stato al 2026-10-09 (ICH-170 Done, ICH-171 Todo, server 0.10.3, check 36/36) e roadmap in 6 fasi
metadata:
  type: project
---

# Stato (2026-10-09)

| Elemento | Stato |
|---|---|
| ICH-170 «Provare a usare nel gate Haiku 5.5» | Done: esplorazione e benchmark conclusi |
| ICH-171 «Move the Hindsight retain gate to Claude Haiku 5.5 through a trinity-memory mod bridge» | Todo. Spec in `spec/spec.md` e su Linear |
| Macro spec (`spec/00-macro.md`) | bozza: milestone, aree, G1-G2; punti aperti in §7 |
| Mod del consenso (`spec/retain/us-01-domanda-consenso.md`) | in progettazione: D1, D2 (da rivedere), D3 (→ G1) decise; specifiche vuote |
| ICH-165 «Mod per debug retain» | Backlog; rientra nella mod unica |
| Server Hindsight (`hindsight-api-slim`) | **0.10.3** dal 2026-10-09 (`mise run install-hindsight`); backup prima dell'aggiornamento: `E:/var/backups/hindsight/hindsight-20261009T003948Z.dump` |
| `tools/hindsight-check.sh` | 36/36. Il check e2e del retain (sezione 9) gira con `HS_CFG_RETAIN_JEV_ENABLED=false` (commit `bc47c53`, 2026-10-09): lo stub approva una memoria finta che il Jev reale scartava. Quando ICH-171 §5.5 sostituisce lo stub OpenAI con lo stub del bridge, tenere spento anche Jev (scritto in spec §5.5). |

Roadmap (spec ICH-171 §11):

1. mod `trinity-memory` + bridge LLM via file, retain gate su Haiku (ICH-171);
2. filtro del recall su Haiku, con benchmark prima;
3. `/promote` su Haiku, poi rimozione di `api_json` e di ogni `OPENAI_*`;
4. trigger del retain nella mod (`classic.Stop` asincrono): via coda, processo detached, outbox, drain;
5. recall, iniezione, mental model, failcheck nella mod; ICH-165 come UI;
6. ritiro degli hook Python e della sentinella.

**Coerenza fra le spec:** G1 (via tutto il Python, `spec/00-macro.md` §6) è la destinazione; ICH-171 fase 1 tiene il
Python e cambia solo la chiamata al modello. Allineare le due spec prima della fase 4.
