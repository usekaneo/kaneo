import type { QueryClient, QueryFilters } from "@tanstack/react-query";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";

function invalidateChanged(client: QueryClient, filters: QueryFilters) {
  // Invalidation alone reuses a pending first load. Cancel it before
  // refetching so a pre-edit response cannot replace the new values.
  void client.cancelQueries({ ...filters, fetchStatus: "fetching" });
  void client.invalidateQueries(filters);
}

export function invalidateProjectFieldValues(
  client: QueryClient,
  projectId: string,
) {
  for (const prefix of ["custom-field-values", "custom-field-filter-values"])
    invalidateChanged(client, { queryKey: [prefix, projectId] });
}

function invalidateWorkspaceActivity(
  client: QueryClient,
  projectId: string,
  taskId?: string,
) {
  const workspaceId =
    (taskId && client.getQueryData<Task>(["task", taskId])?.workspaceId) ??
    client.getQueryData<ProjectWithTasks>(["tasks", projectId])?.workspaceId ??
    client
      .getQueryCache()
      .findAll({ queryKey: ["projects"] })
      .find((query) => query.queryKey[2] === projectId)?.queryKey[1];
  if (typeof workspaceId === "string")
    invalidateChanged(client, {
      queryKey: ["workspace-activity", workspaceId],
    });
}

export function invalidateTaskFieldChange(
  client: QueryClient,
  projectId: string,
  taskId: string,
) {
  invalidateProjectFieldValues(client, projectId);
  invalidateTaskFieldDetails(client, projectId, taskId);
}

export function invalidateTaskFieldDetails(
  client: QueryClient,
  projectId: string,
  taskId: string,
) {
  invalidateChanged(client, { queryKey: ["custom-field-values", taskId] });
  invalidateChanged(client, { queryKey: ["activities", taskId] });
  invalidateWorkspaceActivity(client, projectId, taskId);
}

// Cards on both boards read project values. A task sheet and its activity
// use task IDs, including when a task has no stored values yet.
function matchesFieldView(
  client: QueryClient,
  projectIds: ReadonlySet<string>,
  [key, id]: readonly unknown[],
) {
  if (typeof id !== "string") return false;
  if (key === "custom-field-values" && projectIds.has(id)) return true;
  if (key !== "custom-field-values" && key !== "activities") return false;
  const task = client.getQueryData<Task>(["task", id]);
  return !!task && projectIds.has(task.projectId);
}

export function reconcileTaskFieldDetails(
  client: QueryClient,
  projectId: string,
) {
  const projects = new Set([projectId]);
  invalidateChanged(client, {
    // The socket refreshes the project-wide lists separately.
    predicate: ({ queryKey }) =>
      queryKey[1] !== projectId && matchesFieldView(client, projects, queryKey),
  });
  invalidateWorkspaceActivity(client, projectId);
}

export function refreshWorkspaceFields(
  client: QueryClient,
  projectIds: ReadonlySet<string>,
  staleTime: number,
) {
  // Reads that predate a poll can still contain the previous values.
  invalidateChanged(client, {
    predicate: (query) =>
      matchesFieldView(client, projectIds, query.queryKey) &&
      query.isStaleByTime(staleTime),
  });
}
