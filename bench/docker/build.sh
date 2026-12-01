#!/usr/bin/env bash
# Builds the bench sandbox image (bench/PROPOSAL.md): VibeGraph packed at this
# checkout's commit, Claude Code at arms.yaml's pinned version.
#   bench/docker/build.sh [tag]            default vgbench:latest
#   bench/docker/build.sh --context-only   pack and assemble the build folder, print it, build nothing
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
context_only=0
if [ "${1:-}" = "--context-only" ]; then context_only=1; shift; fi
tag="${1:-vgbench:latest}"
cc="$(python3 -c 'import sys; sys.path.insert(0, sys.argv[1]); from vgbench.config import load_arms; print(load_arms()["claude_code"])' "$repo/bench")"
commit="$(git -C "$repo" rev-parse --short=12 HEAD)"
if ! git -C "$repo" diff --quiet HEAD -- src scripts packages schemas; then commit="$commit-dirty"; fi
ctx="$(mktemp -d)"
if [ "$context_only" = 0 ]; then trap 'rm -rf "$ctx"' EXIT; fi
(cd "$repo" && npm run -s build:cli >/dev/null)
(cd "$repo/packages/knowledge" && npm pack --pack-destination "$ctx" >/dev/null)
mv "$ctx"/*.tgz "$ctx/vibegraph.tgz"
# Claude Code's platform binary, fetched here and not in the build: a 157 MB
# download resets inside Docker's network on this machine, and npm skips an
# optional dependency that fails without saying so (2026-11-05). npm pack checks
# the package's integrity.
(cd "$ctx" && npm pack "@anthropic-ai/claude-code-linux-x64@$cc" --silent >/dev/null && mv anthropic-ai-claude-code-linux-x64-*.tgz claude-native.tgz)
cp "$here/Dockerfile" "$here/entry.sh" "$here/vgb_hook.py" "$here/vgb_tool.py" "$here/requirements.txt" "$ctx/"
if [ "$context_only" = 1 ]; then echo "$ctx (Claude Code $cc, VibeGraph $commit)"; exit 0; fi
docker build --build-arg CLAUDE_CODE_VERSION="$cc" --build-arg VIBEGRAPH_COMMIT="$commit" -t "$tag" "$ctx"
echo "built $tag: Claude Code $cc, VibeGraph $commit"
