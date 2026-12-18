# Benchmark recall

- Sottocomando: `recall`
- Data del rapporto (UTC): 2026-12-18T14:10:12.191Z
- Corsa: iniziata il 2026-12-18T14:10:06.869Z (UTC), versione della mod 0.1.0
- Server: `http://127.0.0.1:8888/v1/default`; bank: `trinity-project`; K 3
- Config della corsa: `recall_max_prompt_chars` = `1500`, `recall_budget` = `"mid"`, `recall_max_tokens` = `2048`, `recall_tags` = `["claude-code"]`, `recall_tags_match` = `"any"`, `recall_types` = `["observation","world","experience"]`, `recall_include_entities` = `false`, `recall_min_semantic` = `null`, `recall_min_keyword` = `null`, `recall_min_reranker` = `0.45`, `recall_min_final` = `null`, `recall_timeout` = `10`, `recall_rerank_timeout` = `6`, `recall_per_bank_candidates` = `6`, `recall_max_results` = `3`, `recall_max_results_multibank` = `5`, `recall_min_rerank_score` = `0.6`
- Dataset: `gold_questions.json` sha256 `04c77d40a0e5f22b2400599abfe351e20b8938db68fd59d821300c838f7b5e05`
- Nota sul dataset: `q02` chiede l'embedder «ora in produzione» e si aspetta ZeroEntropy, spento il 2026-09-04
- Nota sul dataset: `q01` e `q14` chiedono fatti storici
- Giri: 1 (completi: 1); righe complete 18, mancanti 0
- Esiti dei recall in tutti i tentativi (righe rifatte o da rifare): non valide 0, timeout 0, rifiutate 0, errori tecnici 0, chiave rifiutata 0
- Esiti del rerank di Voyage in tutti i tentativi: non valide 0, timeout 0, rifiutate 0, errori tecnici 0, chiave rifiutata 0
- Token: Voyage —
- Riferimento: nessuno (per recall non c'è un riferimento di default)

## Recall (mediana dei giri completi)

| Metrica | Corsa |
|---|---|
| domande | 18 |
| mrr | 0,639 |
| r1 | 0,556 |
| r3 | 0,722 |
| trovate_in_k | 13 |
| trovate_nel_server | 15 |
| risultati_medi | 3,000 |

## Latenze del recall (righe complete, dalla prima richiesta al taglio finale)

| Metrica | Corsa |
|---|---|
| p50 | 965 ms |
| p95 | 1881 ms |
| n | 18 |
