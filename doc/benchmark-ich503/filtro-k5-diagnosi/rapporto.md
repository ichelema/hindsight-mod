# Benchmark filtro

- **Avviso:** riferimento senza sha256 del dataset (righe di ICH-194): il confronto vale solo se gli id coincidono
- **Avviso:** recall_max_results del riferimento (3) diverso da quello della corsa (5)

- Sottocomando: `filtro`
- Data del rapporto (UTC): 2026-12-18T14:42:30.958Z
- Corsa: iniziata il 2026-12-18T14:42:21.861Z (UTC), versione della mod 0.1.0
- Config della corsa: `recall_max_prompt_chars` = `1500`, `recall_max_results` = `5`, `recall_result_filter_enabled` = `true`, `recall_result_filter_model` = `"claude-haiku-5-5"`, `recall_result_filter_timeout` = `10`, `recall_result_filter_threshold` = `0.8`, `consent_recall_high` = `"use"`, `consent_recall_medium` = `"ask"`
- Dataset: `esiti.jsonl` sha256 `75ba8c98e6611030b9cc6423508477f6fc1ed86b62c95ceb0be30cd544e9a450`, `gold_questions.json` sha256 `04c77d40a0e5f22b2400599abfe351e20b8938db68fd59d821300c838f7b5e05`, `hindsight-recall/20261021T202415856427Z-11658.json` sha256 `dcdfcd406286e8ae0b3f4bf0a478837eafd6b8f1288e9b42fb97dff7aeb7b2d8`, `hindsight-recall/20261021T202428674353Z-11747.json` sha256 `5e3987d2ac3ee3cb49080c216ed4f30cd1244131d88913dcc67dd451614384fa`, `hindsight-recall/20261021T202434304196Z-11826.json` sha256 `01c58eaba5f9d70e6335ec6da70aa439f1f1b49cb5a76c0f56b8868605c132bc`, `hindsight-recall/20261021T202444311801Z-11911.json` sha256 `bf42b680fe59e2c4a82e5a3c1b9115ca1578f6c87e35ebc0f5cdae519ca11817`, `hindsight-recall/20261021T202448505407Z-11957.json` sha256 `f034b54d02b06fc2bf3f76a9d2f75290479c6ec6f9cbed5a26706767955587a7`, `hindsight-recall/20261021T202459056720Z-12073.json` sha256 `372225b49561093519ee04d3795df7744012f29f3afa0fbc162ab16ba1060b37`, `hindsight-recall/20261021T202501651004Z-12084.json` sha256 `cb0d70010cb0d9defb6268d0602bb0910ada1fa0298db1c87bfe9978869862d1`, `hindsight-recall/20261021T202511077817Z-12152.json` sha256 `ce1b7bc49c16b1388dffe6d04fc61a243b667119460a8900c517e5e6bc5b3dbc`, `hindsight-recall/20261021T202516117877Z-12179.json` sha256 `eb7383d3724cb0c7fe517b09f4ad1dfcde08c827eefa4d95039129868dc8e97b`, `hindsight-recall/20261021T202524281201Z-12258.json` sha256 `11ad55982e1272d1927681a9b7920d2cf3d98fdefc6f7bc329bc7a97157bfe75`, `hindsight-recall/20261021T202526807437Z-12267.json` sha256 `23eb4394a4d2f9e29d0aff07621db070bd11a177ceb4dcd99ad49e52a8551160`, `hindsight-recall/20261021T202538443459Z-12352.json` sha256 `4f90a84b789041ee380a04e29abf3ff4bee45383fe4b0ec19daf6853cf135f35`, `hindsight-recall/20261021T202541822844Z-12377.json` sha256 `d46f8f59cd67e39a86f4db0fa82275026785d64eccd16809a09ec7c5b81b7cd7`, `hindsight-recall/20261021T202550964184Z-12476.json` sha256 `cad4781feee2709e70f9c2e27a67cfe0180bc2c3b201648943569190152c8af6`, `hindsight-recall/20261021T202556093884Z-12493.json` sha256 `c7a689edfd38740d8c5bcd779c8278234bc288fb0cf137adee2403db54ca0b51`, `hindsight-recall/20261021T202607741843Z-12540.json` sha256 `a8e447db840cb3fd52c792154aa13bb7fdc1d16976400a6062000197a7b75eb4`, `hindsight-recall/20261021T202610537680Z-12578.json` sha256 `2ae2e9fea4abb5fca0f2a95337b4b409303f403a79e5d47a6692352c68171814`, `hindsight-recall/20261021T202619775861Z-12633.json` sha256 `9dffcbab8a7874469148582af85fa7907796f208f27c4dcdb80d4cd855d79a3f`
- Giri: 1 (completi: 1); righe complete 18, mancanti 0
- Esiti del filtro in tutti i tentativi (righe rifatte o da rifare): non valide 0, timeout 0, rifiutate 0, errori tecnici 0, chiave rifiutata 0
- Token: Anthropic ingresso 35483, uscita 4347
- Riferimento: ICH-194 (doc/benchmark-modelli/filtro.jsonl, righe di haikuapi) (`recall_max_results` 3; giri completi: 1, 2, 3)

## Filtro (mediana dei giri completi)

| Metrica | Corsa | Riferimento | Differenza |
|---|---|---|---|
| domande | 18 | 18 | 0 |
| iniettate | 49 | 33 | +16 |
| iniettate_pertinenti | 41 | 27 | +14 |
| percentuale_pertinenti | 83,7% | 81,8% | +1,9 punti |
| pertinenti_perse | 9 | 5 | +4 |
| domande_di_consenso | 2 | 1 | +1 |
| proposte | 4 | 2 | +2 |
| proposte_pertinenti | 0 | 0 | 0 |
| domande_senza_pertinenti_iniettate | 4 | 4 | 0 |
| fail_open | 0 | 0 | 0 |

## Senza filtro (tutti i risultati iniettati, giri completi della corsa)

| Metrica | Valore |
|---|---|
| domande | 18 |
| iniettate | 89 |
| iniettate_pertinenti | 50 |
| percentuale_pertinenti | 56,2% |
| pertinenti_perse | 0 |
| domande_di_consenso | 0 |
| proposte | 0 |
| proposte_pertinenti | 0 |
| domande_senza_pertinenti_iniettate | 4 |
| fail_open | 0 |

## Latenze del filtro (tutte le chiamate con un esito di produzione)

| Metrica | Corsa | Riferimento | Differenza |
|---|---|---|---|
| p50 | 1446 ms | 1528 ms | -82 ms |
| p95 | 5154 ms | 3489 ms | +1665 ms |
| n | 18 | 54 | -36 |
