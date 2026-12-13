import { getInitialTaskColumn } from "@/components/shared/modals/initial-task-column";
import type { ProjectWithTasks } from "@/types/project";

export function getBacklogDestination(columns: ProjectWithTasks["columns"]) {
  // Virtual statuses keep tasks off the board, even on legacy workflows.
  return getInitialTaskColumn(
    columns.filter(
      ({ slug }) => slug?.trim() && slug !== "planned" && slug !== "archived",
    ),
  );
}
