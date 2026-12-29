---
name: verify
description: How to run hindsight-mod live for a verification (headless `claude -p` or the REPL in tmux) without Trinity's legacy Hindsight hooks, without the real Hindsight server and without installing the mod. Read by `2_work-verify` of Trinity.
---

# Running hindsight-mod live, safely

Verified on 2026-11-19 with Claude Code 2.1.328 on the VPS. Live runs happen only on the VPS or on
the local Linux machine, never on the Windows PC.

## Hard rules

- Start Claude Code only through `.claude/skills/verify/avvia.sh` (below). Never run
  `claude --plugin-dir` by hand: a plain session also loads Trinity, whose legacy Hindsight hooks
  retain into the real bank. Only exception, with the user's consent for that run:
  `spike/ich-505/pagine.mjs` (`nuova`, `ripresa`, `repl`), which checks the installed mod with the real
  configuration.
- Never write under `~/.claude/mods/`. Since ICH-505 the mod is installed there, as a link to the main
  checkout: it runs in the user's real sessions, so never remove the link or touch the user's options.
- Never point the mod at `127.0.0.1:8888` (the real server). `avvia.sh` refuses it.
- Never use `--safe-mode`: it removes Trinity but also turns off the mod's hooks.
- Every file you create goes in one temporary folder under `~/.claude/tmp/`. Nothing goes in the
  worktree: `git -C <wt-path> status --short` must stay empty.

## What `avvia.sh` does

`avvia.sh <mod-dir> <tmp-dir> [claude args...]` runs `claude` from `<tmp-dir>` with:

| Protection | How |
|---|---|
| No Trinity, so no legacy hooks | `--setting-sources project,local` (Trinity loads from `~/.claude/skills/trinity`, a user source) |
| No `mcp__hindsight__*` tools | `--strict-mcp-config` with no `--mcp-config` |
| Legacy off even if it loaded | `HS_CFG_RECALL_ENABLED`, `HS_CFG_RETAIN_ENABLED`, `HS_CFG_FAILCHECK_ENABLED`, `HS_CFG_MENTAL_MODELS_INJECT_ON_START` = `false`; `HINDSIGHT_API_URL` on closed port 9 |
| Mod options without `/config` | `--settings` with `pluginConfigs["hindsight-mod@inline"].options`: `debug_log_dir` = `<tmp-dir>/logs`, `api_base` = `HSV_API_BASE` (default the mute server on 18896) |
| Only the mod under test | `CLAUDE_CODE_PLUGIN_DIRS` is empty: `~/.claude/mods` holds the installed copy of the mod, and `--plugin-dir` would load a second one. `HSV_PLUGIN_DIRS=<folder>` adds other mods |
| Low cost | `--model haiku` |

More mod options: `HSV_OPZIONI='"recall_mode":"shadow","failcheck_mode":"shadow"'` (JSON pairs,
comma-separated, no braces). Claude Code 2.1.328 does not check these values against the
`options` list of `plugin.json`: `"recall_mode":"sbagliato"` loads the module with no error, and
`register` receives the manifest default instead (`off`). Keys without a manifest field arrive
unchanged. Spell
the values exactly, and check the debug log to see what the mod did with them.

## Setup

```bash
WT=<wt-path>                                   # worktree of the PR
R=$(mktemp -d "$HOME/.claude/tmp/verify.XXXXXX")
```

Fake Hindsight servers, only when the change talks to Hindsight:

- no answer at all (timeouts): `bun "$WT/doc/spike-ich191/server-muto.mjs" 18896` with
  `run_in_background`; it prints `[pronto] server muto su 127.0.0.1:18896`;
- connection refused: `HSV_API_BASE=http://127.0.0.1:9/v1/default`;
- real-looking answers: write a small Bun server in `$R` that serves fixtures shaped like
  `doc/api/` on a free port, and pass it with `HSV_API_BASE`.

## Headless run (`claude -p`)

Covers `session.start`, `prompt.submit`, `turn.complete`, `session.end`, the debug log and HTTP
calls. Use it whenever the change has no UI.

```bash
bash "$WT/.claude/skills/verify/avvia.sh" "$WT/hindsight-mod" "$R" -p \
  --output-format stream-json --verbose --include-hook-events "reply only: ok" \
  < /dev/null > "$R/stream.jsonl" 2> "$R/stderr.txt"
```

Then check, in this order:

1. The `system`/`init` line of `$R/stream.jsonl`: `plugins` contains `hindsight-mod` with path
   `$WT/hindsight-mod` and does **not** contain `trinity`; `mcp_servers` is `[]`. If either fails,
   stop: the verdict is `BLOCKED` (unsafe environment), not a judgment on the change.
2. The debug log `$R/logs/hindsight-mod-<date>-<sid8>.jsonl`: one JSON object per line, with
   `session_start` first and `session_end` last. This log is the main surface of the mod in M2.
3. The `result` line and `$R/stderr.txt` for errors such as `hooks module did not load`.

For a second turn in the same session, add `--resume <session_id>` (the id is in the `init` line).

## REPL run (tmux)

Needed for the band, the panel, keys and `/config`. The project allows only commands that start
with `tmux -L hsverify`: run **one tmux command per Bash call**, with nothing before it (no
variables, no loops, no `&&`). Write paths in full.

```bash
tmux -L hsverify new-session -d -s v -x 200 -y 50 "bash <WT>/.claude/skills/verify/avvia.sh <WT>/hindsight-mod <R>"
tmux -L hsverify capture-pane -p -t v              # first screen: the folder trust dialog
tmux -L hsverify send-keys -t v Down Enter         # "Yes, I trust this folder"
tmux -L hsverify send-keys -t v -l "reply only: ok"
tmux -L hsverify send-keys -t v Enter
tmux -L hsverify capture-pane -p -t v              # repeat until the turn has ended
tmux -L hsverify send-keys -t v -l "/exit"
tmux -L hsverify send-keys -t v Enter
```

- The trust dialog appears in every new `$R`, even after `claude -p` runs in it. Capture before
  you press anything.
- Width matters: the panel opens by itself only from 144 columns (110 after a request). Use
  `-x 200` for the normal case and `-x 120` to test a narrow terminal.
- `capture-pane -p -e` keeps the colors when the band or the panel is what you check.
- Layout (ICH-662): tmux defaults to the main screen and `--setting-sources project,local` drops
  the user's `"tui": "fullscreen"`, so every panel sits above the prompt, at the height Claude Code keeps in `~/.claude.json`
  (`pluginPanes.inlineRows`). For the fullscreen layout, where a panel docks on the right from 110
  columns, write `{"tui":"fullscreen"}` to `$R/.claude/settings.json` before the start.
- Other mods: `avvia.sh` loads none. To test the layout next to other mods, put
  `env HSV_PLUGIN_DIRS=<folder>` before `bash` in the tmux command, with a folder of links to the mods
  you want, without `hindsight-mod`.
- Focus: the bottom line loses `(shift+tab to cycle)` when the band or a panel takes the keys; an
  arrow key that scrolls the panel tells it is the panel. Ctrl+X Tab (`send-keys -t v C-x Tab`)
  visits the band first, if it has rows, then the panel.
- After `/exit` the tmux server ends by itself. If it does not, `tmux -L hsverify kill-server`.

## State shared between runs

- `$.store` of a mod loaded with `--plugin-dir` is
  `~/.claude/plugins/store/hindsight-mod_inline-<hash>.json` (the file appears with the first
  write; on 2026-11-19 the mod did not use `$.store` yet). Every verification shares it. Read it
  before and after the run, and report the keys your run left behind.
- Each run in `$R` is a new project folder for Claude Code: session transcripts go under
  `~/.claude/projects/`, with a name derived from `$R`.
- Saving in `/config` writes the mod's options to the user's `~/.claude/settings.json`
  (`pluginConfigs["hindsight-mod@inline"]`), even with `--setting-sources project,local`. Copy the
  file to `$R` before a `/config` test and put it back after.

## Cleanup

1. `tmux -L hsverify kill-server` if a session is still open.
2. Stop the fake server you started (`TaskStop` or `kill <pid>`).
3. Delete `$R` (deletions under `~/.claude/tmp/` need no confirmation).
4. `git -C "$WT" status --short` must be empty.

## Recording the result

After the cleanup, on the issue branch and in the same PR: write the outcome in the file that
`memory/project_prove-dal-vivo.md` names in its header, and remove the test's row from that file.
A behaviour seen only in tests becomes a new row there.
