#!/usr/bin/env bash
# Updates one file on an orphan data branch, creating the branch if it doesn't
# exist yet.
# Usage: publish-data-branch.sh <branch> <file> <commit message> <command>...
# The command runs in a checkout of the branch and updates the file there. It
# runs again on the current contents when another writer pushed first.
set -euo pipefail

BRANCH=$1
FILE=$2
MESSAGE=$3
shift 3
WORKTREE="$(mktemp -d)"
TEMP_BRANCH="tmp/publish-$BRANCH-$$"

cleanup() {
    git worktree remove --force "$WORKTREE" 2>/dev/null || true
    git branch -D "$TEMP_BRANCH" >/dev/null 2>&1 || true
}
trap cleanup EXIT

for attempt in 1 2 3 4 5; do
    cleanup
    # A failed fetch must not be mistaken for a missing branch. ls-remote's
    # exit status 2 specifically means no matching ref; other failures abort.
    if git ls-remote --exit-code --heads origin "refs/heads/$BRANCH" >/dev/null; then
        git fetch --quiet origin "refs/heads/$BRANCH"
        git worktree add --quiet --detach "$WORKTREE" FETCH_HEAD
        if [[ ! -f "$WORKTREE/$FILE" ]]; then
            echo "Existing $BRANCH branch has no $FILE; refusing to reset it" >&2
            exit 1
        fi
    else
        status=$?
        if [[ "$status" -ne 2 ]]; then
            echo "Could not check $BRANCH; refusing to initialize $FILE" >&2
            exit 1
        fi
        git worktree add --quiet --detach "$WORKTREE"
        git -C "$WORKTREE" checkout --quiet --orphan "$TEMP_BRANCH"
        git -C "$WORKTREE" rm -rf --quiet .
    fi

    (cd "$WORKTREE" && "$@")
    git -C "$WORKTREE" add "$FILE"
    if git -C "$WORKTREE" diff --cached --quiet; then
        echo "$FILE is already up to date; no commit created"
        exit 0
    fi
    git -C "$WORKTREE" -c user.name="github-actions[bot]" \
        -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
        commit --quiet -m "$MESSAGE"

    if git -C "$WORKTREE" push --quiet origin "HEAD:refs/heads/$BRANCH"; then
        echo "Updated $FILE on $BRANCH"
        exit 0
    fi
    echo "Push rejected (attempt $attempt); reloading $FILE before retry"
    if [[ "$attempt" -lt 5 ]]; then sleep $((attempt * 2)); fi
done

echo "Could not update $FILE on $BRANCH" >&2
exit 1
