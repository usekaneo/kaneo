#!/usr/bin/env bash
set -euo pipefail

# Let findings through for severity filtering, but fail on scanner errors.
report="$RUNNER_TEMP/zizmor-blocking.json"
"$RUNNER_TEMP/zizmor" --no-online-audits --no-exit-codes --format json .github/workflows/ |
  jq -se '
    if length != 1 or (.[0] | type) != "array" then error("Expected one zizmor findings array")
    else .[0] | map(select(.determinations.severity == "High" and .determinations.confidence == "High"))
    end
  ' > "$report"

count="$(jq 'length' "$report")"
echo "High-severity, high-confidence zizmor findings: $count"
if [ "$count" -ne 0 ]; then
  jq -r '.[] | "\(.locations[0].symbolic.key.Local.verbatim_path): \(.ident)"' "$report"
  exit 1
fi
