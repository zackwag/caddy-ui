#!/usr/bin/env bash
# Records image versions in versions.json on the `versions` branch, which feeds
# the backend's update check (src/backend/src/updateCheck.js).
# Usage: publish-versions.sh <channel> <component>=<version>...
# A component with an empty version didn't push an image, so it's left out.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CHANNEL=$1
shift
PUSHED=()
for component in "$@"; do
    if [[ "$component" == *=?* ]]; then PUSHED+=("$component"); fi
done
if [[ ${#PUSHED[@]} -eq 0 ]]; then
    echo "No images pushed; nothing to record."
    exit 0
fi

exec "$SCRIPT_DIR/publish-data-branch.sh" versions versions.json "Record $CHANNEL ${PUSHED[*]} versions" \
    node "$SCRIPT_DIR/record-versions.mjs" versions.json "$CHANNEL" "${PUSHED[@]}"
