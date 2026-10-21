#!/usr/bin/env bash
# ICH-186: benchmark del gate del legacy (copia del tag legacy-baseline) sulle 200 finestre
# etichettate di fixtures/jev2, N giri in serie. Output solo in ~/.claude/tmp/ich186/out-gate.
# Uso: gate-bench.sh [giri]
set -uo pipefail
BASE="$HOME/.claude/tmp/ich186"
BENCH="$BASE/legacy/hooks/hindsight/benchmark"
SRC="/mnt/data/AI/Claude/hindsight-mod/fixtures/jev2"
OUT="$BASE/out-gate"
RUNS="${1:-3}"
PY="$(mise -C "$TRINITY_PLUGIN_DIR" which python)"

echo "[avvio] $(date -u +%FT%TZ) giri=$RUNS python=$("$PY" --version 2>&1) tag=$(git -C "$TRINITY_PLUGIN_DIR" rev-parse --short 'legacy-baseline^{commit}')"
for k in OPENAI_API_KEY TYPESAFE_API_KEY; do
  [ -n "${!k:-}" ] || { echo "[errore] $k assente: FAIL"; exit 1; }
done
mkdir -p "$OUT" "$BENCH/artifacts" "$BASE/cache-gate"
cp "$SRC/windows.jsonl" "$BENCH/artifacts/retain_windows.jsonl"
cp "$SRC/retain_labels.jsonl" "$BENCH/artifacts/retain_labels.jsonl"
echo "[dati] $(wc -l < "$BENCH/artifacts/retain_windows.jsonl") finestre, $(wc -l < "$BENCH/artifacts/retain_labels.jsonl") etichette (copia di $SRC)"

fail=0
for r in $(seq 1 "$RUNS"); do
  echo "[giro $r] avvio $(date -u +%FT%TZ)"
  start=$(date +%s)
  (
    cd "$BENCH" &&
      env -u CLAUDE_PROJECT_DIR \
        XDG_CACHE_HOME="$BASE/cache-gate" \
        HS_CFG_BANK='{"api_base":"http://127.0.0.1:9/v1/default"}' \
        PYTHONUTF8=1 \
        "$PY" hindsight_retain_gate_bench.py --evaluate
  ) > "$OUT/giro-$r.log" 2>&1
  rc=$?
  if [ -f "$BENCH/artifacts/retain_gate_results.jsonl" ]; then
    mv "$BENCH/artifacts/retain_gate_results.jsonl" "$OUT/risultati-$r.jsonl"
  fi
  echo "[giro $r] fine rc=$rc durata=$(( $(date +%s) - start ))s risultati=$(wc -l < "$OUT/risultati-$r.jsonl" 2>/dev/null || echo 0)"
  grep -E '^\s+(precisione|copertura|quota|errori|latenza|riduzione)' "$OUT/giro-$r.log" | sed 's/^/    /'
  [ "$rc" -eq 0 ] || fail=1
done
[ "$fail" -eq 0 ] && echo "[fine] PASS" || echo "[fine] FAIL"
exit "$fail"
