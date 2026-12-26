import { Effect } from "effect";
import { getBoardPage } from "../api/endpoints.js";
import type { Query } from "../api/kaneo-api.js";
import type { BoardLabel, BoardPage, BoardTask } from "../api/schemas.js";
import { BACKLOG_STATUS, backlogColumn } from "./backlog.js";
import { localTimeZone } from "./time-zone.js";

export type TaskSortField =
  | "createdAt"
  | "priority"
  | "dueDate"
  | "position"
  | "title"
  | "number";

export type TaskFilters = {
  readonly status?: string | undefined;
  readonly priority?: string | undefined;
  readonly assigneeId?: string | undefined;
  readonly sortBy?: TaskSortField | undefined;
  readonly sortOrder?: "asc" | "desc" | undefined;
  readonly dueBefore?: string | undefined;
  readonly dueAfter?: string | undefined;
};

export type BoardColumnSummary = {
  readonly slug: string;
  readonly name: string;
  readonly isFinal: boolean;
};

export type LoadedBoard = {
  readonly projectId: string;
  readonly workspaceId: string;
  readonly projectSlug: string;
  readonly projectName: string;
  readonly columns: ReadonlyArray<BoardColumnSummary>;
  readonly tasks: ReadonlyArray<BoardTask>;
  readonly total: number;
};

const PAGE_SIZE = 100;

function mergeLabels(
  current: readonly BoardLabel[] | undefined,
  extra: readonly BoardLabel[],
): BoardLabel[] {
  const labels = new Map(current?.map((label) => [label.id, label]));
  for (const label of extra) labels.set(label.id, label);
  return [...labels.values()];
}

function pageTasks(data: BoardPage["data"]): BoardTask[] {
  const tasks = data.columns.flatMap((column) => column.tasks);
  if (!data.plannedTasks?.length) return tasks;
  // Older servers can include the same task in a planned column and the backlog.
  const byId = new Map(tasks.map((task) => [task.id, task]));
  for (const task of data.plannedTasks) {
    const existing = byId.get(task.id);
    if (!existing) byId.set(task.id, task);
    else if (task.labels?.length) {
      byId.set(task.id, {
        ...existing,
        labels: mergeLabels(existing.labels, task.labels),
      });
    }
  }
  return [...byId.values()];
}

const loadRelatedMetadata = Effect.fnUntraced(function* (
  projectId: string,
  query: Query,
  relatedTotalPages: number,
) {
  const labels = new Map<string, BoardLabel[]>();
  const columns: BoardColumnSummary[] = [];
  for (let relatedPage = 2; relatedPage <= relatedTotalPages; relatedPage++) {
    const response = yield* getBoardPage(projectId, { ...query, relatedPage });
    for (const { slug, name, isFinal } of response.data.columns) {
      columns.push({ slug, name, isFinal });
    }
    for (const task of pageTasks(response.data)) {
      if (!task.labels || task.labels.length === 0) continue;
      labels.set(task.id, mergeLabels(labels.get(task.id), task.labels));
    }
  }
  return { labels, columns };
});

export const loadBoard = Effect.fn("tasks.loadBoard")(function* (
  projectId: string,
  filters: TaskFilters,
  limit: number,
) {
  const columns = new Map<string, BoardColumnSummary>();
  let hasPlannedTasks = false;
  const tasks: BoardTask[] = [];
  const dueDateFilterTimeZone =
    filters.dueBefore || filters.dueAfter || filters.sortBy === "dueDate"
      ? localTimeZone()
      : undefined;
  let page = 1;
  let totalPages = 1;
  let total = 0;
  let meta = { workspaceId: "", slug: "", name: "" };

  while (page <= totalPages && tasks.length < limit) {
    const query: Query = {
      page,
      limit: Math.min(PAGE_SIZE, limit),
      status: filters.status,
      priority: filters.priority,
      assigneeId: filters.assigneeId,
      sortBy: filters.sortBy,
      sortOrder: filters.sortOrder,
      dueBefore: filters.dueBefore,
      dueAfter: filters.dueAfter,
      dueDateFilterTimeZone,
    };
    const response = yield* getBoardPage(projectId, query);
    meta = {
      workspaceId: response.data.workspaceId,
      slug: response.data.slug,
      name: response.data.name,
    };
    const relatedTotalPages = response.pagination.relatedTotalPages ?? 1;
    const related =
      relatedTotalPages > 1
        ? yield* loadRelatedMetadata(projectId, query, relatedTotalPages)
        : undefined;
    for (const { slug, name, isFinal } of response.data.columns) {
      if (!columns.has(slug)) columns.set(slug, { slug, name, isFinal });
    }
    for (const column of related?.columns ?? []) {
      if (!columns.has(column.slug)) columns.set(column.slug, column);
    }
    hasPlannedTasks ||= Boolean(response.data.plannedTasks?.length);
    for (const task of pageTasks(response.data)) {
      const extra = related?.labels.get(task.id);
      tasks.push(
        extra ? { ...task, labels: mergeLabels(task.labels, extra) } : task,
      );
    }
    total = response.pagination.total;
    totalPages = response.pagination.totalPages;
    page += 1;
  }

  const columnSummaries = [...columns.values()];
  if (hasPlannedTasks && !columns.has(BACKLOG_STATUS)) {
    const { slug, name, isFinal } = backlogColumn(projectId);
    columnSummaries.unshift({ slug, name, isFinal });
  }

  return {
    projectId,
    workspaceId: meta.workspaceId,
    projectSlug: meta.slug,
    projectName: meta.name,
    columns: columnSummaries,
    tasks: tasks.slice(0, limit),
    total,
  } satisfies LoadedBoard;
});
