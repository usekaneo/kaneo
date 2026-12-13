import { useEffect, useMemo, useState } from "react";
import { useFilterSubjects } from "@/components/project/task-filters/use-filter-subjects";
import { useTaskFilterOptions } from "@/components/project/task-filters/use-task-filter-options";
import { useDescriptionMatches } from "@/hooks/queries/task/use-description-matches";
import { useTaskFiltersWithLabelsSupport } from "@/hooks/use-task-filters-with-labels-support";
import type { BoardFilters } from "@/lib/task-filters/board-filters";
import { expandMultiselectFilters } from "@/lib/task-filters/expand-multiselect-filters";
import type { ProjectWithTasks } from "@/types/project";
import { scopeTasks } from "./scope-tasks";

const NO_IGNORED_FILTERS: ReadonlyArray<keyof BoardFilters> = [];
const BACKLOG_IGNORED_FILTERS: ReadonlyArray<keyof BoardFilters> = ["status"];

export type TaskViewScope = "board" | "backlog" | "schedule";

export type ProjectTaskView = ReturnType<typeof useProjectTaskView>;

export function useProjectTaskView({
  project,
  projectId,
  workspaceId,
  scope,
}: {
  project: ProjectWithTasks | null | undefined;
  projectId: string;
  workspaceId: string;
  scope: TaskViewScope;
}) {
  const ignore =
    scope === "backlog" ? BACKLOG_IGNORED_FILTERS : NO_IGNORED_FILTERS;
  const [search, setSearch] = useState("");
  const descriptionSearch = useDescriptionMatches(projectId, project, search);
  const filters = useTaskFiltersWithLabelsSupport(
    project,
    projectId,
    search,
    descriptionSearch.ids,
    ignore,
  );
  const options = useTaskFilterOptions(projectId, workspaceId);
  const { setFilters, filters: saved } = filters;
  useEffect(() => {
    const changes = expandMultiselectFilters(
      saved,
      options.customFields,
      options.filterValuesForMigration,
    );
    if (!changes) return;
    setFilters((current) =>
      current.customFields === saved.customFields &&
      current.negated === saved.negated
        ? { ...current, ...changes }
        : current,
    );
  }, [
    saved,
    options.customFields,
    options.filterValuesForMigration,
    setFilters,
  ]);
  const tasks = useMemo(
    () =>
      scopeTasks(project, scope).filter(
        (task) => filters.includeSubtasks || !task.isSubtask,
      ),
    [project, scope, filters.includeSubtasks],
  );
  const subjects = useFilterSubjects({
    controls: filters,
    options,
    columns: project?.columns,
    tasks,
    showStatus: scope !== "backlog",
  });

  return { search, setSearch, descriptionSearch, filters, subjects };
}
