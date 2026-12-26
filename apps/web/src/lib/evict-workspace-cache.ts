import { visitRecords } from "./visit-records";
import { evictMatchingQueries } from "./evict-matching-queries";
import type { QueryClient } from "@tanstack/react-query";
import { queryOfWorkspaceBoard } from "./workspace-board/update-active-workspace-boards";

const workspaceQueries = new Set([
  "workspace-board",
  "assigned-tasks",
  "workspace-activity",
  "import-run",
  "import-runs",
  "import-trello-authorize-url",
]);

const privatePrefixes = new Set([
  "github-repositories",
  "gitea-repositories",
  "gitlab-projects",
  "active-organization",
  "tangled-integration",
  "tangled-outcome",
  "integration-sync",
  "integration-sync-preview",
  "integration-sync-review",
  "github-integration",
  "gitlab-integration",
  "gitea-integration",
  "slack-integration",
  "discord-integration",
  "mattermost-integration",
  "telegram-integration",
  "generic-webhook-integration",
  "calendar-feeds",
  "columns",
  "workflow-rules",
  "custom-fields",
  "custom-field-values",
  "custom-field-filter-values",
  "time-entries",
  "billing",
  "workspace-users",
  "workspace-user",
  "active-workspace-users",
  "workspace-roles",
  "workspace-capabilities",
  "task",
  "tasks",
  "task-relations",
  "activities",
  "comments",
  "labels",
  "external-links",
  "projects",
  "project",
  "workspace",
  "workspaces",
  "members",
  "roles",
  "search",
]);

export function evictWorkspaceCache(client: QueryClient, workspaceId: string) {
  evictPrivateQueries(client, workspaceId);
}

export function evictInaccessibleWorkspaceCache(
  client: QueryClient,
  workspaceIds: string[],
) {
  evictPrivateQueries(client, undefined, new Set(workspaceIds));
}

function evictPrivateQueries(
  client: QueryClient,
  workspaceId?: string,
  allowed?: Set<string>,
) {
  const isRevoked = (id: string) =>
    allowed ? !allowed.has(id) : id === workspaceId;
  const queries = client.getQueryCache().getAll();
  const ids = new Set<string>(workspaceId ? [workspaceId] : []);
  const scopes = new Map<string, string>(
    Array.from(allowed ?? [], (id) => [id, id]),
  );
  for (const query of queries)
    visitRecords(query.state.data, (record) => {
      if (typeof record.workspaceId !== "string") return;
      scopes.set(record.workspaceId, record.workspaceId);
      if (typeof record.id !== "string") return;
      scopes.set(record.id, record.workspaceId);
      if (isRevoked(record.workspaceId)) ids.add(record.id);
    });
  for (const query of queries)
    visitRecords(query.state.data, (record) => {
      if (typeof record.projectId !== "string" || typeof record.id !== "string")
        return;
      const owner = scopes.get(record.projectId);
      if (owner !== undefined) scopes.set(record.id, owner);
      if (ids.has(record.projectId)) ids.add(record.id);
    });
  const belongsToOtherWorkspace = (value: unknown) => {
    const id = typeof value === "string" ? scopes.get(value) : undefined;
    return id !== undefined && !isRevoked(id);
  };
  evictMatchingQueries(client, (query) => {
    const [prefix, owner] = query.queryKey;
    if (prefix === "notifications") return true;
    // The URL's workspace cannot identify every workspace in a merged load.
    if (
      prefix === "workspace-board" &&
      queryOfWorkspaceBoard(query.queryKey)?.scope === "all"
    )
      return true;
    if (typeof prefix === "string" && workspaceQueries.has(prefix)) {
      return typeof owner !== "string" || isRevoked(owner);
    }
    let affected = false;
    visitRecords([query.queryKey, query.state.data], (record) => {
      if (
        (allowed &&
          typeof record.workspaceId === "string" &&
          !allowed.has(record.workspaceId)) ||
        Object.values(record).some(
          (value) => typeof value === "string" && ids.has(value),
        )
      )
        affected = true;
    });
    let knownOtherWorkspace = query.queryKey.some(belongsToOtherWorkspace);
    visitRecords(query.queryKey, (record) => {
      if (
        (typeof record.workspaceId === "string" &&
          !isRevoked(record.workspaceId)) ||
        Object.values(record).some(belongsToOtherWorkspace)
      )
        knownOtherWorkspace = true;
    });
    return (
      (privatePrefixes.has(String(prefix)) && !knownOtherWorkspace) ||
      affected ||
      query.queryKey.some(
        (value) => typeof value === "string" && ids.has(value),
      )
    );
  });
}
