#!/usr/bin/env bash
# vgb-entry agent|warm|score|oracle: the image's roles (see the Dockerfile).
set -u
case "${1:-}" in
  agent)
    cd /work || exit 90
    args=(-p "$(cat /out/prompt.txt)" --model "$MODEL" --output-format stream-json --verbose
          --max-turns "$MAX_TURNS" --dangerously-skip-permissions --strict-mcp-config)
    if [ "${HOOKS:-0}" = 1 ]; then args+=(--settings /out/settings.json); fi
    # h014: a run that must not reach the network for the repository's own files
    if [ -n "${DISALLOWED:-}" ]; then args+=(--disallowedTools "$DISALLOWED"); fi
    claude "${args[@]}" > /out/stream.jsonl 2> /out/claude.stderr
    echo $? > /out/claude.exit
    ;;
  warm)
    # Fill /cache through the real session-start hook, so what a session's first
    # hook reads (the envelope and everything beside it) is there. What the warm
    # session itself left, its state and its log lines, is not any run's.
    cd /work || exit 90
    printf '{"session_id":"warm","source":"startup","cwd":"/work"}' \
      | vibegraph hook session-start --root /work --vg-hook > /dev/null || exit $?
    find /cache \( -name sessions -type d -o -name hook-log.jsonl -o -name hooks-fired.json \) -prune -exec rm -rf {} +
    ;;
  score)
    python3 /task/oracle.py --tree /work > /out/oracle.json 2> /out/oracle.stderr
    for side in parent final; do
      src=/parent
      if [ "$side" = final ]; then src=/work; fi
      rm -rf "/tmp/$side"
      cp -a "$src" "/tmp/$side"
      mkdir -p "/tmp/$side/.vibegraph"
      cp /task/constraints.json "/tmp/$side/.vibegraph/constraints.json"
      if [ -f /task/vibegraphignore ]; then cp /task/vibegraphignore "/tmp/$side/.vibegraphignore"; fi
      vibegraph check "/tmp/$side" --json > "/out/vg_$side.json" 2> "/out/vg_$side.stderr"
      echo $? > "/out/vg_$side.exit"
    done
    ;;
  oracle)
    exec python3 /task/oracle.py --tree /work
    ;;
  *)
    echo "usage: vgb-entry agent|warm|score|oracle" >&2
    exit 2
    ;;
esac
