import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import db from "../database";
import {
  columnTable,
  projectTable,
  taskReminderSentTable,
  taskTable,
  userNotificationPreferenceTable,
  workspaceUserTable,
} from "../database/schema";
import {
  persistNotification,
  dispatchNotification,
} from "../notification/controllers/create-notification";
import { taskAssigneeRows } from "../task/assignees/task-assignee-rows";
import { workspaceIsActive } from "../workspace/archive/active-workspace-sql";
import { reminderDueCondition } from "./reminder-due-condition";
import { reminderMinutes } from "./reminder-timing";

type ReminderType = "configured_before" | "overdue";

const reminders = [
  { type: "configured_before", notificationType: "due_date_reminder" },
  { type: "overdue", notificationType: "task_overdue" },
] as const;

async function getTasksNeedingReminder(now: Date, reminderType: ReminderType) {
  const results = await db
    .select({
      id: taskTable.id,
      title: taskTable.title,
      userId: taskAssigneeRows.userId,
      dueDate: taskTable.dueDate,
      dueDateTimeZone: taskTable.dueDateTimeZone,
      createdAt: taskTable.createdAt,
      projectId: taskTable.projectId,
      leadTimeMinutes:
        userNotificationPreferenceTable.dueDateReminderLeadTimeMinutes,
    })
    .from(taskTable)
    .innerJoin(taskAssigneeRows, eq(taskAssigneeRows.taskId, taskTable.id))
    .innerJoin(projectTable, eq(projectTable.id, taskTable.projectId))
    .innerJoin(
      workspaceUserTable,
      and(
        eq(workspaceUserTable.workspaceId, projectTable.workspaceId),
        eq(workspaceUserTable.userId, taskAssigneeRows.userId),
      ),
    )
    .leftJoin(columnTable, eq(taskTable.columnId, columnTable.id))
    .leftJoin(
      userNotificationPreferenceTable,
      eq(userNotificationPreferenceTable.userId, taskAssigneeRows.userId),
    )
    .leftJoin(
      taskReminderSentTable,
      and(
        eq(taskReminderSentTable.taskId, taskTable.id),
        or(
          eq(
            taskReminderSentTable.reminderType,
            sql`${reminderType} || ':' || ${taskAssigneeRows.userId}`,
          ),
          // Claims from before tasks could have several assignees.
          and(
            eq(taskReminderSentTable.reminderType, reminderType),
            eq(taskAssigneeRows.userId, taskTable.userId),
          ),
        ),
      ),
    )
    .where(
      and(
        isNotNull(taskTable.dueDate),
        await reminderDueCondition(
          now,
          reminderType === "configured_before" ? "personal" : 0,
        ),
        isNull(taskReminderSentTable.id),
        or(
          isNull(userNotificationPreferenceTable.id),
          eq(userNotificationPreferenceTable.dueDateReminderEnabled, true),
        ),
        // Exclude tasks in final columns (completed); include tasks with no column
        or(isNull(columnTable.isFinal), eq(columnTable.isFinal, false)),
        // Archived tasks keep their due date but should not notify anyone
        ne(taskTable.status, "archived"),
        workspaceIsActive(projectTable.workspaceId),
      ),
    );

  return results;
}

async function processReminder(
  task: {
    id: string;
    title: string;
    userId: string;
    dueDate: Date | null;
    dueDateTimeZone: string | null;
    createdAt: Date;
    projectId: string;
    leadTimeMinutes: number | null;
  },
  reminderType: ReminderType,
  notificationType: "due_date_reminder" | "task_overdue",
) {
  if (!task.dueDate) return;
  const now = new Date();
  const leadTimeMinutes =
    reminderType === "overdue" ? 0 : (task.leadTimeMinutes ?? 1440);
  const remaining = reminderMinutes({
    dueDate: task.dueDate,
    dueDateTimeZone: task.dueDateTimeZone,
    createdAt: task.createdAt,
    leadTimeMinutes,
    now,
  });
  if (remaining === null) return;

  const notification = await db.transaction(async (tx) => {
    const [claimed] = await tx
      .insert(taskReminderSentTable)
      .values({
        taskId: task.id,
        // Each assignee has their own lead time, so each has their own claim.
        reminderType: `${reminderType}:${task.userId}`,
      })
      .onConflictDoNothing({
        target: [
          taskReminderSentTable.taskId,
          taskReminderSentTable.reminderType,
        ],
      })
      .returning();
    if (!claimed) return null;

    const created = await persistNotification(
      {
        userId: task.userId,
        type: notificationType,
        eventData: {
          taskTitle: task.title,
          reminderType,
          leadTimeMinutes: remaining,
          dueDate: task.dueDate?.toISOString() ?? null,
          ...(task.dueDateTimeZone && {
            dueDateTimeZone: task.dueDateTimeZone,
          }),
        },
        resourceId: task.id,
        resourceType: "task",
      },
      tx,
    );
    if (!created)
      await tx
        .delete(taskReminderSentTable)
        .where(eq(taskReminderSentTable.id, claimed.id));
    return created;
  });
  if (notification) await dispatchNotification(notification);
}

export async function checkDueDateReminders(): Promise<{ degraded: boolean }> {
  const now = new Date();
  let degraded = false;

  for (const reminder of reminders) {
    try {
      const tasks = await getTasksNeedingReminder(now, reminder.type);

      for (const task of tasks) {
        try {
          await processReminder(task, reminder.type, reminder.notificationType);
        } catch (error) {
          degraded = true;
          console.error("Failed to process due date reminder", {
            taskId: task.id,
            reminderType: reminder.type,
            error,
          });
        }
      }
    } catch (error) {
      degraded = true;
      console.error("Failed to query tasks for due date reminders", {
        reminderType: reminder.type,
        error,
      });
    }
  }

  return { degraded };
}
