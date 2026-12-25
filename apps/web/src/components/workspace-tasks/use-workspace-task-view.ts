import { useMemo, useState } from "react";
import { useFilterSubjects } from "@/components/project/task-filters/use-filter-subjects";
import { useTaskFilterOptions } from "@/components/project/task-filters/use-task-filter-options";
import { useGetWorkspaceBoard } from "@/hooks/queries/task/use-get-workspace-board";
import useGetWorkspaces from "@/hooks/queries/workspace/use-get-workspaces";
import { useStoredState } from "@/hooks/use-stored-state";
import { useTaskFiltersWithLabelsSupport } from "@/hooks/use-task-filters-with-labels-support";
import { toWorkspaceBoardQuery } from "@/lib/workspace-board-query";
import { useUserPreferencesStore } from "@/store/user-preferences";
import { boardProjectOptions } from "./board-project-options";
import { useWorkspacesFilterOptions } from "./use-workspaces-filter-options";
import {
  filterOptionWorkspaceIds,
  parseWorkspaceBoardScope,
} from "./workspace-board-scope";

export type WorkspaceTaskView = ReturnType<typeof useWorkspaceTaskView>;

/**
 * Filters, the server query they translate to, the merged board and the
 * filter subjects for one workspace, or every workspace of the user. The
 * client-side filter pass runs over the server result as well, so text search
 * and "no due date" work the same way they do on a project board.
 */
export function useWorkspaceTaskView(workspaceId: string) {
  const [search, setSearch] = useState("");
  const [includeCompleted, setIncludeCompleted] = useState(false);
  const [scope, setScope] = useStoredState(
    "kaneo:workspace-tasks-scope",
    parseWorkspaceBoardScope,
    "workspace",
  );
  const weekStartsOn = useUserPreferencesStore((state) => state.weekStartsOn);
  const { data: memberships } = useGetWorkspaces();
  const optionWorkspaceIds = useMemo(
    () => filterOptionWorkspaceIds(workspaceId, scope, memberships),
    [workspaceId, scope, memberships],
  );
  const workspaceOptions = useWorkspacesFilterOptions(optionWorkspaceIds);
  const options = {
    ...useTaskFilterOptions(undefined, workspaceId),
    members: workspaceOptions.members,
    labels: workspaceOptions.labels,
  };
  const filters = useTaskFiltersWithLabelsSupport(
    undefined,
    `workspace:${workspaceId}`,
    search,
    undefined,
    undefined,
    workspaceOptions.labels,
  );
  // A saved label filter needs the labels to build its query; loading without
  // them would fetch the whole board twice.
  const waitForLabels =
    Boolean(filters.filters.labels?.length) && workspaceOptions.labelsPending;
  const serverQuery = useMemo(
    () => ({
      ...toWorkspaceBoardQuery(filters.filters, includeCompleted, {
        weekStartsOn,
        labels: options.labels,
      }),
      scope: scope === "all" ? ("all" as const) : undefined,
    }),
    [filters.filters, includeCompleted, weekStartsOn, options.labels, scope],
  );
  const {
    data: board,
    isError,
    refetch,
  } = useGetWorkspaceBoard(workspaceId, serverQuery, {
    enabled: !waitForLabels,
  });
  const { filterTasks } = filters;
  const filteredBoard = useMemo(
    () =>
      board
        ? {
            ...board,
            columns: board.columns.map((column) => ({
              ...column,
              tasks: filterTasks(column.tasks),
            })),
          }
        : undefined,
    [board, filterTasks],
  );
  const tasks = useMemo(
    () => board?.columns.flatMap((column) => column.tasks) ?? [],
    [board],
  );
  const subjects = useFilterSubjects({
    controls: filters,
    options,
    columns: board?.columns,
    tasks,
    showStatus: true,
    projects: boardProjectOptions(board?.projects ?? [], board?.workspaces),
  });

  return {
    search,
    setSearch,
    includeCompleted,
    setIncludeCompleted,
    scope,
    setScope,
    /** Whether the user belongs to more than one workspace. */
    hasOtherWorkspaces: (memberships?.length ?? 0) > 1,
    filters,
    subjects,
    members: options.members,
    serverQuery,
    board,
    filteredBoard,
    isError,
    refetch,
  };
}
