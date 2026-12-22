# Changelog

Tutti i cambi rilevanti di hindsight-mod. Il formato segue
[Keep a Changelog](https://keepachangelog.com/it/1.1.0/) e le versioni seguono
[Semantic Versioning](https://semver.org/lang/it/).

## [Unreleased]

### Fixed

- A inizio sessione ogni progetto riceve le knowledge page del suo bank, non più quelle del core, che descrivono
  Trinity. Quali pagine lo dice `hindsight-mod.json` del progetto: `mental_models_inject_ids`, oppure tutte quelle
  definite in `mental_models`. Il default di `mental_model_inject_banks` è `auto`. ICH-798
- Il filtro del recall non va più in fail-open quando un risultato in bypass sta in mezzo agli altri, cosa frequente
  con due bank: i candidati arrivano a Haiku con le etichette `0..n-1` e l'evento `recall` del log dice quanti erano
  (`classifier_candidates`). ICH-774
