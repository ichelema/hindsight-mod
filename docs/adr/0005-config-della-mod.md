---
status: accepted
date: 2026-10-23
---

# Config della mod: `/config` più un file alla radice git del progetto

La mod ha una config globale in `/config` (`userConfig`, con le chiavi segrete come `sensitive`) e
un file di override per progetto. La mod non legge il `hindsight.config.json` di Trinity e non
accetta override dall'ambiente (`HS_CFG_*` e nomi legacy). I default sono i valori effettivi di
oggi: i `DEFAULTS` del legacy più le 20 chiavi che il file di Trinity cambia (decisioni del
2026-10-21, ICH-190).

**Precedenza:** come oggi, il file del progetto vince su `/config`, tranne le chiavi che decidono
dove finiscono i dati. Oggi sono le `PROJECT_BLOCKED_KEYS`: `api_url`, `bank`,
`recall_pending_dir`, `debug_log_file`, `mental_model_inject_banks`. La mod toglie `api_url` e
`recall_pending_dir`; l'elenco esatto delle chiavi bloccate lo fissa la spec.

**Dove sta il file (2026-10-23):** alla radice git del progetto, cioè il campo `root` di
`$.session.repo()`. In un worktree quel campo vale la radice del working tree principale, quindi
la mod legge il file del repo principale. Fuori da un repo git, il file sta nella radice del
progetto della sessione (`$.session.root()`). All'avvio
`$.session.root()` è la cartella di avvio di Claude Code (spike ICH-191, `doc/spike-ich191.md`
§7), ma i tipi di Claude Code 2.1.309 dicono che segue anche `/cd` e i cambi di worktree. La mod
segue questi valori: dopo `/cd` config e bank seguono la cartella dove la sessione lavora. Il nome
del file e il momento in cui la mod lo rilegge li fissa la spec.

**Perché la radice git:** il bank di Hindsight dipende già dal repo (lo slug viene dal remote git),
quindi config e bank seguono la stessa regola. Da una sottocartella del repo vale lo stesso file.

**Rispetto al legacy:** oggi il file è `hindsight.config.json` in `CLAUDE_PROJECT_DIR`, cioè nella
cartella di avvio. Sulla VPS nessun progetto ha questo file (controllato il 2026-10-23), quindi il
cambio non tocca configurazioni esistenti. La lettura della config è un meccanismo (REPLACE nella
matrice di `doc/inventario-legacy.md`).

**Opzioni scartate:** la cartella di avvio, come oggi e come `.claude/settings.json` di Claude
Code; prima la cartella di avvio e poi la radice git.
