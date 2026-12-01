#!/usr/bin/env bash
# Clean room (PLAYBOOK.md §5): ferma ogni chiamata di Read, Grep, Glob, LSP o Bash che nomina la cartella
# hooks/hindsight di Trinity, anche dai subagenti. Guarda il testo della chiamata: è un paletto, non una sandbox.
# Il confronto è sul JSON grezzo dell'hook, senza jq, perché lo script gira su ogni macchina del progetto.
input=$(cat)
if printf '%s' "$input" | grep -qiE '(trinity|TRINITY_PLUGIN_DIR[^[:space:]]{0,3})[/\\]+hooks[/\\]+hindsight([^[:alnum:]_-]|$)'; then
  {
    echo "Clean room di hindsight-mod: la cartella hooks/hindsight di Trinity (legacy Python) non si legge e non si nomina nei comandi."
    echo "Confronta il comportamento con le spec e con i test golden, non con il Python."
    echo "Per cercare il testo del percorso nei file di questo repo, cerca hooks/hindsight senza il nome Trinity davanti."
    echo "Uno script del legacy (test, benchmark, check) lo esegue l'utente."
  } >&2
  exit 2
fi
exit 0
