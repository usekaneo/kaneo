import type { QueryClient } from "@tanstack/react-query";

type BoardVersions = { board: number; tasks: Map<string, number> };
const versions = new WeakMap<QueryClient, Map<string, BoardVersions>>();
let nextVersion = 0;

export function markBoardCacheChanged(
  client: QueryClient,
  projectId: string,
  taskId?: string,
) {
  const projects = versions.get(client) ?? new Map<string, BoardVersions>();
  versions.set(client, projects);
  const version = ++nextVersion;
  const current = projects.get(projectId);
  // A board refresh supersedes every task edit, so release its old task IDs.
  if (taskId === undefined) {
    projects.set(projectId, { board: version, tasks: new Map() });
  } else if (current) {
    current.tasks.set(taskId, version);
  } else {
    projects.set(projectId, { board: 0, tasks: new Map([[taskId, version]]) });
  }
  return version;
}

export function getBoardCacheVersion(
  client: QueryClient,
  projectId: string,
  taskId: string,
) {
  const current = versions.get(client)?.get(projectId);
  return current?.tasks.get(taskId) ?? current?.board ?? 0;
}
