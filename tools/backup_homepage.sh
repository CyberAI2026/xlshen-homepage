#!/usr/bin/env bash
set -euo pipefail

sha=$(git rev-parse --verify 'HEAD^{commit}')
created_at=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID" --jq .created_at)
timestamp=$(date -u -d "$created_at" +%Y%m%dT%H%M%SZ)
prefix=refs/heads/homepage-backup
snapshot="$prefix/$timestamp-$GITHUB_RUN_ID-${sha:0:12}"

# An automated publication must make both refs visible together.
refspecs=("$sha:$snapshot")
case "${1:-}" in
  --publish-main) refspecs+=("$sha:refs/heads/main") ;;
  "") ;;
  *) echo "Unknown backup option: $1" >&2; exit 2 ;;
esac
git push --atomic origin "${refspecs[@]}"

# List after creation so overlapping runs also count each other's snapshots.
refs=$(git ls-remote --sort=-version:refname --heads origin "$prefix/*")
pattern="^$prefix/[0-9]{8}T[0-9]{6}Z-[0-9]+-([0-9a-f]{12})$"
count=0
while read -r tip ref; do
  [[ $ref =~ $pattern ]] || continue
  [[ ${tip:0:12} == "${BASH_REMATCH[1]}" ]] || continue
  ((count += 1))
  if (( count > 50 )); then
    if ! git push --force-with-lease="$ref:$tip" origin ":$ref"; then
      # Another run may already have removed this backup.
      remaining=$(git ls-remote --heads origin "$ref")
      [[ -z $remaining ]] || exit 1
    fi
  fi
done <<< "$refs"
