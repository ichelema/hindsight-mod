#!/usr/bin/env bash
# Avvia Claude Code con la mod caricata da <mod-dir>, senza Trinity e senza effetti su Hindsight.
# Uso: avvia.sh <mod-dir> <cartella-temporanea> [argomenti di claude...]
# Opzioni della mod in più: HSV_OPZIONI='"recall_mode":"shadow"' (coppie JSON separate da virgola).
# Server della mod: HSV_API_BASE (default http://127.0.0.1:18896/v1/default, il server muto).
# Altre mod: HSV_PLUGIN_DIRS=<cartella di link alle mod> (default nessuna).
set -euo pipefail

mod=$(cd "$1" && pwd)
tmp=$(cd "$2" && pwd)
shift 2

case "$tmp" in
  "$HOME"/.claude/tmp/*) ;;
  *) echo "avvia.sh: la cartella temporanea deve stare sotto ~/.claude/tmp/" >&2; exit 2 ;;
esac
api=${HSV_API_BASE:-http://127.0.0.1:18896/v1/default}
case "$api" in
  *:8888*) echo "avvia.sh: 8888 è il server Hindsight vero" >&2; exit 2 ;;
esac

mkdir -p "$tmp/logs"
opz="\"debug_log_dir\":\"$tmp/logs\",\"api_base\":\"$api\"${HSV_OPZIONI:+,$HSV_OPZIONI}"

# Seconda protezione: se il legacy partisse lo stesso, resterebbe spento e senza server.
export HS_CFG_RECALL_ENABLED=false HS_CFG_RETAIN_ENABLED=false HS_CFG_FAILCHECK_ENABLED=false
export HS_CFG_MENTAL_MODELS_INJECT_ON_START=false HINDSIGHT_API_URL=http://127.0.0.1:9
# ~/.claude/mods contiene la mod installata (ICH-505): con --plugin-dir se ne caricherebbero due copie.
export CLAUDE_CODE_PLUGIN_DIRS=${HSV_PLUGIN_DIRS:-}

cd "$tmp"
# --setting-sources project,local: niente impostazioni utente, quindi niente Trinity (~/.claude/skills/trinity).
# --strict-mcp-config senza --mcp-config: nessun server MCP, quindi niente tool mcp__hindsight__*.
exec claude --setting-sources project,local --strict-mcp-config \
  --settings "{\"pluginConfigs\":{\"hindsight-mod@inline\":{\"options\":{$opz}}}}" \
  --plugin-dir "$mod" --model haiku "$@"
