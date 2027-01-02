import type { SavedViewConfig } from "@/fetchers/saved-view";
import { customFieldSubjectId } from "@/lib/task-filters/filter-subject-id";
import { groupLabels } from "@/lib/task-filters/label-groups";
import type { KnownReferences } from "./known-references";

function orNull(values: string[]) {
  return values.length > 0 ? values : null;
}

function keepKnown(values: string[] | null, known?: ReadonlySet<string>) {
  return orNull((values ?? []).filter((value) => !known || known.has(value)));
}

/**
 * Drops references to records that no longer exist. A filter on a deleted
 * label would otherwise hide every task without showing why.
 */
export function resolveViewConfig(
  config: SavedViewConfig,
  known: KnownReferences,
): SavedViewConfig {
  const { filters, display } = config;
  const isKnownField = (id: string) =>
    !known.customFieldIds || known.customFieldIds.has(id);
  const customFields = Object.entries(filters.customFields ?? {}).filter(
    ([id, values]) => isKnownField(id) && values.length > 0,
  );
  const resolved = {
    status: keepKnown(filters.status, known.statuses),
    priority: keepKnown(filters.priority),
    assignee: keepKnown(filters.assignee, known.assignees),
    dueDate: keepKnown(filters.dueDate),
    startDate: keepKnown(filters.startDate),
    // One label can have several copies, so compare and apply whole groups.
    labels: known.labels
      ? orNull(groupLabels(known.labels, filters.labels).selectedGroupIds)
      : keepKnown(filters.labels),
  };
  const active = new Set([
    ...Object.entries(resolved).flatMap(([key, values]) =>
      values ? [key] : [],
    ),
    ...customFields.map(([id]) => customFieldSubjectId(id)),
  ]);

  return {
    ...config,
    filters: {
      ...resolved,
      customFields:
        customFields.length > 0 ? Object.fromEntries(customFields) : null,
      negated: keepKnown(filters.negated, active),
    },
    display: {
      ...display,
      hiddenCardFieldIds: display.hiddenCardFieldIds.filter(isKnownField),
    },
  };
}
