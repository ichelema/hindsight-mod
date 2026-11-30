---
name: stato-e-roadmap
description: stato al 2026-11-30 (PLAYBOOK.md piano unico, Linear M0-M6 con M0 chiusa, issue di M1 unite, M2 — Foundation senza issue aperte, M3 — Memory Engine corrente dal 2026-11-28, issue unite su master, server 1.2.1 sulla VPS, contratto e tipi allineati con ICH-468) e dove sta la roadmap
metadata:
  type: project
---

# Stato (2026-11-30)

| Elemento | Stato |
|---|---|
| Piano | `PLAYBOOK.md` è il piano unico (commit `710a462`). Il piano rev. 2 è rimosso (ultima versione nel commit `502cfa2`); playbook v1, revisione e piano di semplificazione in `C:\Download` sono cancellati |
| Linear | Progetto «Hindsight-mod», milestone «M0 — Evidence» … «M6 — Release». **M0 chiusa** il 2026-10-22 (merge della PR #8, ICH-186 Done). M2 — Foundation senza issue aperte su Linear (prima PR unita: ICH-235, PR #15, il 2026-11-17). Milestone corrente dal 2026-11-28, su decisione dell'utente: **M3 — Memory Engine** |
| M1 — Design & Feasibility | ICH-190 Done (Gate A, matrice approvata il 2026-10-21), ICH-191 (spike) Done il 2026-10-22 (PR #9, risposte in `doc/spike-ich191.md`), ICH-192 (ADR) Done il 2026-10-23 (PR #10, 15 ADR in `docs/adr/`, la 0014 accettata dopo ICH-194); ICH-194 (benchmark di Haiku e luna su gate e filtro) misurato il 2026-10-23 (`doc/benchmark-modelli.md`, `reference_benchmark-ich194`), Done il 2026-10-23 (PR #11 unita, `c487e5c`): l'utente ha scelto gate luna + Jev 0.49 e filtro Haiku via API (ADR 0014 accettata, ADR 0015); ICH-193 (spec per area): al 2026-10-23 in Backlog senza blocchi aperti, unita il 2026-11-15 (PR #14) |
| M2 — unite su `master` | ICH-235 (PR #15), ICH-236 (PR #16), ICH-239 (PR #17), ICH-237 (PR #18, config), ICH-238 (PR #19, bank), ICH-242 (PR #20, knowledge page), ICH-544 (PR #21, ADR 0029), ICH-243 con ICH-564 e ICH-565 (PR #22, failcheck in shadow, ADR 0030), ICH-240 (PR #23, stato di sessione), ICH-241 (PR #24, battito e sessioni morte), ICH-578 (PR #25), ICH-579 (PR #26), ICH-543 (PR #27), ICH-571 (PR #28), ICH-570 (PR #29), ICH-573 (PR #30), ICH-587 (PR #31), ICH-244 (PR #32, failcheck live nella fascia), ICH-555 (PR #33, nomi `.` e `..` fermati nel client, ADR 0029 estesa), ICH-245 (PR #34, marker locali del failcheck: retain non arrivati, reranker degradato, passi 3 e 4), ICH-597 (PR #35, chiave `fc:rr:` della sessione ai passi 4 e 5 in serie con il recall, merge `ad294ca`), ICH-526 (PR #36, `redact` in tempo lineare con gli stessi esiti, merge `0395dd5`), ICH-246 (PR #37, recall in shadow su un bank con il filtro spento, soglie come testo, merge `ae221e1`), ICH-247 (PR #38, filtro Haiku via API con bypass e fail-open, scelta del consenso con `RecallConsentPort`, merge `6c0b8e5`), ICH-248 (PR #39, recall su più bank con il rerank di Voyage e la porta del reranker degradato, ADR 0018 estesa, merge `d402e7e`), ICH-249 (PR #40, recall `live` con il pannello `hindsight-recall`, porta `log` del core, reranker degradato collegato, merge `439137b`), ICH-250 (PR #41, vettori di contratto del recall sulle 96 registrazioni golden, solo test, merge `91daab9`), ICH-598 (PR #42, benchmark del gate con e senza gli esiti dei comandi, ADR 0031: esiti fuori dal retain e insieme largo tolto, ICH-251 annullata, merge `e8a130a`), ICH-252 (PR #43, finestra del retain a fine turno e contatore in shadow, `SessionState.update`, ADR 0032: `retain_window_max_chars` almeno 30, merge `7da62ff`), ICH-253 (PR #44, candidati del gate con il completamento per documento, merge `c28ab62`), ICH-254 (PR #45, gate `gpt-5.6-luna` su OpenAI nel lavoro staccato dopo `next(e)`, in shadow, con i candidati di ICH-253 e l'evento `retain_gate`, merge `8b829b6`). Com'è fatta la mod: `project_architettura-mod.md` |
| ICH-186 | Done: baseline del 2026-10-21 sulla VPS, PR #8 unita il 2026-10-22 (`reference_baseline-legacy`, `doc/baseline-legacy.md`) |
| ICH-170 | Done: benchmark Haiku contro luna (`reference_benchmark-ich170`) |
| ICH-171 | Canceled il 2026-10-16: il bridge via file teneva vivo il Python (opzione B) |
| ICH-173 | Done: recorder `HINDSIGHT_RECORD=1`; le prime 96 registrazioni le ha fatte ICH-186 |
| Server Hindsight | `hindsight-api-slim` 1.2.1, solo sulla VPS (verificato il 2026-11-14: pacchetto e `info.version` di `/openapi.json`; 1.0.0 dal 2026-10-16; contratto e tipi in `doc/api/`, ICH-468) |
| Contratto API in `doc/api/` | Allineato al server 1.2.1 con ICH-468 (contratto e tipi, PR #13, 2026-11-14); prima con ICH-187. Versione e differenze in `doc/api/endpoints.md` |
| Consenso (`spec/retain/us-01`) | D4 (2026-10-21) e ADR 0006-0008 (2026-10-23): pannello laterale con Sì / No, casi configurabili, domanda del recall che trattiene il prompt fino al clic (al massimo 60 s), fascia sotto la soglia del pannello con i tasti `s` / `n`; D2 superata dall'opzione B; specifiche in ICH-193 |
| Mod `hindsight-mod/` | Creata in M2 (ICH-235, PR #15, 2026-11-17); com'è fatta oggi: `project_architettura-mod.md` |

La roadmap sta in `PLAYBOOK.md` §6; cosa fare adesso sta in `handoff.md` e su Linear. Questa memoria
tiene la milestone corrente e le issue unite.
