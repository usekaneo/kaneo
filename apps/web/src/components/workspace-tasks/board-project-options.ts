type BoardProject = { id: string; name: string; workspaceId?: string | null };
type BoardWorkspace = { id: string; name: string };

/**
 * Project filter options. A board spanning several workspaces names each
 * project with its workspace and orders them by workspace.
 */
export function boardProjectOptions(
  projects: readonly BoardProject[],
  workspaces: readonly BoardWorkspace[] = [],
) {
  if (workspaces.length < 2) {
    return projects.map(({ id, name }) => ({ id, name }));
  }
  const order = new Map(
    workspaces.map((workspace, index) => [workspace.id, index]),
  );
  const names = new Map(
    workspaces.map((workspace) => [workspace.id, workspace.name]),
  );
  const rank = (project: BoardProject) =>
    order.get(project.workspaceId ?? "") ?? workspaces.length;
  return [...projects]
    .sort((left, right) => rank(left) - rank(right))
    .map((project) => {
      const workspaceName = names.get(project.workspaceId ?? "");
      return {
        id: project.id,
        name: workspaceName
          ? `${workspaceName} / ${project.name}`
          : project.name,
      };
    });
}
