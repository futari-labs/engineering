#!/bin/sh
set -eu

# Claude Code SessionStart hook: inject the poteto-mode routing mandate only when
# the model sheet opts in with `session hook: on`. Futari's two commands invoke
# the skills they need, so routing every session is opt-in.
sheet="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/pstack-models.md"
# A sheet committed with the project replaces the user's in that project.
# Claude Code may start in a subdirectory, so look at the repository root.
if [ -n "${CLAUDE_PROJECT_DIR:-}" ]; then
  root=$(git -C "$CLAUDE_PROJECT_DIR" rev-parse --show-toplevel 2>/dev/null) || root=$CLAUDE_PROJECT_DIR
  [ ! -f "$root/.claude/pstack-models.md" ] || sheet="$root/.claude/pstack-models.md"
fi
reader="${CLAUDE_PLUGIN_ROOT}/skills/setup-pstack/scripts/read-sheet.sh"

# A sheet that cannot be decoded counts as missing, so injection stays off.
if [ -f "$sheet" ] && [ -r "$sheet" ] && normalized=$(sh "$reader" "$sheet"); then
  :
else
  normalized=
fi
if ! printf '%s\n' "$normalized" | grep -qx 'session hook: on'; then
  exit 0
fi

cat "${CLAUDE_PLUGIN_ROOT}/hooks/session-start-context.md"
