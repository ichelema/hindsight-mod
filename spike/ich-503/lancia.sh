#!/usr/bin/env bash
# Spike ICH-503, riusato da ICH-507: avvia Claude Code con hindsight-mod di questo repo e il cronometro, senza Trinity,
# come .claude/skills/verify/avvia.sh, ma con le chiavi in un file di settings 0600 (mai nella riga di comando).
# Uso: bash spike/ich-503/lancia.sh <cartella sotto ~/.claude/tmp/ich503/> [argomenti di claude...]
# Ambiente:
#   ICH503_OPZIONI   coppie JSON in più per hindsight-mod, es. '"recall_mode":"live","recall_banks":"trinity-project"'
#   ICH503_CHIAVI    elenco tra anthropic, voyage, voyage-finta (chiavi lette da HINDSIGHT_ANTHROPIC_API_KEY e
#                    VOYAGE_API_KEY dell'ambiente)
#   ICH503_API_BASE  server della mod; default il proxy in sola lettura http://127.0.0.1:18897/v1/default.
#                    Il server vero (:8888) solo con ICH503_SERVER_VERO=1 (prova con il servizio fermato).
#   ICH503_MOD       `installata`: usa la mod di ~/.claude/mods (caricata da CLAUDE_CODE_PLUGIN_DIRS) invece di
#                    quella di questo repo con --plugin-dir
#   ICH503_CWD       cartella in cui gira Claude Code (es. un progetto vero); default la cartella della prova
# Nella cartella: logs/ (log della mod), crono/ (misure del cronometro), settings.json (cancellato all'uscita).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
mod=$(cd "$here/../../hindsight-mod" && pwd)
crono="$here/cronometro"
tmp=$(mkdir -p "$1" && cd "$1" && pwd)
shift

case "$tmp" in
  "$HOME"/.claude/tmp/ich503/*) ;;
  *) echo "lancia.sh: la cartella deve stare sotto ~/.claude/tmp/ich503/" >&2; exit 2 ;;
esac
api=${ICH503_API_BASE:-http://127.0.0.1:18897/v1/default}
case "$api" in
  *:8888*) [ "${ICH503_SERVER_VERO:-}" = 1 ] || { echo "lancia.sh: 8888 è il server vero (serve ICH503_SERVER_VERO=1)" >&2; exit 2; } ;;
esac

chmod 700 "$tmp"
mkdir -p -m 700 "$tmp/logs" "$tmp/crono"
settings="$tmp/settings.json"
trap 'rm -f "$settings"' EXIT
(umask 077 && ICH503_DIR="$tmp" ICH503_API="$api" bun -e '
  const env = process.env
  const extra = JSON.parse(`{${env.ICH503_OPZIONI ?? ""}}`)
  const chiavi = (env.ICH503_CHIAVI ?? "").split(",").filter(Boolean)
  const keys = {}
  for (const c of chiavi) {
    if (c === "anthropic") keys.anthropic_api_key = env.HINDSIGHT_ANTHROPIC_API_KEY
    else if (c === "voyage") keys.voyage_api_key = env.VOYAGE_API_KEY
    else if (c === "voyage-finta") keys.voyage_api_key = "pa-ich503-chiave-finta"
    else { console.error(`lancia.sh: chiave sconosciuta ${c}`); process.exit(2) }
  }
  for (const [k, v] of Object.entries(keys)) if (!v) { console.error(`lancia.sh: manca la chiave per ${k}`); process.exit(2) }
  const options = {
    retain_mode: "off", failcheck_mode: "off", knowledge_page_mode: "off",
    ...extra, ...keys,
    debug_log_dir: `${env.ICH503_DIR}/logs`, api_base: env.ICH503_API,
  }
  const s = { pluginConfigs: {
    "hindsight-mod@inline": { options },
    "ich503-cronometro@inline": { options: { out_dir: `${env.ICH503_DIR}/crono` } },
  } }
  await Bun.write(`${env.ICH503_DIR}/settings.json`, JSON.stringify(s))
')

# Seconda protezione: se il legacy partisse lo stesso, resterebbe spento e senza server.
export HS_CFG_RECALL_ENABLED=false HS_CFG_RETAIN_ENABLED=false HS_CFG_FAILCHECK_ENABLED=false
export HS_CFG_MENTAL_MODELS_INJECT_ON_START=false HINDSIGHT_API_URL=http://127.0.0.1:9

plugins=(--plugin-dir "$crono" --plugin-dir "$mod")
if [ "${ICH503_MOD:-}" = installata ]; then
  [ -e "$HOME/.claude/mods/hindsight-mod" ] || { echo "lancia.sh: la mod non è installata in ~/.claude/mods" >&2; exit 2; }
  plugins=(--plugin-dir "$crono")
fi
cd "${ICH503_CWD:-$tmp}"
# Il cronometro va caricato prima della mod: l'ordine non è garantito, lo prova `valid` in ogni misura.
claude --setting-sources project,local --strict-mcp-config --settings "$settings" \
  "${plugins[@]}" --model haiku "$@"
