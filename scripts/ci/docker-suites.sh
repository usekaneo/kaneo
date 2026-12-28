#!/usr/bin/env bash
set -euo pipefail

action=${1:?Expected start, test, logs or down}
case "${SUITE:?}" in
  runtime) suites=(runtime redis) ;;
  upgrade) suites=(upgrade) ;;
  *) echo "Unknown suite: $SUITE" >&2; exit 1 ;;
esac

run_suite() {
  local suite=$1
  if [[ "$suite" == redis ]]; then
    export KANEO_CI_PROJECT="${KANEO_CI_PROJECT:?}-redis"
  fi
  local compose=(docker compose --env-file /dev/null -p "${KANEO_CI_PROJECT:?}" -f scripts/ci/compose.yml)
  case "$action" in
    start)
      local services=(postgres minio)
      if [[ "$suite" == redis ]]; then services+=(redis); fi
      "${compose[@]}" up -d "${services[@]}"
      ;;
    test)
      # Each project's loopback ports belong only to this subprocess.
      local ports="$RUNNER_TEMP/$suite.env"
      bash scripts/ci/gateway-env.sh > "$ports"
      while IFS='=' read -r name origin; do export "$name=$origin"; done < "$ports"
      unset KANEO_CI_REDIS_URL
      case "$suite" in
        runtime)
          npm ci --ignore-scripts --prefix scripts/ui-review-bot
          scripts/ui-review-bot/node_modules/.bin/playwright install --only-shell chromium
          "${compose[@]}" up -d --wait --wait-timeout 120 postgres minio app
          node scripts/ci/browser.mjs "$KANEO_CI_APP_ORIGIN"
          node scripts/ci/realtime.mjs "$KANEO_CI_APP_ORIGIN"
          ;;
        redis)
          KANEO_CI_REDIS_URL=redis://redis:6379 "${compose[@]}" --profile realtime up -d --wait --wait-timeout 120 app second redis
          node scripts/ci/realtime.mjs "$KANEO_CI_APP_ORIGIN" "$KANEO_CI_SECOND_ORIGIN"
          ;;
        *) echo "Unknown suite: $suite" >&2; return 1 ;;
      esac
      ;;
    logs)
      mkdir -p .cache/ci-results
      "${compose[@]}" --profile realtime --profile upgrade logs --no-color > ".cache/ci-results/$suite-containers.log"
      ;;
    down)
      "${compose[@]}" --profile realtime --profile upgrade down -v --timeout 1
      ;;
    *) echo "Unknown suite action: $action" >&2; exit 1 ;;
  esac
}

# Wait for every suite, even after a failure. Keep the output readable on CI.
pids=()
for suite in "${suites[@]}"; do
  run_suite "$suite" > "$RUNNER_TEMP/$suite-$action.log" 2>&1 &
  pids+=("$!")
done

failed=0
for i in "${!suites[@]}"; do
  suite=${suites[$i]}
  if ! wait "${pids[$i]}"; then
    echo "::error::$suite $action failed"
    failed=1
  fi
  echo "::group::$suite $action"
  cat "$RUNNER_TEMP/$suite-$action.log" || failed=1
  echo "::endgroup::"
done
exit "$failed"
