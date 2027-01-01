# Changelog

Tutti i cambi rilevanti di hindsight-mod. Il formato segue
[Keep a Changelog](https://keepachangelog.com/it/1.1.0/) e le versioni seguono
[Semantic Versioning](https://semver.org/lang/it/).

## [Unreleased]

### Added

- `/hindsight-debug` apre un pannello con gli ultimi 100 eventi della mod nella sessione (recall, retain, domande,
  knowledge page, failcheck), gli stessi del log di debug e già redatti, anche con il log spento. Con la chiave nuova
  `debug_panel` a `auto` il pannello si apre anche da solo al primo di questi eventi. ICH-265
- `/hindsight-impostazioni` apre un pannello in sola lettura con tutte le chiavi della mod, divise in schede. Ogni riga dice anche
  quando il file del progetto cambia il valore, quando il valore di `/config` non è valido e quale usa la mod, e quando
  la chiave è bloccata. Delle chiavi API si vede solo se sono impostate. ICH-266

### Fixed

- Nel log di debug un evento grande non si perde più quando porta il file oltre 4 MiB: va nel file dopo (`-2`, `-3`, …).
  Un evento che da solo supera 4 MiB lascia una riga breve con ora, nome e dimensione (`too_large`). ICH-546
- A inizio sessione ogni progetto riceve le knowledge page del suo bank, non più quelle del core, che descrivono
  Trinity. Quali pagine lo dice `hindsight-mod.json` del progetto: `mental_models_inject_ids`, oppure tutte quelle
  definite in `mental_models`. Il default di `mental_model_inject_banks` è `auto`. ICH-798
- Il filtro del recall non va più in fail-open quando un risultato in bypass sta in mezzo agli altri, cosa frequente
  con due bank: i candidati arrivano a Haiku con le etichette `0..n-1` e l'evento `recall` del log dice quanti erano
  (`classifier_candidates`). ICH-774
