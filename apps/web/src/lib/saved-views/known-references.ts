import type { FilterLabel } from "@/lib/task-filters/label-groups";

/** What the project has right now. Undefined means it has not loaded yet. */
export type KnownReferences = {
  statuses?: ReadonlySet<string>;
  assignees?: ReadonlySet<string>;
  labels?: FilterLabel[];
  customFieldIds?: ReadonlySet<string>;
};
