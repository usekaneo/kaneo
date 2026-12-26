#!/usr/bin/env bash
# Provisions Sentry alert rules from sentry/alerts.json via the Sentry REST API.
# Idempotent: existing alerts with the same name are updated in place. Detectors
# are matched by the workflow's detectorIds[0]. Cron monitor detectors are
# re-resolved by slug on every run.
#
# Usage:
#   SENTRY_API_TOKEN=sntrys_... ./scripts/provision-sentry-alerts.sh
#   SENTRY_API_TOKEN=... ./scripts/provision-sentry-alerts.sh --dry-run
#
# The token needs scope: org:write (or alerts:write).
# Generate at: https://sentry.io/settings/account/api/auth-tokens/
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/provision-sentry-common.sh"
ALERTS_FILE="${SENTRY_ALERTS_FILE:-$(dirname "$SCRIPT_DIR")/sentry/alerts.json}"
configure_sentry "$ALERTS_FILE" "${1:-}"
DEFAULT_FREQUENCY_MIN=30

# ---- input validation ----
COUNT=$(jq '.alerts | length' "$ALERTS_FILE")
info "Reading $COUNT alert(s) from $ALERTS_FILE"
[ "$DRY_RUN" = "1" ] && info "DRY RUN: no changes will be made"
info "Organization: $ORG, Region: $REGION"

if ! jq -e 'all(.alerts[]; .name | type == "string" and length > 0)' "$ALERTS_FILE" >/dev/null; then
  err "One or more alerts in $ALERTS_FILE have a missing name. Fix and retry."
  exit 1
fi

# ---- main loop ----
APPLIED=0
ERRORS=0

for ((i = 0; i < COUNT; i++)); do
  ALERT=$(jq -c ".alerts[$i]" "$ALERTS_FILE")
  NAME=$(jq -r '.name' <<< "$ALERT")
  KIND=$(jq -r '.kind' <<< "$ALERT")

  echo
  info "==== $NAME ($KIND) ===="

  if ! EXISTING=$(find_existing workflows name "$NAME"); then
    err "  failed to look up existing workflow — skipping"
    ERRORS=$((ERRORS + 1))
    continue
  fi
  EXISTING_ID=""
  if [ -n "$EXISTING" ]; then
    EXISTING_ID=$(jq -r '.id' <<< "$EXISTING")
    info "  existing workflow id $EXISTING_ID — will update"
  fi

  # Keep issue alerts scoped to their configured projects. jq's // operator
  # treats false as absent, so default enabled only when the field is null.
  WORKFLOW=$(jq --arg org "$ORG" --argjson freq "$DEFAULT_FREQUENCY_MIN" '
    {
      name: .workflow.name,
      enabled: (if .workflow.enabled == null then true else .workflow.enabled end),
      organizationId: $org,
      projects: (.projects // []),
      config: ((.workflow.config // {}) | .frequency //= $freq)
    }
  ' <<< "$ALERT")

  case "$KIND" in
    issue)
      WORKFLOW=$(jq --argjson base "$WORKFLOW" '
        $base + {triggers: .workflow.triggers, actionFilters: .workflow.actionFilters}
        | if .triggers.actions == [] then del(.triggers.actions) else . end
        | if .triggers.conditions | not then del(.triggers) else . end
        | if (.actionFilters // []) == [] then del(.actionFilters) else . end
      ' <<< "$ALERT")
      ;;

    metric)
      DETECTOR_IDS='[]'
      SLUG_COUNT=$(jq '.detector_slugs | length' <<< "$ALERT")
      if [ "$SLUG_COUNT" -gt 0 ]; then
        RESP=$(api_call GET "$ORG_URL/monitors/") || {
          err "Monitor lookup failed for '$NAME'"
          ERRORS=$((ERRORS + 1))
          continue
        }
        RESOLVED=()
        MISSING=()
        while IFS= read -r slug; do
          id=$(jq -r --arg slug "$slug" 'first(.[] | select(.slug == $slug) | .id) // empty' <<< "$RESP")
          if [ -z "$id" ]; then
            MISSING+=("$slug")
          else
            info "  resolved '$slug' -> id $id"
            RESOLVED+=("$id")
          fi
        done < <(jq -r '.detector_slugs[]' <<< "$ALERT")
        # A partial lookup would silently drop monitors from an existing rule.
        if [ "${#MISSING[@]}" -gt 0 ]; then
          err "Cron monitors not found for '$NAME' (${#MISSING[@]} of $SLUG_COUNT missing): ${MISSING[*]}. Has each cron run at least once? Skipping."
          ERRORS=$((ERRORS + 1))
          continue
        fi
        DETECTOR_IDS=$(jq -cn --args '$ARGS.positional' "${RESOLVED[@]}")
      fi

      if jq -e '.detector | type == "object"' <<< "$ALERT" >/dev/null; then
        DETECTOR=$(jq --arg org "$ORG" '
          .detector + {organizationId: $org, projectId: (.project | tostring)}
        ' <<< "$ALERT")
        DETECTOR_NAME=$(jq -r '.name' <<< "$DETECTOR")

        # A failed workflow creation can leave a detector behind. Reuse it by name.
        EXISTING_DET_ID=$(jq -r '.detectorIds[0] // empty' <<< "$EXISTING")
        if [ -z "$EXISTING_DET_ID" ]; then
          if ! EXISTING_DET_ID=$(find_existing detectors name "$DETECTOR_NAME" | jq -r '.id'); then
            err "  failed to look up existing detector '$DETECTOR_NAME' — skipping"
            ERRORS=$((ERRORS + 1))
            continue
          fi
        fi

        if NEW_DET_ID=$(create_or_update detectors "$DETECTOR" "$EXISTING_DET_ID"); then
          if [ -n "$EXISTING_DET_ID" ]; then
            ok "Updated detector $NEW_DET_ID"
          else
            ok "Created detector $NEW_DET_ID"
          fi
          DETECTOR_IDS=$(jq --arg id "$NEW_DET_ID" '. + [$id]' <<< "$DETECTOR_IDS")
        else
          ERRORS=$((ERRORS + 1))
          continue
        fi
      fi

      # The detector drives notifications, but Sentry still requires triggers.
      WORKFLOW=$(jq --argjson detectors "$DETECTOR_IDS" '
        . + {detectorIds: $detectors, triggers: {logicType: "any-short", conditions: []}}
      ' <<< "$WORKFLOW")
      ;;

    *)
      err "Unknown kind '$KIND' for '$NAME'"
      ERRORS=$((ERRORS + 1))
      continue
      ;;
  esac

  if NEW_ID=$(create_or_update workflows "$WORKFLOW" "$EXISTING_ID"); then
    if [ -n "$EXISTING_ID" ]; then
      ok "Updated workflow $NEW_ID"
    else
      ok "Created workflow $NEW_ID"
    fi
    APPLIED=$((APPLIED + 1))
  else
    ERRORS=$((ERRORS + 1))
  fi
done

report_results
