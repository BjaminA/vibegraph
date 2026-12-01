#!/usr/bin/env bash
# Tag a release and tell the status page.
set -eu
tag="$1"
git tag "$tag"
git push origin "$tag"
curl -fsS -X POST "https://status.example.test/releases/$tag"
