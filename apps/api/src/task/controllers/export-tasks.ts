import { eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { labelTable, projectTable, taskTable } from "../../database/schema";
import { loadTaskAssignees } from "../assignees/load-task-assignees";

async function exportTasks(projectId: string) {
  const project = await db.query.projectTable.findFirst({
    where: eq(projectTable.id, projectId),
  });

  if (!project) {
    throw new HTTPException(404, {
      message: "Project not found",
    });
  }

  const tasks = await db
    .select({
      id: taskTable.id,
      title: taskTable.title,
      number: taskTable.number,
      description: taskTable.description,
      status: taskTable.status,
      priority: taskTable.priority,
      startDate: taskTable.startDate,
      dueDate: taskTable.dueDate,
      dueDateTimeZone: taskTable.dueDateTimeZone,
      position: taskTable.position,
      createdAt: taskTable.createdAt,
    })
    .from(taskTable)
    .where(eq(taskTable.projectId, projectId))
    .orderBy(taskTable.position);

  const taskIds = tasks.map((task) => task.id);
  const assignees = await loadTaskAssignees(db, taskIds);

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
      : [];

  const taskLabelsMap = new Map<
    string,
    Array<{ name: string; color: string }>
  >();
  for (const label of labelsData) {
    if (label.taskId) {
      if (!taskLabelsMap.has(label.taskId)) {
        taskLabelsMap.set(label.taskId, []);
      }
      taskLabelsMap.get(label.taskId)?.push({
        name: label.name,
        color: label.color,
      });
    }
  }

  return {
    project: {
      name: project.name,
      slug: project.slug,
      description: project.description,
      exportedAt: new Date().toISOString(),
    },
    tasks: tasks.map((task) => {
      const assigneeIds = (assignees.get(task.id) ?? []).map(({ id }) => id);
      return {
        title: task.title,
        description: task.description || "",
        status: task.status,
        priority: task.priority || "low",
        dueDate: task.dueDate ? new Date(task.dueDate).toISOString() : null,
        dueDateTimeZone: task.dueDateTimeZone,
        startDate: task.startDate
          ? new Date(task.startDate).toISOString()
          : null,
        userId: assigneeIds[0] ?? null,
        assigneeIds,
        labels: taskLabelsMap.get(task.id) || [],
      };
    }),
  };
}

export default exportTasks;
