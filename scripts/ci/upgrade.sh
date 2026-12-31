#!/usr/bin/env bash
set -euo pipefail

ref=${GITHUB_REF:-}
branch=${GITHUB_BASE_REF:-${ref#refs/heads/}}
if [[ "$branch" =~ ^maintenance/([0-9]+\.[0-9]+)$ ]]; then
  line=${BASH_REMATCH[1]}
  tag=$(gh api --paginate "repos/$GITHUB_REPOSITORY/releases?per_page=100" \
    --jq '.[] | select(.draft == false and .prerelease == false) | .tag_name' |
    awk -F. -v line="v$line" '$1 "." $2 == line && NF == 3 && $3 ~ /^(0|[1-9][0-9]*)$/' |
    sort -V | tail -n 1)
  if [[ -z "$tag" ]]; then
    echo "Expected a published stable release in the $line release line" >&2
    exit 1
  fi
else
  # The latest GitHub release excludes prereleases and package-only releases.
  tag=$(gh api "repos/$GITHUB_REPOSITORY/releases/latest" --jq .tag_name)
fi
unset GH_TOKEN
version=${tag#v}
node scripts/security/validate-release-version.mjs "$version" --new-version
if [[ "$tag" != "v$version" ]]; then
  echo "Expected a stable Kaneo vX.Y.Z release, got $tag" >&2
  exit 1
fi
owner=$(printf '%s' "$GITHUB_REPOSITORY_OWNER" | tr '[:upper:]' '[:lower:]')
image="ghcr.io/$owner/kaneo:$version"
# GHCR can time out before returning headers even when the image is available.
# Retry only acquisition; the upgrade and its assertions still run once.
for attempt in 1 2 3; do
  if docker pull "$image"; then
    break
  fi
  if [[ "$attempt" == 3 ]]; then
    echo "Unable to pull the stable upgrade image after $attempt attempts" >&2
    exit 1
  fi
  echo "Retrying stable image pull (attempt $((attempt + 1))/3)" >&2
  sleep "$((attempt * 5))"
done
# Record and use the pulled digest so a mutable tag cannot change the baseline mid-test.
export KANEO_UPGRADE_IMAGE
authoritative_ref=$(docker image inspect "$image" --format '{{index .RepoDigests 0}}')
KANEO_UPGRADE_IMAGE=$authoritative_ref
mkdir -p .cache/ci-results
printf 'Upgrade baseline: %s\n' "$KANEO_UPGRADE_IMAGE" | tee .cache/ci-results/upgrade-baseline.txt
compose=(docker compose --env-file /dev/null -p "${KANEO_CI_PROJECT:-kaneo-ci}" -f scripts/ci/compose.yml --profile upgrade)
"${compose[@]}" up -d --wait --wait-timeout 120 upgrade
curl --fail --silent --show-error --max-time 15 --request PUT --data-binary '' \
  --aws-sigv4 aws:amz:us-east-1:s3 --user local-test-access:local-test-secret-only \
  "$KANEO_CI_MINIO_ORIGIN/kaneo-ci-test"
node scripts/ci/upgrade.mjs seed "$KANEO_CI_UPGRADE_ORIGIN" .cache/ci-results/upgrade-state.json
"${compose[@]}" stop upgrade
export KANEO_UPGRADE_IMAGE="${KANEO_CI_IMAGE:-kaneo:ci}"
"${compose[@]}" up -d --no-deps --wait --wait-timeout 120 --force-recreate upgrade
node scripts/ci/upgrade.mjs verify "$KANEO_CI_UPGRADE_ORIGIN" .cache/ci-results/upgrade-state.json
