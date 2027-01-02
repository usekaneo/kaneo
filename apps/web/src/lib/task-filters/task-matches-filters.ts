import {
  addWeeks,
  type Day,
  endOfWeek,
  isWithinInterval,
  parseISO,
  startOfWeek,
} from "date-fns";
import { parseMultiselect } from "@/components/custom-fields/parse-multiselect";
import { displayDueDate } from "@/lib/display-due-date";
import type Task from "@/types/task";
import { assigneeFilterValues } from "./assignee-filter-values";
import type { BoardFilters } from "./board-filters";
import { matchesDateCondition, parseDateCondition } from "./date-condition";
import { DUE_DATE_FILTER_VALUES } from "./due-date-filter-values";
import { customFieldSubjectId } from "./filter-subject-id";

export type TaskFilterContext = {
  query?: string;
  projectSlug?: string;
  descriptionMatches?: ReadonlySet<string>;
  weekStartsOn: Day;
  today: Date;
  labelIds?: ReadonlySet<string>;
  getCustomFieldValues: (
    taskId: string,
  ) => Array<{ fieldId: string; fieldType?: string; value: string | null }>;
};

function matchesQuery(task: Task, context: TaskFilterContext) {
  const query = context.query?.trim().toLowerCase();
  if (!query) return true;

  const taskNumber = task.number?.toString() ?? "";
  // Cross-project boards carry each task's own slug; project boards share one.
  const projectSlug = task.projectSlug ?? context.projectSlug;
  const identifier =
    taskNumber && projectSlug
      ? `${projectSlug}-${taskNumber}`.toLowerCase()
      : "";

  return (
    context.descriptionMatches?.has(task.id) ||
    (task.title?.toLowerCase() ?? "").includes(query) ||
    (task.description?.toLowerCase() ?? "").includes(query) ||
    taskNumber.includes(query) ||
    (identifier !== "" && identifier.startsWith(query)) ||
    (taskNumber !== "" && `#${taskNumber}`.startsWith(query))
  );
}

function matchesDueDate(
  task: Task,
  dueDateFilter: string,
  context: TaskFilterContext,
) {
  if (dueDateFilter === DUE_DATE_FILTER_VALUES.noDueDate) return !task.dueDate;
  const due = displayDueDate(task);
  if (!due) return false;
  const condition = parseDateCondition(dueDateFilter);
  if (condition) return matchesDateCondition(due, condition);

  const weeksAhead =
    dueDateFilter === DUE_DATE_FILTER_VALUES.dueThisWeek
      ? 0
      : dueDateFilter === DUE_DATE_FILTER_VALUES.dueNextWeek
        ? 1
        : null;
  if (weeksAhead === null) return false;

  const reference = addWeeks(context.today, weeksAhead);
  return isWithinInterval(parseISO(due), {
    start: startOfWeek(reference, { weekStartsOn: context.weekStartsOn }),
    end: endOfWeek(reference, { weekStartsOn: context.weekStartsOn }),
  });
}

export function taskMatchesFilters(
  task: Task,
  filters: BoardFilters,
  context: TaskFilterContext,
) {
  if (!matchesQuery(task, context)) return false;

  const negated = new Set(filters.negated ?? []);
  // Missing dates only match an explicit, positive "No date" selection.
  for (const field of ["startDate", "dueDate"] as const) {
    if (filters[field]?.length && !task[field]) {
      const noDate =
        field === "dueDate" ? DUE_DATE_FILTER_VALUES.noDueDate : "noDate";
      if (negated.has(field) || !filters[field]?.includes(noDate)) return false;
    }
  }
  const passes = (subject: string, matches: boolean) =>
    negated.has(subject) ? !matches : matches;
  const checks: Array<[string, string[] | null | undefined, () => boolean]> = [
    [
      "status",
      filters.status,
      () => filters.status?.includes(task.status) ?? false,
    ],
    [
      "priority",
      filters.priority,
      () => filters.priority?.includes(task.priority ?? "") ?? false,
    ],
    [
      "assignee",
      filters.assignee,
      () =>
        assigneeFilterValues(task).some((value) =>
          filters.assignee?.includes(value),
        ),
    ],
    [
      "project",
      filters.project,
      () => filters.project?.includes(task.projectId) ?? false,
    ],
    [
      "dueDate",
      filters.dueDate,
      () =>
        filters.dueDate?.some((value) =>
          matchesDueDate(task, value, context),
        ) ?? false,
    ],
    [
      "startDate",
      filters.startDate,
      () =>
        filters.startDate?.some((value) => {
          if (value === "noDate") return !task.startDate;
          const condition = parseDateCondition(value);
          return (
            !!task.startDate &&
            !!condition &&
            matchesDateCondition(task.startDate, condition)
          );
        }) ?? false,
    ],
    [
      "labels",
      filters.labels,
      () =>
        (task.labels ?? []).some((label) =>
          context.labelIds
            ? context.labelIds.has(label.id)
            : filters.labels?.includes(label.id),
        ),
    ],
  ];

  for (const [subject, values, matches] of checks) {
    if (values?.length && !passes(subject, matches())) return false;
  }

  const fieldValues = filters.customFields
    ? context.getCustomFieldValues(task.id)
    : [];
  return Object.entries(filters.customFields ?? {}).every(
    ([fieldId, allowed]) => {
      if (allowed.length === 0) return true;
      const field = fieldValues.find((entry) => entry.fieldId === fieldId);
      const matches =
        field?.fieldType === "multiselect"
          ? parseMultiselect(field.value).some((option) =>
              allowed.includes(option),
            )
          : !!field?.value && allowed.includes(field.value);
      return passes(customFieldSubjectId(fieldId), matches);
    },
  );
}
