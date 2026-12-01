#!/usr/bin/env bash
# Prova di clean-room.sh: `bash .claude/hooks/clean-room.test.sh` dalla radice del repo.
# I percorsi sono composti a pezzi, così questo file si può leggere e lanciare con l'hook attivo.
hook="$(dirname "$0")/clean-room.sh"
legacy="hooks/hindsight"
fail=0

# check <exit atteso> <nome> <JSON dell'hook>
check() {
  printf '%s' "$3" | bash "$hook" 2>/dev/null
  local got=$?
  if [ "$got" -eq "$1" ]; then echo "ok   $2"; else echo "FAIL $2: exit $got, atteso $1"; fail=1; fi
}

for root in /mnt/data/AI/Claude/Trinity /Dati/AI/Claude/Trinity D:/AI/Claude/Trinity /d/AI/Claude/Trinity ../Trinity ~/.claude/skills/trinity; do
  check 2 "Read $root" "{\"tool_name\":\"Read\",\"tool_input\":{\"file_path\":\"$root/$legacy/lib/x.py\"}}"
done
check 2 "Read con percorso Windows" '{"tool_name":"Read","tool_input":{"file_path":"D:\\AI\\Claude\\Trinity\\hooks\\hindsight\\x.py"}}'
check 2 "Grep sulla cartella" "{\"tool_name\":\"Grep\",\"tool_input\":{\"pattern\":\"def \",\"path\":\"/Dati/AI/Claude/Trinity/$legacy\"}}"
check 2 "Glob sulla cartella" "{\"tool_name\":\"Glob\",\"tool_input\":{\"pattern\":\"/Dati/AI/Claude/Trinity/$legacy/**/*.py\"}}"
check 2 "Bash cat" "{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"cat /Dati/AI/Claude/Trinity/$legacy/a.sh\"}}"
check 2 "Bash con la variabile" "{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"cat \$TRINITY_PLUGIN_DIR/$legacy/a.sh\"}}"
check 2 "Bash con la variabile tra virgolette" "{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"cd \\\"\${TRINITY_PLUGIN_DIR}\\\"/$legacy && ls\"}}"

check 0 "Read nel repo della mod" '{"tool_name":"Read","tool_input":{"file_path":"/Dati/AI/Claude/hindsight-mod/hindsight-mod/hooks/hooks.json"}}'
check 0 "Read di un altro file di Trinity" '{"tool_name":"Read","tool_input":{"file_path":"/Dati/AI/Claude/Trinity/core-behavior.md"}}'
check 0 "Read di una cartella dal nome simile" "{\"tool_name\":\"Read\",\"tool_input\":{\"file_path\":\"/Dati/AI/Claude/Trinity/$legacy-altro/x\"}}"
check 0 "git log del loop sul legacy" "{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"git -C \\\"\$TRINITY_PLUGIN_DIR\\\" log --oneline legacy-baseline..master -- $legacy/\"}}"
check 0 "ricerca del testo senza il nome davanti" "{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"ugrep -rn '$legacy' memory\"}}"

[ "$fail" -eq 0 ] && echo "PASS" || echo "FAIL"
exit "$fail"
