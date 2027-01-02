import { and, eq } from "drizzle-orm";
import db from "../../database";
import {
  externalLinkTable,
  jobLeaseTable,
  taskTable,
} from "../../database/schema";
import type { PluginContext, TaskCreatedEvent } from "../types";
import { canSyncTask } from "./eligibility";
import { canInitializeIssue } from "./initialize-task-issue";
import { canCreateIssue } from "./issue-repository";
import { issueCreationKey, withSyncLease } from "./lease";

export async function withTaskSyncCreation(
  event: TaskCreatedEvent,
  context: PluginContext,
  create: (current: TaskCreatedEvent) => Promise<void>,
) {
  await withSyncLease(
    issueCreationKey(context.integrationId, event.taskId),
    () => createWithLease(event, context, create),
  );
}
async function createWithLease(
  event: TaskCreatedEvent,
  context: PluginContext,
  create: (current: TaskCreatedEvent) => Promise<void>,
) {
  if (context.expectedIssueReceipt) {
    const { name, owner } = context.expectedIssueReceipt;
    const receipt = await db.query.jobLeaseTable.findFirst({
      where: and(eq(jobLeaseTable.name, name), eq(jobLeaseTable.owner, owner)),
      columns: { name: true },
    });
    if (!receipt) return;
    const linked = await db.query.externalLinkTable.findFirst({
      where: and(
        eq(externalLinkTable.taskId, event.taskId),
        eq(externalLinkTable.integrationId, context.integrationId),
        eq(externalLinkTable.resourceType, "issue"),
      ),
      columns: { id: true },
    });
    if (linked?.id !== context.expectedIssueReceipt.initialization?.linkId)
      return;
  }
  if (
    !(await canSyncTask(
      event.taskId,
      context.integrationId,
      undefined,
      JSON.stringify(context.config),
      "restore-reservation",
    ))
  )
    return;
  const link = await db.query.externalLinkTable.findFirst({
    where: and(
      eq(externalLinkTable.taskId, event.taskId),
      eq(externalLinkTable.integrationId, context.integrationId),
      eq(externalLinkTable.resourceType, "issue"),
    ),
  });
  if (!canInitializeIssue(link, context)) return;
  if (
    !link &&
    !context.expectedIssueReceipt &&
    !(await canCreateIssue(event.taskId, context.integrationId))
  )
    return;
  const task = await db.query.taskTable.findFirst({
    where: and(
      eq(taskTable.id, event.taskId),
      eq(taskTable.projectId, context.projectId),
    ),
  });
  if (!task || task.number === null) return;
  await create({
    taskId: task.id,
    projectId: task.projectId,
    userId: task.userId ?? "",
    title: task.title,
    description: task.description,
    priority: task.priority,
    status: task.status,
    number: task.number,
  });
  await canSyncTask(task.id, context.integrationId);
}
