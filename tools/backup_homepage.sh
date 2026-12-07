#!/usr/bin/env bash
set -euo pipefail

# Rewrite once, only for the authorized certificate-maintenance release.
if [[ ${GITHUB_ACTIONS:-} == true && ${EVENT_NAME:-} == push &&
      ${GITHUB_REPOSITORY:-} == CyberAI2026/xlshen-homepage ]]; then
  parent=$(git cat-file -p HEAD | sed -n '2s/^parent //p')
  if [[ $parent == ef1eea39cc5323978498f1baf77e3f125342a57b ]]; then
    test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
    scratch=$(mktemp -d)
    trap 'rm -rf -- "$scratch"' EXIT
    source_url="https://github.com/$GITHUB_REPOSITORY.git"
    git clone --quiet --mirror "$source_url" "$scratch/mirror.git"
    for helper in rewrite_certificate_history.py install_certificate_history.py; do
      git --git-dir="$scratch/mirror.git" show "$GITHUB_SHA:tools/$helper" > "$scratch/$helper"
    done
    (
      cd "$scratch/mirror.git"
      python3 "$scratch/rewrite_certificate_history.py" --expected-main "$GITHUB_SHA" --plan "$scratch/plan.json"
      python3 "$scratch/install_certificate_history.py" --remote "$source_url" --plan "$scratch/plan.json"
    )
    exit 0
  fi
fi

prefix=refs/heads/homepage-backup
first_snapshot=60c81345e1ca52f179a2b01d3c6f8cab4507351c

list_backups() {
  local refs tip ref pattern
  refs=$(git ls-remote --sort=-version:refname --heads origin "$prefix/*") || return 1
  pattern="^$prefix/[0-9]{8}T[0-9]{6}Z-[0-9]+-([0-9a-f]{12})$"
  while read -r tip ref; do
    [[ $ref =~ $pattern ]] || continue
    [[ ${tip:0:12} == "${BASH_REMATCH[1]}" ]] || continue
    printf '%s %s\n' "$tip" "$ref"
  done <<< "$refs"
}

refspecs=()
if [[ ${1:-} == --reconcile ]]; then
  # Recover recent main versions even if a push event did not start a job.
  existing=$(list_backups)
  oldest_kept=$(awk 'NR == 50 {print $2}' <<< "$existing")
  history=$(git log --first-parent -50 --format='%H %ct' HEAD)
  while read -r sha epoch; do
    [[ $sha != "$first_snapshot" ]] || break
    if grep -q "^$sha " <<< "$existing"; then continue; fi
    timestamp=$(date -u -d "@$epoch" +%Y%m%dT%H%M%SZ)
    snapshot="$prefix/$timestamp-0-${sha:0:12}"
    if [[ -n $oldest_kept && $snapshot < $oldest_kept ]]; then continue; fi
    refspecs+=("$sha:$snapshot")
  done <<< "$history"
else
  sha=$(git rev-parse --verify 'HEAD^{commit}')
  created_at=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID" --jq .created_at)
  timestamp=$(date -u -d "$created_at" +%Y%m%dT%H%M%SZ)
  refspecs=("$sha:$prefix/$timestamp-$GITHUB_RUN_ID-${sha:0:12}")
  case "${1:-}" in
    --publish-main) refspecs+=("$sha:refs/heads/main") ;;
    "") ;;
    *) echo "Unknown backup option: $1" >&2; exit 2 ;;
  esac
fi

# Keep publication and its backup together if main has advanced elsewhere.
if (( ${#refspecs[@]} > 0 )); then
  git push --atomic origin "${refspecs[@]}"
fi

# Read again after creation so overlapping runs count each other's snapshots.
refs=$(list_backups)
count=0
while read -r tip ref; do
  [[ -n $ref ]] || continue
  ((count += 1))
  if (( count > 50 )); then
    if ! git push --force-with-lease="$ref:$tip" origin ":$ref"; then
      remaining=$(git ls-remote --heads origin "$ref")
      [[ -z $remaining ]] || exit 1
    fi
  fi
done <<< "$refs"
