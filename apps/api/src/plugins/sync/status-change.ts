import { publishEvent } from "../../events";
import type { TaskBefore } from "../../task/controllers/task-mutation-effects";
import type { UpdateTaskStatusResult } from "../github/services/task-service";

export function integrationStatusChange(
  before: Pick<TaskBefore, "status">,
  after: Pick<TaskBefore, "id" | "projectId" | "status" | "title" | "userId">,
  workspaceId: string,
  sourceIntegrationId?: string,
) {
  return {
    workspaceId,
    ...(sourceIntegrationId ? { sourceIntegrationId } : {}),
    taskId: after.id,
    projectId: after.projectId,
    userId: null,
    oldStatus: before.status,
    newStatus: after.status,
    title: after.title,
    assigneeId: after.userId,
    type: "status_changed" as const,
  };
}

export function queueStatusChange(
  afterCommit: (effect: () => Promise<void>) => void,
  result: UpdateTaskStatusResult,
  workspaceId: string,
  sourceIntegrationId?: string,
) {
  if (!result.applied || result.before.status === result.after.status) return;
  const event = integrationStatusChange(
    result.before,
    result.after,
    workspaceId,
    sourceIntegrationId,
  );
  afterCommit(() => publishEvent("task.status_changed", event));
}
