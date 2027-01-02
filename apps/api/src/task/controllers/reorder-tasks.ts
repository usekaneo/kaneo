import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import {
  columnTable,
  projectTable,
  taskTable,
  utcNow,
} from "../../database/schema";
import createActivities from "../../activity/controllers/create-activities";
import { publishEvent } from "../../events";
import { lockSubtasksToMove } from "../subtask-moves/lock-subtasks-to-move";
import {
  getValidTaskStatuses,
  VIRTUAL_STATUSES,
} from "../validate-task-fields";
import { assertTaskPosition } from "./next-task-position";
import {
  matchesReorderSnapshot,
  type ReorderSnapshot,
} from "./reorder-snapshot";
import { publishTaskMutation } from "./task-mutation-effects";

type Reorder = { id: string; position: number; status?: string };
export default async function reorderTasks(
  projectId: string,
  tasks: Reorder[],
  userId: string,
  expectedTasks?: ReorderSnapshot,
  { moveSubtasks = false }: { moveSubtasks?: boolean } = {},
) {
  if (new Set(tasks.map((task) => task.id)).size !== tasks.length)
    throw new HTTPException(400, { message: "Task IDs must be unique" });
  for (const task of tasks) assertTaskPosition(task.position);
  const statuses = [
    ...new Set(
      tasks.flatMap((task) => (task.status === undefined ? [] : [task.status])),
    ),
  ];
  const { beforeById, after, workspaceId } = await db.transaction(
    async (tx) => {
      // Task creation, duplication and moves lock this same row while allocating positions.
      const [project] = await tx
        .select({ workspaceId: projectTable.workspaceId })
        .from(projectTable)
        .where(eq(projectTable.id, projectId))
        .for("update");
      if (!project)
        throw new HTTPException(404, { message: "Project not found" });
      const columns = new Map<string, string | null>(
        VIRTUAL_STATUSES.map((status) => [status, null]),
      );
      if (statuses.length > 0) {
        // A slug-only move must identify exactly one physical or virtual destination.
        const destinations = await tx
          .select({ id: columnTable.id, slug: columnTable.slug })
          .from(columnTable)
          .where(
            and(
              eq(columnTable.projectId, projectId),
              inArray(columnTable.slug, statuses),
            ),
          )
          .orderBy(columnTable.id)
          .for("share");
        for (const { id, slug } of destinations) {
          if (columns.has(slug))
            throw new HTTPException(409, {
              message: "The requested status matches more than one destination",
            });
          columns.set(slug, id);
        }
        const invalidStatus = statuses.find((status) => !columns.has(status));
        if (invalidStatus !== undefined) {
          const valid = await getValidTaskStatuses(projectId, tx);
          throw new HTTPException(400, {
            message: `Invalid status "${invalidStatus}". Valid statuses for this project: ${valid.join(", ")}`,
          });
        }
      }
      const subtaskStatuses = new Map<string, string>();
      for (const status of moveSubtasks ? statuses : []) {
        const parentIds = tasks
          .filter((task) => task.status === status)
          .map((task) => task.id);
        for (const { id } of await lockSubtasksToMove(tx, parentIds, status))
          subtaskStatuses.set(id, status);
      }
      // Lock all affected cards together; a concurrent move cannot escape the
      // scope check between reading their current state and writing positions.
      const before = await tx
        .select({
          id: taskTable.id,
          status: taskTable.status,
          position: taskTable.position,
        })
        .from(taskTable)
        .where(
          and(
            eq(taskTable.projectId, projectId),
            expectedTasks
              ? inArray(taskTable.status, [
                  ...new Set([
                    ...(Array.isArray(expectedTasks)
                      ? expectedTasks.map((task) => task.status)
                      : expectedTasks.statuses),
                    ...statuses,
                  ]),
                ])
              : inArray(
                  taskTable.id,
                  tasks.map((task) => task.id),
                ),
          ),
        )
        .orderBy(asc(taskTable.id))
        .for("update");
      if (expectedTasks && !matchesReorderSnapshot(before, expectedTasks)) {
        throw new HTTPException(409, {
          message: "Board changed; refresh before reordering",
        });
      }
      const requestedIds = new Set(tasks.map((task) => task.id));
      if (
        before.filter((task) => requestedIds.has(task.id)).length !==
        tasks.length
      )
        throw new HTTPException(404, {
          message: "Tasks must belong to the requested project",
        });
      const subtaskIds = [...subtaskStatuses.keys()].filter(
        (id) => !requestedIds.has(id),
      );
      const subtasks = subtaskIds.length
        ? await tx
            .select({
              id: taskTable.id,
              status: taskTable.status,
              position: taskTable.position,
            })
            .from(taskTable)
            .where(inArray(taskTable.id, subtaskIds))
        : [];
      // Subtasks keep their position, like any other status change.
      const changes: (Omit<Reorder, "position"> & {
        position: number | null;
      })[] = [
        ...tasks,
        ...subtasks.map(({ id, position }) => ({ id, position })),
      ];
      const values = changes.map(({ id, position, status: requested }) => {
        const status = requested ?? subtaskStatuses.get(id) ?? null;
        return {
          id,
          position,
          status,
          column_id: status === null ? null : (columns.get(status) ?? null),
        };
      });
      // One JSON parameter keeps large boards below PostgreSQL's bind limit.
      const after = await tx
        .update(taskTable)
        .set({
          position: sql`changes.position`,
          status: sql`coalesce(changes.status, ${taskTable.status})`,
          columnId: sql`case when changes.status is null then ${taskTable.columnId} else changes.column_id end`,
          // One drag renumbers its whole column. Without this, $onUpdate would
          // mark every card in it as just updated.
          updatedAt: sql`case when coalesce(changes.status, ${taskTable.status}) = ${taskTable.status} then ${taskTable.updatedAt} else ${utcNow} end`,
        })
        .from(
          sql`jsonb_to_recordset(${JSON.stringify(values)}::jsonb) as changes(id text, position integer, status text, column_id text)`,
        )
        .where(
          and(
            eq(taskTable.projectId, projectId),
            sql`${taskTable.id} = changes.id`,
          ),
        )
        .returning({
          id: taskTable.id,
          position: taskTable.position,
          status: taskTable.status,
          projectId: taskTable.projectId,
          title: taskTable.title,
          userId: taskTable.userId,
        });
      if (after.length !== values.length)
        throw new HTTPException(409, {
          message: "Task changed projects; retry the move",
        });
      const beforeById = new Map(
        [...before, ...subtasks].map((task) => [task.id, task]),
      );
      const statusActivities = after.flatMap((updated) => {
        const prior = beforeById.get(updated.id)!;
        return prior.status !== updated.status
          ? [
              {
                taskId: updated.id,
                type: "status_changed",
                userId,
                content: null,
                eventData: {
                  oldStatus: prior.status,
                  newStatus: updated.status,
                },
              },
            ]
          : [];
      });
      if (statusActivities.length > 0) {
        await createActivities(statusActivities, tx);
      }
      return { beforeById, after, workspaceId: project.workspaceId };
    },
  );
  let statusChanged = false;
  for (const updated of after) {
    const prior = beforeById.get(updated.id)!;
    if (prior.status !== updated.status) statusChanged = true;
    await publishTaskMutation(prior, updated, userId, {
      workspaceId,
      fields: ["status"],
      skipRelationRefresh: true,
    });
  }
  if (statusChanged)
    await publishEvent("task-relation.refresh", { projectId, userId });
  await publishEvent("tasks.reordered", {
    projectId,
    userId,
    tasks: after.map(({ id, position, status }) => ({ id, position, status })),
  });
  return after.map(({ id, position, status }) => ({
    id,
    position: position ?? 0,
    status,
  }));
}
