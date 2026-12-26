import { and, eq, isNotNull, isNull, ne, or } from "drizzle-orm";
import db from "../database";
import {
  columnTable,
  integrationTable,
  taskReminderSentTable,
  taskTable,
} from "../database/schema";
import {
  type GenericWebhookConfig,
  normalizeGenericWebhookConfig,
} from "../plugins/generic-webhook/config";
import { sendDueDateReminder } from "../plugins/generic-webhook/events";
import { reminderDueCondition } from "./reminder-due-condition";
import { reminderMinutes } from "./reminder-timing";
import { activeIntegrationCondition } from "../plugins/active-integration-condition";

export async function checkProjectWebhookReminders(): Promise<{
  degraded: boolean;
}> {
  const now = new Date();
  const integrations = await db
    .select({
      id: integrationTable.id,
      projectId: integrationTable.projectId,
      config: integrationTable.config,
      createdAt: integrationTable.createdAt,
    })
    .from(integrationTable)
    .where(
      and(
        eq(integrationTable.type, "generic-webhook"),
        activeIntegrationCondition(),
      ),
    );
  let degraded = false;

  for (const integration of integrations) {
    try {
      const config = normalizeGenericWebhookConfig(
        JSON.parse(integration.config) as GenericWebhookConfig,
      );
      if (!config.events?.dueDateReminder) continue;

      const leadTimeMinutes = config.dueDateReminderLeadTimeMinutes ?? 1440;
      const reminderType = `generic_webhook:${integration.id}`;
      const tasks = await db
        .select({
          id: taskTable.id,
          dueDate: taskTable.dueDate,
          dueDateTimeZone: taskTable.dueDateTimeZone,
          createdAt: taskTable.createdAt,
        })
        .from(taskTable)
        .leftJoin(columnTable, eq(taskTable.columnId, columnTable.id))
        .leftJoin(
          taskReminderSentTable,
          and(
            eq(taskReminderSentTable.taskId, taskTable.id),
            eq(taskReminderSentTable.reminderType, reminderType),
          ),
        )
        .where(
          and(
            eq(taskTable.projectId, integration.projectId),
            isNotNull(taskTable.dueDate),
            await reminderDueCondition(now, leadTimeMinutes, integration),
            isNull(taskReminderSentTable.id),
            or(isNull(columnTable.isFinal), eq(columnTable.isFinal, false)),
            ne(taskTable.status, "archived"),
          ),
        );

      for (const task of tasks) {
        if (!task.dueDate) continue;
        const remaining = reminderMinutes({
          dueDate: task.dueDate,
          dueDateTimeZone: task.dueDateTimeZone,
          createdAt: task.createdAt,
          integrationCreatedAt: integration.createdAt,
          leadTimeMinutes,
          now: new Date(),
        });
        if (remaining === null) continue;

        const [sentRecord] = await db
          .insert(taskReminderSentTable)
          .values({ taskId: task.id, reminderType })
          .onConflictDoNothing({
            target: [
              taskReminderSentTable.taskId,
              taskReminderSentTable.reminderType,
            ],
          })
          .returning({ id: taskReminderSentTable.id });
        if (!sentRecord) continue;

        const delivered = await sendDueDateReminder(
          { integrationId: integration.id, config },
          task.id,
          integration.projectId,
          remaining,
          task.dueDate,
          task.dueDateTimeZone,
        );

        if (!delivered) {
          await db
            .delete(taskReminderSentTable)
            .where(eq(taskReminderSentTable.id, sentRecord.id));
        }
      }
    } catch (error) {
      degraded = true;
      console.error("Failed to process project webhook reminder", {
        integrationId: integration.id,
        projectId: integration.projectId,
        error,
      });
    }
  }

  return { degraded };
}
