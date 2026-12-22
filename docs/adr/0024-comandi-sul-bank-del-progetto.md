---
status: accepted
date: 2026-11-15
---

# Mission e mental model sul bank del progetto corrente

INTENTIONAL CHANGE.

**Oggi:** i due script manuali di Trinity scelgono il bank in due modi diversi.

- `ops/hindsight-set-mission.sh` manda le tre mission (`retain_mission`, `reflect_mission`, `observations_mission`)
  **sempre al core** `trinity-project`, scritto nel codice. Legge i testi solo da `hindsight.config.json` di Trinity e
  ignora la config del progetto.
- `ops/hindsight-mental-models.sh` (`seed`, `seed-kp`, `list`, `show`, `refresh`) lavora sul **bank della cartella**
  in cui parte, con le definizioni della config fusa con quella del progetto. Dream e `hindsight-check.sh` fanno `cd`
  nella radice di Trinity per colpire il core.

Sul server del 2026-11-15 cinque bank di progetto (`hindsight-mod`, `ratacharm`, `Remit_Mappa`, `notcursesruby`,
`zj-radar`) hanno mission proprie e mental model propri, con knowledge page. Nessuno script del tag li ha scritti. Il
commit `edb00a4` di questo repo definisce mission, mental model e knowledge page del bank `hindsight-mod`.

**Con la mod** (`spec/comandi/spec.md`): `/hindsight-mission` e `/hindsight-mental-models` lavorano sul bank di
scrittura della sessione, cioè `retain_bank` risolto dalla fondamenta (§7) con la cartella attuale: il core nel repo di
Trinity e fuori da git, il bank del progetto altrove. I testi vengono dalla config effettiva:

- le mission da `/config` o da `hindsight-mod.json` del repo;
- le definizioni dei mental model e delle knowledge page solo da `hindsight-mod.json`, perché `/config` non accetta
  oggetti. Le definizioni del core stanno in `hindsight-mod.json` di Trinity.

Un file di progetto non sceglie il bank: `retain_bank` resta bloccata (fondamenta §4). Il refresh finale di dream va
sempre al core, come oggi.

**Conseguenze:** in un progetto la mission va al bank del progetto e non più al core. Per cambiare le mission del core
serve una sessione nel repo di Trinity. L'iniezione delle pagine all'avvio non cambia: legge solo dal core
(`spec/knowledge-page-failcheck/spec.md`). **Superato dall'ADR 0040 (2026-12-22):** anche l'iniezione legge dal bank del
progetto.

**Decisione dell'utente del 2026-11-15** (spec dei comandi, ICH-193). Scartati: sempre il core, come la mission di
oggi; il bank del progetto con un argomento `core`.

**Perché:** i due comandi seguono la stessa regola del retain e dei tool MCP, e la config per progetto, già in uso sul
server, diventa ripetibile.
