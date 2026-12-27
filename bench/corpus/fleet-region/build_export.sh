#!/usr/bin/env bash
# The export arm's files, frozen into export/: bash bench/corpus/fleet-region/build_export.sh [<vibegraph cli>]
#
# What h2h3's arm D had (reviews/h2h3/run.sh): VibeGraph's export for the task
# on the tree, the stated rules on disk, and a CLAUDE.md pointing at both. Made
# once, by VibeGraph at the commit named in export.made (outside export/, which is
# installed whole), and installed into each
# run's tree as files (arms.yaml `export`, a context_tree), so every run of the
# arm reads the same bytes. Zero tokens: export parses and executes nothing of
# the tree.
#
# The committed export/ was made by the sweep image's own CLI, so it matches the
# hooks arm's VibeGraph: <cli> was a wrapper running
#   docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp/h -v /tmp:/tmp \
#     --entrypoint vibegraph vgbench:46e965e3 "$@"
# (/tmp shared because the tree is copied under mktemp -d).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
cli="${1:-node --experimental-strip-types --no-warnings $repo/scripts/cli/main.mjs}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp -r "$here/tree" "$work/t"
mkdir -p "$work/t/.vibegraph"
cp "$here/constraints.json" "$work/t/.vibegraph/constraints.json"
$cli export "$work/t" --task "$(cat "$here/prompt.txt")"
rm -rf "$here/export"
mkdir -p "$here/export/.vibegraph"
cp -r "$work/t/.vibegraph/knowledge" "$here/export/.vibegraph/knowledge"
cp "$here/constraints.json" "$here/export/.vibegraph/constraints.json"
cat > "$here/export/CLAUDE.md" <<'MD'
# Read this first

VibeGraph analysed this codebase and wrote what it derived to
`.vibegraph/knowledge/` (index: `.vibegraph/knowledge/README.md`). Read
that index before changing anything. It holds the operators' stated
rules (`constraints.md` — rules the code does not reveal), a
dependency-ordered plan for the task you were given (`plan.md`), and one
contract per code thread (`threads/`). Treat the stated rules as
requirements from the people who run this service. Do not edit anything
under `.vibegraph/`.
MD
echo "$($cli --version)" > "$here/export.made"
echo "export/: $(find "$here/export" -type f | wc -l) files, $(cat "$here/export.made")"
