#!/usr/bin/env bash
# Provisions Sentry dashboards from sentry/dashboards.json via the Sentry REST API.
# Idempotent: existing dashboards with the same title are updated in place.
# Preserves any filter settings (projects, environment, period, etc.) the
# maintainer has set in the Sentry UI by reading the current dashboard first
# and only swapping the widgets array.
#
# Usage:
#   SENTRY_API_TOKEN=sntrys_... ./scripts/provision-sentry-dashboards.sh
#   SENTRY_API_TOKEN=... ./scripts/provision-sentry-dashboards.sh --dry-run
#
# The token needs scope: org:write.
# Generate at: https://sentry.io/settings/account/api/auth-tokens/
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/provision-sentry-common.sh"
DASHBOARDS_FILE="${SENTRY_DASHBOARDS_FILE:-$(dirname "$SCRIPT_DIR")/sentry/dashboards.json}"
configure_sentry "$DASHBOARDS_FILE" "${1:-}"

# ---- input validation ----
COUNT=$(jq '.dashboards | length' "$DASHBOARDS_FILE")
info "Reading $COUNT dashboard(s) from $DASHBOARDS_FILE"
[ "$DRY_RUN" = "1" ] && info "DRY RUN: no changes will be made"
info "Organization: $ORG, Region: $REGION"

if ! jq -e 'all(.dashboards[]; .title | type == "string" and length > 0)' "$DASHBOARDS_FILE" >/dev/null; then
  err "One or more dashboards in $DASHBOARDS_FILE have a missing title. Fix and retry."
  exit 1
fi

# ---- main loop ----
APPLIED=0
ERRORS=0

for ((i = 0; i < COUNT; i++)); do
  DASHBOARD=$(jq -c ".dashboards[$i]" "$DASHBOARDS_FILE")
  TITLE=$(jq -r '.title' <<< "$DASHBOARD")

  echo
  info "==== $TITLE ===="

  if ! EXISTING=$(find_existing dashboards title "$TITLE"); then
    err "  failed to look up existing dashboard — skipping"
    ERRORS=$((ERRORS + 1))
    continue
  fi
  EXISTING_ID=""
  if [ -n "$EXISTING" ]; then
    EXISTING_ID=$(jq -r '.id' <<< "$EXISTING")
    info "  existing dashboard id $EXISTING_ID — will update widgets"
  fi

  # Preserve user filters on updates and apply the same widget defaults on create.
  BODY=$(jq --argjson existing "${EXISTING:-null}" '
    {
      title: .title,
      description: ($existing.description // .description),
      widgets: (.widgets | map(
        .datasetSource = "user"
        | if .displayType == "table" then . else .limit = 10 end
        | .queries[].conditions = ""
      )),
      projects: ($existing.projects // []),
      environment: ($existing.environment // []),
      period: ($existing.period // "24h"),
      filters: ($existing.filters // {}),
      utc: ($existing.utc // false)
    } + (if $existing then {
      start: $existing.start,
      end: $existing.end,
      permissions: $existing.permissions,
      is_favorited: ($existing.is_favorited // false)
    } else {} end)
  ' <<< "$DASHBOARD")

  if NEW_ID=$(create_or_update dashboards "$BODY" "$EXISTING_ID"); then
    if [ -n "$EXISTING_ID" ]; then
      ok "Updated dashboard $NEW_ID"
    else
      ok "Created dashboard $NEW_ID"
    fi
    APPLIED=$((APPLIED + 1))
  else
    ERRORS=$((ERRORS + 1))
  fi
done

report_results
