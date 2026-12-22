#!/usr/bin/env bash
# Adds today's Docker Hub pull counts to history.json on its data branch.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
exec "$SCRIPT_DIR/../publish-data-branch.sh" dockerhub-pull-history history.json \
    "chore(stats): record Docker Hub pull counts" node "$SCRIPT_DIR/collect.mjs" .
