import type { QueryClient } from "@tanstack/react-query";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";

export async function refreshParentIndicators(
  client: QueryClient,
  workspaceId: string,
) {
  const boards = client.getQueryCache().findAll({
    queryKey: ["tasks"],
    predicate: (query) =>
      query.queryKey.length === 2 &&
      (query.state.data as ProjectWithTasks | undefined)?.workspaceId ===
        workspaceId,
  });
  const clear = (task: Task): Task =>
    task.subtaskParents?.length ? { ...task, subtaskParents: [] } : task;
  for (const board of boards) {
    await client.cancelQueries({ queryKey: board.queryKey, exact: true });
    client.setQueryData<ProjectWithTasks>(board.queryKey, (project) =>
      project
        ? {
            ...project,
            columns: project.columns.map((column) => ({
              ...column,
              tasks: column.tasks.map(clear),
            })),
            plannedTasks: project.plannedTasks.map(clear),
            archivedTasks: project.archivedTasks.map(clear),
          }
        : project,
    );
    void client.invalidateQueries({ queryKey: board.queryKey, exact: true });
  }
}
