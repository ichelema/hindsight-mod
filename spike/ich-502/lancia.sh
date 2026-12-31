#!/usr/bin/env bash
# Spike ICH-502: avvia Claude Code con la copia di prova della mod (prepara.mjs) sul bank usa-e-getta, senza Trinity,
# come spike/ich-503/lancia.sh: chiavi in un file di settings 0600, mai nella riga di comando.
# Uso: bash spike/ich-502/lancia.sh <nome della prova> [argomenti di claude...]
# Una cartella per sessione aperta, ~/.claude/tmp/ich502/<nome>/: il file di settings si cancella all'uscita, e due
# sessioni nella stessa cartella se lo toglierebbero. Dentro: progetto/ (repo git finto, dove gira Claude Code), logs/.
# Ambiente:
#   ICH502_OPZIONI   coppie JSON in più per la mod, es. '"retain_mode":"live","retain_every_n_turns":1'
#   ICH502_DOPPIO=1  carica anche la mod di prova doppio/, che ripete turn.complete
#   ICH502_ALTRE     cartella di link alle altre mod dell'utente (default nessuna)
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
base="$HOME/.claude/tmp/ich502"
mod="$base/mod"
bank=hsmod-prova-ich502
nome=$1
shift
case "$nome" in
  '' | *[!a-z0-9-]* | mod | proxy) echo "lancia.sh: nome della prova non valido" >&2; exit 2 ;;
esac
[ -f "$mod/.claude-plugin/plugin.json" ] || { echo "lancia.sh: manca $mod (bun spike/ich-502/prepara.mjs)" >&2; exit 2; }
: "${OPENAI_API_KEY:?}" "${TYPESAFE_API_KEY:?}"

tmp="$base/$nome"
settings="$tmp/settings.json"
[ ! -e "$settings" ] || { echo "lancia.sh: $settings esiste: sessione aperta, o uccisa insieme a questo script" >&2; exit 2; }
mkdir -p -m 700 "$tmp" "$tmp/logs" "$tmp/progetto"
if [ ! -d "$tmp/progetto/.git" ]; then
  git init -q "$tmp/progetto"
  git -C "$tmp/progetto" remote add origin "https://github.com/ichelema/$bank.git"
fi
trap 'rm -f "$settings"' EXIT
(umask 077 && DIR="$tmp" BANK="$bank" bun -e '
  const { DIR, BANK, OPENAI_API_KEY, TYPESAFE_API_KEY, ICH502_OPZIONI } = process.env
  const options = {
    recall_mode: "off", failcheck_mode: "off", knowledge_page_mode: "off", retain_mode: "shadow",
    retain_bank: BANK, recall_banks: BANK, mental_model_inject_banks: BANK,
    core_bank: `${BANK}-core`, // mai creato: con un core diverso la POST usa gli scope di un bank di progetto
    ...JSON.parse(`{${ICH502_OPZIONI ?? ""}}`),
    openai_api_key: OPENAI_API_KEY, typesafe_api_key: TYPESAFE_API_KEY,
    debug_log_dir: `${DIR}/logs`, api_base: "http://127.0.0.1:18897/v1/default",
  }
  await Bun.write(`${DIR}/settings.json`, JSON.stringify({ pluginConfigs: { "hindsight-mod-prova@inline": { options } } }))
')

# Seconda protezione: se il legacy partisse lo stesso, resterebbe spento e senza server.
export HS_CFG_RECALL_ENABLED=false HS_CFG_RETAIN_ENABLED=false HS_CFG_FAILCHECK_ENABLED=false
export HS_CFG_MENTAL_MODELS_INJECT_ON_START=false HINDSIGHT_API_URL=http://127.0.0.1:9
export CLAUDE_CODE_PLUGIN_DIRS=${ICH502_ALTRE:-}

plugins=(--plugin-dir "$mod")
[ "${ICH502_DOPPIO:-}" != 1 ] || plugins=(--plugin-dir "$here/doppio" "${plugins[@]}")
cd "$tmp/progetto"
claude --setting-sources project,local --strict-mcp-config --settings "$settings" "${plugins[@]}" --model haiku "$@"
