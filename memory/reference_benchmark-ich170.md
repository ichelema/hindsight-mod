---
name: benchmark-ich170
description: tabella delle varianti Haiku vs Luna su 117 finestre, lezioni, strumenti del benchmark di allora (persi; ricostruiti in spike/ich-194)
metadata:
  type: reference
---

# Risultati del benchmark (ICH-170)

Dataset: `hooks/hindsight/benchmark/artifacts/jev/` di Trinity, fuori da git e solo sul PC (da
salvare con ICH-185): 117 finestre confrontabili, 40 da salvare e 77 da scartare; nessuna memoria
esistente; Jev spento.

| Variante | Giuste | Sbagliate | Precisione | `uncertain` | p50 |
|---|---|---|---|---|---|
| Luna (produzione) | 28 | 23 | 54,9% | 4 | 4,4 s |
| Haiku `low` | 26 | 14 | 65,0% | 17 | 2,9 s |
| **Haiku `low` + addendum (scelta)** | 26 | **10** | **72,2%** | 9 | 2,7 s |
| Haiku `high` | 25 | 17 | 59,5% | 26 | 5,7 s |
| Haiku `low`, prompt tradotto in italiano | 9 | 2 | 81,8% (copertura 22,5%) | 1 | 1,2 s |
| Haiku `low`, prompt v2 riscritto (EN + correzioni) | 37 | 29 | 56,1% (copertura 92,5%) | 4 | 4,5 s |
| Haiku `low`, ibrido v2 + regole severe | 25 | 14 | 64,1% | 1 | 4,0 s |

Lezioni:

- Gli `uncertain` in più di Haiku venivano dal **lavoro non concluso** letto come "conoscenza
  non confermata". L'addendum li ha tolti (7 → 0 su quelle finestre).
- Più effort non migliora: `high` dà più `uncertain` e meno precisione.
- La struttura v2 (albero di decisione, esempi) aumenta la copertura ma triplica gli errori:
  *"one uncovered claim is enough"* spinge Haiku a salvare.
- Le modifiche al prompt sono state scritte guardando lo stesso dataset: rischio di
  adattamento. La verifica vera è il traffico reale dopo il merge.
- `covered_by`/`contradicted` non sono misurati: il dataset non ha memorie esistenti. Anche la
  sezione `## Command outcomes` non compare in nessuna finestra del dataset.

Riferimento del legacy su `jev2` (ICH-186, `reference_baseline-legacy`): `gpt-5.6-luna` + Jev 0.47
ha precisione 76,7% e copertura 49,3% (mediana di 3 giri); luna senza Jev circa 44%.

Strumenti del benchmark: **non esistono più** (2026-10-16: assenti sul PC e sulla VPS). La
controprova su `jev2` li ha ricostruiti dentro una mod in `spike/ich-194/` (ICH-194,
`reference_benchmark-ich194`). Com'erano fatti quelli di ICH-170:

- `~/.claude/tmp/haiku-bench/bench.py` — `prep <variante>` crea `cases.<variante>.json` con
  l'input di produzione (`evaluate_retain`); `score <file>` valida le risposte con
  `evaluate_retain` e confronta con Luna. Varianti: `base`, `rule`, `it`, `en`, `v2`, `v2en`,
  `v2enfix`, `hyb` (file `prompt_<variante>.txt`).
- `~/.claude/mods/haiku-gate-test/` — mod di test. Prompt `haiku-gate-bench <effort...> <variante...>`
  esegue i casi (4 in parallelo) e scrive `haiku_results.<variante>.<effort>.json`.
  Prompt `haiku-gate-test`: una sola chiamata di prova.
