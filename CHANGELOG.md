# Changelog

Tutti i cambi rilevanti di hindsight-mod. Il formato segue
[Keep a Changelog](https://keepachangelog.com/it/1.1.0/) e le versioni seguono
[Semantic Versioning](https://semver.org/lang/it/).

## [Unreleased]

### Fixed

- Il filtro del recall non va più in fail-open quando un risultato in bypass sta in mezzo agli altri, cosa frequente
  con due bank: i candidati arrivano a Haiku con le etichette `0..n-1` e l'evento `recall` del log dice quanti erano
  (`classifier_candidates`). ICH-774
