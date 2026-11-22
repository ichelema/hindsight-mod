#!/usr/bin/env bash
# Un'iterazione del loop autonomo di hindsight-mod (LOOP.md §2).
# La avvia hindsight-mod-loop.service; a mano: systemctl --user start hindsight-mod-loop.service
# Solo per le prove: LOOP_CHIUSURA_MIN, LOOP_TIMEOUT_MIN, LOOP_PROMPT_FILE, LOOP_STATO, LOOP_ULTIMA_ORA.
set -euo pipefail
export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:$PATH"
export TZ=Europe/Rome

REPO=/Dati/AI/Claude/hindsight-mod
TRINITY=/Dati/AI/Claude/Trinity
HANDOFF_URL=https://github.com/ichelema/hindsight-mod/blob/master/handoff.md
CHIUSURA_MIN=${LOOP_CHIUSURA_MIN:-40}
TIMEOUT_MIN=${LOOP_TIMEOUT_MIN:-50}
PROMPT_FILE=${LOOP_PROMPT_FILE:-$REPO/loop/prompt.md}
STATO=${LOOP_STATO:-$HOME/.local/state/hindsight-mod-loop}
ESITI="$STATO/esiti.log"
ULTIMA_ORA=${LOOP_ULTIMA_ORA:-14}   # dopo l'iterazione che parte a quest'ora arriva il riepilogo del giorno

ora_inizio=$(date +%H)
nome="loop-$(date +%Y%m%d-%H%M)"
mkdir -p "$STATO"

log() { echo "[$nome] $*"; }
# riga di esiti.log: data ora esito … | passo | pr
registra() { printf '%s %s | %s | %s\n' "$(date '+%F %H:%M')" "$1" "${2:-}" "${3:-}" >> "$ESITI"; }
errore() {
  log "ERRORE: $1"
  registra errore "$1"
  avviso loop errore "$1" "$HANDOFF_URL"
  exit 1
}
PAUSA_GIORNI=3   # da quanti giorni di pausa parte il promemoria
pausa() {
  local giorni
  giorni=$(( ($(date +%s) - $(stat -c %Y loop/STOP)) / 86400 ))
  log "pausa: c'è loop/STOP da $giorni giorni"
  # un promemoria al giorno, con l'iterazione delle 14
  if [ "$giorni" -ge "$PAUSA_GIORNI" ] && [ "$ora_inizio" = "$ULTIMA_ORA" ]; then
    avviso loop pausa "in pausa da $giorni giorni: loop-start per riattivarlo" "$HANDOFF_URL"
  fi
  exit 0
}
trap 'errore "iterazione.sh fallito alla riga $LINENO"' ERR

# --- controlli prima di avviare Claude ---
cd "$REPO"
if [ -e loop/STOP ]; then pausa; fi
[ "$(git branch --show-current)" = master ] || errore "repo non su master"
[ -z "$(git status --porcelain)" ] || errore "repo con modifiche non committate"
timeout 2m git pull --ff-only -q || errore "git pull di hindsight-mod fallito"
timeout 2m git -C "$TRINITY" pull --ff-only -q || errore "git pull di Trinity fallito"
if [ -e loop/STOP ]; then pausa; fi   # STOP può arrivare con il pull

# clean room da M2 (LOOP.md §5): niente lettura del codice Python di Trinity
impostazioni="$STATO/settings.json"
# senza il file la milestone varrebbe 0 e la clean room salterebbe in silenzio
[ -f handoff.md ] || errore "handoff.md mancante: milestone ignota"
milestone=$(grep -oP 'Milestone corrente: \*\*M\K[0-9]+' handoff.md | head -n 1 || echo 0)
if [ "${milestone:-0}" -ge 2 ]; then
  jq '.permissions.deny += ["Read(//Dati/AI/Claude/Trinity/hooks/hindsight/**)", "Read(//mnt/data/AI/Claude/Trinity/hooks/hindsight/**)"]' \
    loop/settings.json > "$impostazioni"
else
  cp loop/settings.json "$impostazioni"
fi

# --- sessione di Claude ---
inizio=$(date +%s)
chiusura=$(date -d "@$((inizio + CHIUSURA_MIN * 60))" +%H:%M)
scadenza=$(date -d "@$((inizio + TIMEOUT_MIN * 60))" +%H:%M)
precedenti=$(tail -n 3 "$ESITI" 2>/dev/null || true)
regole=$(cat "$PROMPT_FILE")   # su una riga a sé: un cat fallito deve fermare lo script
prompt="$regole

## This iteration

- Name: $nome
- Started: $(date +%H:%M) Europe/Rome (\`date\` uses the same time zone)
- Wrap-up time: $chiusura
- Hard timeout: $scadenza
- Last outcomes recorded by the script (oldest first):

\`\`\`text
${precedenti:-none}
\`\`\`"

log "avvio di claude: chiusura alle $chiusura, timeout alle $scadenza"
rc=0
timeout --kill-after=2m "${TIMEOUT_MIN}m" claude -p "$prompt" \
  --model opus --effort xhigh --permission-mode auto \
  --settings "$impostazioni" \
  --system-prompt-file "$HOME/.claude/system-prompt.md" \
  --disallowedTools "AskUserQuestion,DesignSync,NotebookEdit,PowerShell,Artifact,ArtifactComments,ArtifactData,ArtifactCheck,SendFeedback" \
  --name "$nome" --output-format json \
  < /dev/null > "$STATO/$nome.json" 2> "$STATO/$nome.err" || rc=$?
durata=$(( ($(date +%s) - inizio) / 60 ))

# --- esito: il messaggio finale ha le righe ESITO, PASSO, PR, MOTIVO (loop/prompt.md §8) ---
risultato=$(jq -r '.result // ""' "$STATO/$nome.json" 2>/dev/null || true)
is_error=$(jq -r '.is_error // false' "$STATO/$nome.json" 2>/dev/null || echo true)
turni=$(jq -r '.num_turns // "?"' "$STATO/$nome.json" 2>/dev/null || echo "?")
campo() { sed -n "s/^$1: *//p" <<< "$risultato" | head -n 1; }
esito=$(campo ESITO | awk '{print $1}')
passo=$(campo PASSO)
pr=$(campo PR | grep -oE 'https://github\.com/[^ ]+/pull/[0-9]+' | head -n 1 || true)
motivo=$(campo MOTIVO)

if [ "$rc" -eq 124 ] || [ "$rc" -eq 137 ]; then
  esito=timeout
  avviso loop errore "iterazione chiusa dal timeout dopo $durata minuti" "$HANDOFF_URL"
elif [ "$rc" -ne 0 ] || [ "${is_error:-true}" != false ]; then
  esito=errore
  dettaglio=$(tr '\n' ' ' <<< "${risultato:-$(tail -c 300 "$STATO/$nome.err")}" | cut -c1-120)
  avviso loop errore "claude uscito con codice $rc: $dettaglio" "$HANDOFF_URL"
fi
case "$esito" in
  fermo) avviso loop fermo "${passo:+$passo: }${motivo:-motivo in handoff.md}" "$HANDOFF_URL" ;;
  fatto | in-corso | niente | timeout | errore) ;;
  *) esito=sconosciuto; avviso loop errore "messaggio finale senza la riga ESITO" "$HANDOFF_URL" ;;
esac
if [ -n "$pr" ]; then avviso loop pr "${passo:-PR aperta}" "$pr"; fi

# --- stato del repo lasciato dalla sessione ---
ramo=$(git branch --show-current)
sporco=$(git status --porcelain | wc -l)
non_inviati=$(git rev-list --count '@{u}..HEAD' 2>/dev/null || echo "?")
log "esito=$esito rc=$rc durata=${durata}min turni=$turni ramo=$ramo sporco=$sporco non_inviati=$non_inviati"
registra "$esito ${durata}min ${turni}turni" "$passo" "$pr"
# stesso testo dei controlli iniziali: l'iterazione dopo non manda un doppione
if [ "$ramo" != master ]; then
  avviso loop errore "repo non su master" "$HANDOFF_URL"
elif [ "$sporco" -gt 0 ]; then
  avviso loop errore "repo con modifiche non committate" "$HANDOFF_URL"
fi

# --- riepilogo del giorno ---
if [ "$ora_inizio" = "$ULTIMA_ORA" ]; then
  oggi=$(grep "^$(date +%F) " "$ESITI" || true)
  conta() { grep -c "^[^ ]* [^ ]* $1 " <<< "$oggi" || true; }
  n=$(grep -c . <<< "$oggi" || true)
  prs=$(grep -oE '/pull/[0-9]+' <<< "$oggi" | sed 's#/pull/#\##' | sort -u | paste -sd' ' || true)
  avviso loop riepilogo "$n iterazioni: $(conta fatto) fatte, $(conta in-corso) in corso, $(conta fermo) ferme, $(( $(conta errore) + $(conta timeout) + $(conta sconosciuto) )) errori${prs:+; PR $prs}" "$HANDOFF_URL"
fi

case "$esito" in errore | timeout | sconosciuto) exit 1 ;; esac
exit 0
