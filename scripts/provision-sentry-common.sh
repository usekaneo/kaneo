#!/usr/bin/env bash
# Shared by the alert and dashboard scripts. Both run with set -euo pipefail.

if [ -t 1 ]; then
  C_RESET=$'\033[0m'
  C_INFO=$'\033[1;34m'
  C_OK=$'\033[1;32m'
  C_ERR=$'\033[1;31m'
else
  C_RESET=""; C_INFO=""; C_OK=""; C_ERR=""
fi
info() { printf '%s[info]%s %s\n' "$C_INFO" "$C_RESET" "$*"; }
ok()   { printf '%s[ok]%s   %s\n' "$C_OK"   "$C_RESET" "$*"; }
err()  { printf '%s[err]%s  %s\n' "$C_ERR"  "$C_RESET" "$*" >&2; }

configure_sentry() {
  local file="$1" api_base
  if [ ! -f "$file" ]; then
    err "Config not found at $file"
    return 1
  fi
  command -v jq >/dev/null || { err "jq is required"; return 1; }
  command -v curl >/dev/null || { err "curl is required"; return 1; }

  ORG=$(jq -er '.organization | strings | select(length > 0)' "$file") || {
    err "missing or invalid \`organization\` in $file"
    return 1
  }
  REGION=$(jq -er '.region | strings | select(length > 0)' "$file") || {
    err "missing or invalid \`region\` in $file"
    return 1
  }
  api_base="${SENTRY_API_BASE:-$(jq -er '.api_base | strings | select(length > 0)' "$file")}" || {
    err "missing or invalid \`api_base\` in $file (or unset SENTRY_API_BASE)"
    return 1
  }
  ORG_URL="${api_base%/}/organizations/$ORG"

  if [ -z "${SENTRY_API_TOKEN:-}" ]; then
    err "SENTRY_API_TOKEN is not set. Generate at https://sentry.io/settings/account/api/auth-tokens/ (scope: org:write)."
    return 1
  fi
  DRY_RUN=0
  if [ "${2:-}" = "--dry-run" ] || [ "${SENTRY_DRY_RUN:-0}" = "1" ]; then
    DRY_RUN=1
  fi
}

api_call() {
  local method="$1" url="$2" body="${3:-}" tmp status
  local args=(-sS --fail-with-body -w "%{http_code}" -X "$method"
    -H "Authorization: Bearer ${SENTRY_API_TOKEN}"
    -H "Content-Type: application/json")
  if [ -n "$body" ]; then
    args+=(-d "$body")
  fi

  # Keep the HTTP response separate from curl's transport diagnostics on stderr.
  tmp=$(mktemp) || return 1
  status=$(curl "${args[@]}" -o "$tmp" "$url") || {
    err "HTTP ${status:-?} from $method $url"
    err "Request body: $body"
    err "Response body:"
    [ -s "$tmp" ] && sed 's/^/  /' "$tmp" >&2 || echo "  (empty)" >&2
    rm -f "$tmp"
    return 1
  }
  cat "$tmp"
  rm -f "$tmp"
}

# Sentry tokenizes search queries. Match names and titles literally instead.
# Only a successful list with no match may trigger a subsequent POST.
find_existing() {
  local collection="$1" field="$2" value="$3" response
  response=$(api_call GET "$ORG_URL/$collection/") || return 1
  jq -cer --arg field "$field" --arg value "$value" '
    arrays | (first(.[] | select(.[$field] == $value)) // "")
    | select(. == "" or (.id // "") != "")
  ' <<< "$response"
}

create_or_update() {
  local collection="$1" body="$2" id="${3:-}" response
  local method=POST url="$ORG_URL/$collection/"
  if [ -n "$id" ]; then
    method=PUT
    url="${url}${id}/"
  fi
  if [ "$DRY_RUN" = "1" ]; then
    echo "[dry-run] would $method $url" >&2
    jq . <<< "$body" >&2 || return 1
    if [ "$collection" = detectors ]; then
      echo "stub-detector-id"
    else
      echo "stub-id"
    fi
    return 0
  fi
  response=$(api_call "$method" "$url" "$body") || return 1
  jq -er '.id // empty | select(. != "")' <<< "$response"
}

report_results() {
  echo
  echo "-----------------------------------------------------------"
  info "Done: $APPLIED applied (created or updated), $ERRORS failed"
  [ "$DRY_RUN" = "1" ] && info "Re-run without --dry-run to apply"
  [ "$ERRORS" -eq 0 ]
}
