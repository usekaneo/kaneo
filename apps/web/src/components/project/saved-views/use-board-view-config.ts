import { useShallow } from "zustand/react/shallow";
import { useGoToProjectView } from "@/components/project/views/use-go-to-project-view";
import type { SavedViewConfig } from "@/fetchers/saved-view";
import { normalizeSort } from "@/hooks/use-board-sort";
import {
  normalizeFilters,
  type useTaskFiltersWithLabelsSupport,
} from "@/hooks/use-task-filters-with-labels-support";
import { resolveViewConfig } from "@/lib/saved-views/resolve-view-config";
import type { SortConfig } from "@/lib/sort-tasks";
import { useUserPreferencesStore } from "@/store/user-preferences";
import type { ProjectWithTasks } from "@/types/project";
import { useKnownReferences } from "./use-known-references";

export type BoardViewState = {
  projectId: string;
  workspaceId: string;
  project: ProjectWithTasks | undefined;
  filters: Pick<
    ReturnType<typeof useTaskFiltersWithLabelsSupport>,
    | "filters"
    | "setFilters"
    | "includeSubtasks"
    | "hasIncludeSubtasksOverride"
    | "setIncludeSubtasks"
  >;
  sort: SortConfig;
  onSortChange: (sort: SortConfig) => void;
  layout: "board" | "list";
};

/** Reads the board's settings as a saved view config, and applies one. */
export function useBoardViewConfig({
  projectId,
  workspaceId,
  project,
  filters,
  sort,
  onSortChange,
  layout,
}: BoardViewState) {
  const { known, ready } = useKnownReferences(projectId, workspaceId, project);
  const goToView = useGoToProjectView({
    workspaceId,
    projectId,
    currentRoute: "board",
  });
  const display = useUserPreferencesStore(
    useShallow((state) => ({
      showTaskNumbers: state.showTaskNumbers,
      showAssignees: state.showAssignees,
      showDueDates: state.showDueDates,
      showLabels: state.showLabels,
      showPriority: state.showPriority,
      showTaskItemCounts: state.showTaskItemCounts,
      hiddenCardFieldIds: state.hiddenCardFieldIds,
    })),
  );

  const resolve = (config: SavedViewConfig) => resolveViewConfig(config, known);
  const { status, priority, assignee, dueDate, startDate, labels } =
    filters.filters;
  const unresolved: SavedViewConfig = {
    layout,
    sort,
    filters: {
      status,
      priority,
      assignee,
      dueDate,
      startDate: startDate ?? null,
      labels,
      customFields: filters.filters.customFields,
      negated: filters.filters.negated ?? null,
    },
    includeSubtasks: filters.hasIncludeSubtasksOverride
      ? filters.includeSubtasks
      : null,
    display,
  };

  function apply(config: SavedViewConfig) {
    const view = resolve(config);
    filters.setFilters(
      normalizeFilters({ ...view.filters, multiselectVersion: 2 }),
    );
    filters.setIncludeSubtasks(view.includeSubtasks);
    onSortChange(normalizeSort(view.sort));
    useUserPreferencesStore.setState({
      ...view.display,
      // The preference covers every project; replace only this one's fields.
      hiddenCardFieldIds: [
        ...display.hiddenCardFieldIds.filter(
          (id) =>
            !known.customFieldIds?.has(id) &&
            !view.display.hiddenCardFieldIds.includes(id),
        ),
        ...view.display.hiddenCardFieldIds,
      ],
    });
    goToView(view.layout);
  }

  return { current: resolve(unresolved), resolve, apply, ready };
}
