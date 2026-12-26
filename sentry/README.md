# Sentry

This directory holds Sentry configuration as code, so the alert rules and dashboards that Kaneo depends on are version-controlled and reproducible.

## Contents

- `alerts.json` — alert rules. Six rules cover first-seen issues, error spikes, missed cron check-ins, slow p95 latency, and MCP error rate. Both `kaneo-api` and `kaneo-web` are covered.
- `dashboards.json` — four Kaneo-specific dashboards (Backend, Frontend, MCP, Cron Monitors) with widgets for the metrics above. The prebuilt Sentry templates are left untouched.

## Running the scripts

Run the scripts from a checkout with Bash, curl and jq installed. Both scripts load `scripts/provision-sentry-common.sh`. A dry run still reads Sentry to identify existing resources. It skips all writes.

Both specs target the EU region. To change regions, update `api_base` and `region` in both JSON files. The scripts use `api_base` for requests and display `region` in the log. Set `SENTRY_API_BASE` to override the endpoint for a single run.

## Applying the alerts

### Option A: provisioning script (recommended)

The script reads `sentry/alerts.json` and updates matching workflows by name. It creates a workflow if no match exists. Set `workflow.enabled` to `false` to keep a rule disabled. The default `workflow.config.frequency` is 30 minutes.

```bash
# 1. Generate a Sentry auth token (admin scope)
#    https://sentry.io/settings/account/api/auth-tokens/
#    Scope: org:write (or alerts:write)

# 2. Apply
SENTRY_API_TOKEN=sntrys_... ./scripts/provision-sentry-alerts.sh

# Dry-run first to see what would be created or updated
SENTRY_API_TOKEN=sntrys_... ./scripts/provision-sentry-alerts.sh --dry-run
```

If you rename an alert in `alerts.json`, the old name stays in Sentry alongside the new one. Rename alerts only when you intend to delete the old one manually.

### Option B: manual setup via the Sentry UI

For each rule in `alerts.json`, walk through Settings > Alerts > Create Alert. The JSON is human-readable enough to drop in to the Sentry UI form fields. Tables of the conditions are at the top of `alerts.json`; the `_comment_*` keys are stripped before applying.

## After applying

The script creates the rules but does NOT wire up notifications. Each rule lands in Sentry with an empty `actions` array so you can choose the right channel per rule. To finish setup:

1. Settings > Alerts > [rule name] > Actions
2. Pick a notification target. Recommended:
   - Slack `#engineering` for spike/latency/cron-missed
   - Email to on-call for new issues and MCP errors
3. Save.

The issue rules use events from `Sentry.captureException`. The missed check-in rule uses `Sentry.captureCheckIn` events from the four jobs listed in `detector_slugs`.

## Applying the dashboards

`scripts/provision-sentry-dashboards.sh` reads `sentry/dashboards.json` and creates-or-updates each dashboard by title. The script preserves any filter settings (projects, environment, period) the maintainer has set in the Sentry UI by reading the current dashboard first and only swapping the widgets array.

```bash
SENTRY_API_TOKEN=sntrys_... ./scripts/provision-sentry-dashboards.sh
SENTRY_API_TOKEN=sntrys_... ./scripts/provision-sentry-dashboards.sh --dry-run
```

The prebuilt Sentry dashboards (Backend Overview, Frontend Overview, etc.) are **not** touched. Kaneo-specific dashboards are created with the `Kaneo:` prefix.

## Schema notes

### Alerts

Two rule families:

- **Issue rules** (`kind: "issue"`) — trigger on event condition types (first_seen_event, regression_event, etc.). One JSON entry per rule.
- **Metric rules** (`kind: "metric"`) — trigger on aggregate conditions (count, p95, failure_rate). Each entry creates a Detector (the metric source) and a Workflow (the alert) and links them via `detectorIds`.

The missed check-in rule uses the monitors created when the four scheduled jobs first run. The script resolves each entry in `detector_slugs` through `GET /api/0/organizations/{org}/monitors/`. If any monitor is missing, the script skips that rule, reports the missing slugs and exits with an error after processing the other rules. Run it again once all four jobs have checked in.

### Dashboards

Each dashboard entry has:
- `title` — dashboard name
- `widgets` — array of `{ title, displayType, interval, queries }` objects
- `queries` — array of `{ fields, aggregates, columns, query, orderby, limit }`
  - `fields` — columns to display
  - `aggregates` — aggregate functions to compute (e.g., `count()`, `p95(transaction.duration)`)
  - `columns` — group-by fields
  - `query` — Sentry search filter (e.g., `event.type:error project:kaneo-api`)
  - `orderby` — sort field (e.g., `-count()`)
  - `limit` — required on every query; max is 10. The script uses 10 for all queries.

Performance metrics use `event.type:transaction is_transaction:true` (the dataset migration removed `dataset: transactions`). Error metrics use `event.type:error`. Cron check-in events use `event.type:transaction monitor.check_in_id:*`.

The Sentry API surface used is documented at:
- <https://docs.sentry.io/api/monitors/create-an-alert-for-an-organization/>
- <https://docs.sentry.io/api/monitors/create-a-monitor-for-a-project/>
- <https://docs.sentry.io/api/dashboards/create-a-new-dashboard-for-an-organization/>
