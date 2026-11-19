---
name: Verifica dal vivo della mod
description: come avviare la mod dal vivo senza il legacy (ricetta in .claude/skills/verify/), cosa spegne Trinity e cosa no, regola tmux per il loop
metadata:
  type: reference
---

Provato il 2026-11-19 con Claude Code 2.1.328 sulla VPS. La ricetta è `.claude/skills/verify/SKILL.md`,
con lo script `avvia.sh`; la legge `2_work-verify` di Trinity e, da quando sta su `master`, il loop
non salta più lo step 2c di `issue-cycle` (`loop/prompt.md` §4).

- **Trinity si carica da `~/.claude/skills/trinity`** (un link verso `/Dati/AI/Claude/Trinity`), non da
  `enabledPlugins`. `--setting-sources project,local` lo esclude: nella riga `init` di
  `stream-json` Trinity non c'è, e gli hook della mod partono.
- **`--safe-mode` non serve:** esclude Trinity, ma spegne anche gli hook della mod (nessun log).
- **`--bare` non serve:** vuole `ANTHROPIC_API_KEY` (niente OAuth).
- **`--strict-mcp-config`** senza `--mcp-config`: `mcp_servers` vuoto, niente tool `mcp__hindsight__*`.
- **Seconda protezione per il legacy:** `HS_CFG_RECALL_ENABLED`, `HS_CFG_RETAIN_ENABLED`,
  `HS_CFG_FAILCHECK_ENABLED`, `HS_CFG_MENTAL_MODELS_INJECT_ON_START` a `false` e `HINDSIGHT_API_URL`
  sulla porta 9 (dall'inventario: l'ambiente vince sui file). Non provata da sola.
- **Opzioni della mod senza `/config`:** `--settings` con
  `{"pluginConfigs":{"hindsight-mod@inline":{"options":{...}}}}`. Un valore fuori dalle `options`
  del manifest carica il modulo senza errori, ma `register` riceve il default del manifest al suo
  posto: `recall_mode: "sbagliato"` arriva come `off` (provato il 2026-11-19 con ICH-237). Le chiavi
  senza campo nel manifest arrivano invariate (`retain_jev_threshold: 7`, `anthropic_api_key`): su
  quelle lavora il controllo della mod.
- **Log di debug:** di default in `hindsight-mod/logs/` (ignorata da git); la ricetta lo porta in
  `~/.claude/tmp/verify.*/logs`.
- **Il server Hindsight non registra le richieste HTTP** nel journal: non prova l'assenza di retain.
- **REPL in tmux:** il classificatore della modalità auto blocca il pilotaggio di Claude Code in
  tmux («Tmux Self Drive»). La regola `Bash(tmux -L hsverify *)` in `.claude/settings.json` lo
  permette, scelta dell'utente del 2026-11-19 (Zellij in background non ha una dimensione fissa e
  il classificatore lo tratterebbe allo stesso modo). Un comando tmux per chiamata, senza niente
  davanti. Il dialogo di fiducia compare in ogni cartella nuova, anche dopo sessioni `-p`.
- **`--resume <sid>` con `-p`** riprende la sessione: il log riceve un altro `session_start`.
