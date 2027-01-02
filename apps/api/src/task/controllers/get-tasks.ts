import { createHash } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  inArray,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { HTTPException } from "hono/http-exception";
import { publicExternalLink } from "../../project/controllers/public-external-link";
import {
  columnTable,
  externalLinkTable,
  labelTable,
  projectTable,
  taskTable,
  taskRelationTable,
  userTable,
} from "../../database/schema";
import { loadTaskAssignees } from "../assignees/load-task-assignees";
import {
  assignedToAny,
  taskAssigneeRows,
} from "../assignees/task-assignee-rows";
import { boundedTaskRead, type TaskReadDatabase } from "../bounded-read";
import {
  boardDescription,
  boardProjectDescription,
  descriptionDeferred,
  projectDescriptionDeferred,
} from "../description-pages";
import { parseLinkMetadata } from "../parse-link-metadata";
import { dueDateConditions, dueDateForQuery } from "../due-date-query";
import { priorityRank } from "../priority-rank";
import { subtaskIsCompleted } from "../task-is-completed";
import { isSubtask } from "../is-subtask";
import { getSubtaskCounts } from "../get-subtask-counts";
import { getSubtaskParents } from "../get-subtask-parents";

export type GetTasksOptions = {
  publicOnly?: boolean;
  assigneeId?: string;
  dueAfter?: string;
  dueBefore?: string;
  dueDateFilterTimeZone?: string;
  includeDescriptions?: boolean;
  limit?: number;
  page?: number;
  relatedPage?: number;
  priority?: string;
  sortBy?:
    | "createdAt"
    | "priority"
    | "dueDate"
    | "position"
    | "title"
    | "number";
  sortOrder?: "asc" | "desc";
  status?: string;
};

function sortValue(options: GetTasksOptions): SQLWrapper {
  switch (options.sortBy) {
    case "createdAt":
      return taskTable.createdAt;
    case "priority":
      return priorityRank;
    case "dueDate":
      return dueDateForQuery(options.dueDateFilterTimeZone);
    case "title":
      return taskTable.title;
    case "number":
      return taskTable.number;
    default:
      return taskTable.position;
  }
}

function boardRevision(
  publicOnly: boolean | undefined,
  fields: SQLWrapper[],
): SQL<string> {
  return publicOnly
    ? sql<string>`coalesce(sum(hashtextextended(jsonb_build_array(${sql.join(fields, sql`, `)})::text, 0)::numeric), 0)::text`
    : sql<string>`'0'`;
}

async function getTasksPage(
  db: TaskReadDatabase,
  projectId: string,
  options: GetTasksOptions,
  userId?: string,
) {
  const [project] = await db
    .select({
      ...getTableColumns(projectTable),
      revision: options.publicOnly
        ? sql<string>`${projectTable}.xmin::text`
        : sql<string>`'0'`,
      description: boardProjectDescription,
      descriptionDeferred: projectDescriptionDeferred,
    })
    .from(projectTable)
    .where(eq(projectTable.id, projectId))
    .limit(1);

  if (!project) {
    throw new HTTPException(404, {
      message: "Project not found",
    });
  }

  const conditions = [eq(taskTable.projectId, projectId)];

  if (options.status) {
    conditions.push(eq(taskTable.status, options.status));
  }

  if (options.priority) {
    conditions.push(eq(taskTable.priority, options.priority));
  }

  if (options.assigneeId) {
    conditions.push(assignedToAny([options.assigneeId]));
  }

  conditions.push(
    ...dueDateConditions(
      options.dueAfter ? new Date(options.dueAfter) : undefined,
      options.dueBefore ? new Date(options.dueBefore) : undefined,
      options.dueDateFilterTimeZone,
    ),
  );

  const whereClause = and(...conditions);
  const page = options.page && options.page > 0 ? options.page : 1;
  const pageSize =
    options.limit && options.limit > 0 ? Math.min(options.limit, 100) : 50;
  const offset = (page - 1) * pageSize;
  const relatedPage = options.relatedPage ?? 1;
  const relatedPageSize = 100;
  const relatedOffset = (relatedPage - 1) * relatedPageSize;

  const sort = sortValue(options);
  const taskOrder = [
    (options.sortOrder === "desc" ? desc : asc)(sort),
    asc(taskTable.id),
  ];

  const [taskCount] = await db
    .select({
      count: sql<number>`count(*)`,
      revision: boardRevision(options.publicOnly, [
        taskTable.id,
        sort,
        taskTable.status,
        // Row versions detect content edits without hashing large descriptions.
        sql`${taskTable}.xmin::text`,
      ]),
    })
    .from(taskTable)
    .where(whereClause);

  const total = Number(taskCount?.count ?? 0);

  // Keep card data out of the page sort. The joins can reorder the selected IDs.
  const pageIds = db
    .select({ id: taskTable.id })
    .from(taskTable)
    .where(whereClause)
    .orderBy(...taskOrder)
    .limit(pageSize)
    .offset(offset)
    .as("page_ids");

  // Legacy statuses can name more than one column. Prefer the saved link.
  // With no valid link, choose one open column before a final one.
  const fallbackColumn = db
    .select({ id: columnTable.id })
    .from(columnTable)
    .where(
      and(
        eq(columnTable.projectId, projectId),
        eq(columnTable.slug, taskTable.status),
      ),
    )
    .orderBy(
      asc(columnTable.isFinal),
      asc(columnTable.position),
      asc(columnTable.id),
    )
    .limit(1);
  const omitDescriptions =
    !options.publicOnly && options.includeDescriptions === false;
  const taskSelection = {
    boardColumnId: sql<string | null>`case
      when ${taskTable.status} in ('planned', 'archived') then null
      else coalesce(${columnTable.id}, (${fallbackColumn})) end`,
    id: taskTable.id,
    isSubtask: options.publicOnly ? sql<boolean>`false` : isSubtask,
    title: taskTable.title,
    number: taskTable.number,
    description: omitDescriptions ? sql<null>`null::text` : boardDescription,
    descriptionDeferred: omitDescriptions
      ? sql<boolean>`coalesce(octet_length(${taskTable.description}) > 0, false)`
      : descriptionDeferred,
    status: taskTable.status,
    priority: taskTable.priority,
    startDate: taskTable.startDate,
    dueDate: taskTable.dueDate,
    dueDateTimeZone: taskTable.dueDateTimeZone,
    recurrence: taskTable.recurrence,
    position: taskTable.position,
    createdAt: taskTable.createdAt,
    updatedAt: taskTable.updatedAt,
    userId: taskTable.userId,
    assigneeName: userTable.name,
    assigneeId: userTable.id,
    assigneeImage: userTable.image,
    projectId: taskTable.projectId,
  };

  const query = db.select(taskSelection).from(taskTable);
  // When every match fits, avoid looking up the same tasks a second time.
  const paginatedTasks = await (
    total <= pageSize
      ? query.where(whereClause).limit(pageSize).offset(offset)
      : query.innerJoin(pageIds, eq(taskTable.id, pageIds.id))
  )
    .leftJoin(
      columnTable,
      and(
        eq(columnTable.id, taskTable.columnId),
        eq(columnTable.projectId, projectId),
        eq(columnTable.slug, taskTable.status),
      ),
    )
    .leftJoin(userTable, eq(taskTable.userId, userTable.id))
    .orderBy(...taskOrder);

  const taskIds = paginatedTasks.map((task) => task.id);

  const assignees = await loadTaskAssignees(db, taskIds);
  const subtaskCounts = await getSubtaskCounts(
    db,
    taskIds,
    project.workspaceId,
    options.publicOnly ?? false,
    userId,
  );
  const subtaskParents =
    !options.publicOnly && userId
      ? await getSubtaskParents(db, taskIds, project.workspaceId, userId)
      : new Map();

  const labelsData =
    taskIds.length > 0
      ? await db
          .select({
            id: labelTable.id,
            name: labelTable.name,
            color: labelTable.color,
            taskId: labelTable.taskId,
          })
          .from(labelTable)
          .where(inArray(labelTable.taskId, taskIds))
          .orderBy(asc(labelTable.id))
          .limit(relatedPageSize)
          .offset(relatedOffset)
      : [];

  const externalLinksData =
    taskIds.length > 0
      ? await db
          .select()
          .from(externalLinkTable)
          .where(inArray(externalLinkTable.taskId, taskIds))
          .orderBy(asc(externalLinkTable.id))
          .limit(relatedPageSize)
          .offset(relatedOffset)
      : [];

  const taskLabelsMap = new Map<
    string,
    Array<{ id: string; name: string; color: string }>
  >();
  for (const label of labelsData) {
    if (label.taskId) {
      if (!taskLabelsMap.has(label.taskId)) {
        taskLabelsMap.set(label.taskId, []);
      }
      taskLabelsMap.get(label.taskId)?.push({
        id: label.id,
        name: label.name,
        color: label.color,
      });
    }
  }

  const taskExternalLinksMap = new Map<
    string,
    Array<{
      id: string;
      taskId: string;
      integrationId: string | null;
      resourceType: string;
      externalId: string;
      url: string;
      title: string | null;
      metadata: Record<string, unknown> | null;
      createdAt: Date;
      updatedAt: Date;
    }>
  >();
  for (const externalLink of externalLinksData) {
    if (!taskExternalLinksMap.has(externalLink.taskId)) {
      taskExternalLinksMap.set(externalLink.taskId, []);
    }
    const link = {
      ...externalLink,
      metadata: parseLinkMetadata(externalLink.metadata),
    };
    taskExternalLinksMap
      .get(externalLink.taskId)
      ?.push(options.publicOnly ? publicExternalLink(link) : link);
  }

  const projectColumns = await db
    .select()
    .from(columnTable)
    .where(eq(columnTable.projectId, projectId))
    .orderBy(asc(columnTable.position), asc(columnTable.id))
    .limit(relatedPageSize)
    .offset(relatedOffset);

  // At most one extra column per task, even across metadata pages.
  const pageColumns = new Set(projectColumns.map(({ id }) => id));
  const missingColumns = new Set<string>();
  for (const { boardColumnId } of paginatedTasks) {
    if (boardColumnId !== null && !pageColumns.has(boardColumnId))
      missingColumns.add(boardColumnId);
  }
  if (missingColumns.size) {
    const taskColumns = await db
      .select()
      .from(columnTable)
      .where(
        and(
          eq(columnTable.projectId, projectId),
          inArray(columnTable.id, [...missingColumns]),
        ),
      )
      .orderBy(asc(columnTable.position), asc(columnTable.id));
    projectColumns.push(...taskColumns);
  }
  const [columnCount] = await db
    .select({
      count: sql<number>`count(*)`,
      revision: boardRevision(options.publicOnly, [
        columnTable.id,
        columnTable.slug,
        columnTable.position,
        columnTable.name,
        columnTable.icon,
        columnTable.isFinal,
      ]),
    })
    .from(columnTable)
    .where(eq(columnTable.projectId, projectId));
  let labelCount = 0;
  let linkCount = 0;
  let labelRevision = "0";
  let linkRevision = "0";
  if (taskIds.length) {
    const [labels] = await db
      .select({
        count: sql<number>`count(*)`,
        revision: boardRevision(options.publicOnly, [
          labelTable.id,
          labelTable.taskId,
          labelTable.name,
          labelTable.color,
        ]),
      })
      .from(labelTable)
      .where(inArray(labelTable.taskId, taskIds));
    const [links] = await db
      .select({
        count: sql<number>`count(*)`,
        revision: boardRevision(options.publicOnly, [
          externalLinkTable.id,
          externalLinkTable.taskId,
          sql`${externalLinkTable}.xmin::text`,
        ]),
      })
      .from(externalLinkTable)
      .where(inArray(externalLinkTable.taskId, taskIds));
    labelCount = Number(labels?.count ?? 0);
    linkCount = Number(links?.count ?? 0);
    labelRevision = labels?.revision ?? "0";
    linkRevision = links?.revision ?? "0";
  }

  let publicRelatedRevision = "0";
  if (options.publicOnly) {
    // Every task page must detect edits to cards or metadata loaded earlier.
    const [labels] = await db
      .select({
        revision: boardRevision(true, [
          labelTable.id,
          labelTable.taskId,
          labelTable.name,
          labelTable.color,
        ]),
      })
      .from(labelTable)
      .innerJoin(taskTable, eq(labelTable.taskId, taskTable.id))
      .where(whereClause);
    const [links] = await db
      .select({
        revision: boardRevision(true, [
          externalLinkTable.id,
          sql`${externalLinkTable}.xmin::text`,
        ]),
      })
      .from(externalLinkTable)
      .innerJoin(taskTable, eq(externalLinkTable.taskId, taskTable.id))
      .where(whereClause);
    const [people] = await db
      .select({
        revision: boardRevision(true, [
          taskAssigneeRows.taskId,
          userTable.name,
          userTable.image,
        ]),
      })
      .from(taskAssigneeRows)
      .innerJoin(taskTable, eq(taskAssigneeRows.taskId, taskTable.id))
      .innerJoin(userTable, eq(taskAssigneeRows.userId, userTable.id))
      .where(whereClause);
    const parent = alias(taskTable, "board_parent");
    const [children] = await db
      .select({
        revision: boardRevision(true, [
          taskRelationTable.id,
          taskTable.id,
          subtaskIsCompleted,
        ]),
      })
      .from(taskRelationTable)
      .innerJoin(parent, eq(taskRelationTable.sourceTaskId, parent.id))
      .innerJoin(taskTable, eq(taskRelationTable.targetTaskId, taskTable.id))
      .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
      .where(
        and(
          eq(parent.projectId, projectId),
          eq(taskRelationTable.relationType, "subtask"),
          eq(projectTable.workspaceId, project.workspaceId),
          eq(projectTable.isPublic, true),
        ),
      );
    publicRelatedRevision = `${labels?.revision}:${links?.revision}:${people?.revision}:${children?.revision}`;
  }

  const enrichTask = ({
    updatedAt,
    ...task
  }: Omit<(typeof paginatedTasks)[number], "boardColumnId">) => ({
    ...task,
    ...(options.publicOnly ? {} : { updatedAt }),
    assignees: assignees.get(task.id) ?? [],
    subtaskCounts: subtaskCounts.get(task.id) ?? { completed: 0, total: 0 },
    ...(!options.publicOnly && userId
      ? { subtaskParents: subtaskParents.get(task.id) ?? [] }
      : {}),
    labels: taskLabelsMap.get(task.id) ?? [],
    externalLinks: taskExternalLinksMap.get(task.id) ?? [],
  });
  type BoardTask = ReturnType<typeof enrichTask>;
  const tasksByColumn = new Map<string, BoardTask[]>();
  const archivedTasks: BoardTask[] = [];
  const plannedTasks: BoardTask[] = [];
  for (const { boardColumnId, ...task } of paginatedTasks) {
    const enriched = enrichTask(task);
    if (task.status === "archived") archivedTasks.push(enriched);
    else if (task.status === "planned") plannedTasks.push(enriched);
    else if (boardColumnId !== null) {
      const tasks = tasksByColumn.get(boardColumnId);
      if (tasks) tasks.push(enriched);
      else tasksByColumn.set(boardColumnId, [enriched]);
    }
  }

  const columns = projectColumns.map((column) => ({
    id: column.slug,
    ...(options.publicOnly
      ? {
          // Public pages can repeat columns with identical visible metadata.
          pageKey: createHash("sha256")
            .update(JSON.stringify([projectId, column.id]))
            .digest("base64url"),
        }
      : { columnId: column.id }),
    slug: column.slug,
    name: column.name,
    position: column.position,
    icon: column.icon,
    isFinal: column.isFinal,
    tasks: tasksByColumn.get(column.id) ?? [],
  }));

  return {
    data: {
      id: project.id,
      name: project.name,
      slug: project.slug,
      icon: project.icon,
      description: project.description,
      descriptionDeferred: project.descriptionDeferred,
      isPublic: project.isPublic,
      includeSubtasks: project.includeSubtasks,
      workspaceId: project.workspaceId,
      groupId: project.groupId,
      backgroundVersion: project.backgroundVersion,
      columns,
      archivedTasks,
      plannedTasks,
    },
    pagination: {
      total,
      ...(options.publicOnly
        ? {
            revision: `${project.revision}:${total}:${taskCount?.revision}:${columnCount?.count}:${columnCount?.revision}:${publicRelatedRevision}`,
            relatedRevision: `${labelCount}:${labelRevision}:${linkCount}:${linkRevision}`,
          }
        : {}),
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      relatedPage,
      relatedPageSize,
      relatedTotalPages: Math.max(
        1,
        Math.ceil(
          Math.max(Number(columnCount?.count ?? 0), labelCount, linkCount) /
            relatedPageSize,
        ),
      ),
    },
  };
}

export default function getTasks(
  projectId: string,
  options: GetTasksOptions = {},
  userId?: string,
) {
  return boundedTaskRead(
    (db) => getTasksPage(db, projectId, options, userId),
    "Task list request took too long; retry later",
  );
}
