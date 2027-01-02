import { client } from "@kaneo/libs";
import type { InferRequestType } from "hono/client";
import { HttpError } from "@/lib/http-error";
import getTask from "./get-task";
import getTaskRelations from "../task-relation/get-task-relations";

export type CreateTaskRequest = InferRequestType<
  (typeof client)["task"][":projectId"]["$post"]
>["json"] &
  InferRequestType<(typeof client)["task"][":projectId"]["$post"]>["param"];

async function createTask(
  title: string,
  description: string,
  projectId: string,
  assigneeIds: string[] | undefined,
  status: string,
  startDate: Date | undefined,
  dueDate: Date | undefined,
  priority: CreateTaskRequest["priority"],
  customFields?: { fieldId: string; value: string }[],
  draftAssetIds?: string[],
  recurrence?: CreateTaskRequest["recurrence"],
  parentTaskId?: string,
  creationId?: string,
) {
  if (!projectId) {
    throw new Error("No project selected for task creation");
  }

  const response = await client.task[":projectId"].$post({
    json: {
      title,
      description,
      ...(assigneeIds?.length ? { assigneeIds } : {}),
      status,
      startDate: startDate?.toISOString() || undefined,
      dueDate: dueDate?.toISOString() || undefined,
      dueDateTimeZone: dueDate
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || undefined
        : undefined,
      priority,
      recurrence,
      customFields,
      draftAssetIds,
      parentTaskId,
      creationId,
    },
    param: { projectId },
  });

  if (response.status === 409 && creationId && parentTaskId) {
    const task = await getTask(creationId);
    const relations = await getTaskRelations(creationId);
    if (
      task.projectId === projectId &&
      relations.some(
        (relation) =>
          relation.sourceTaskId === parentTaskId &&
          relation.targetTaskId === creationId &&
          relation.relationType === "subtask",
      )
    ) {
      return task;
    }
  }

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  const data = await response.json();

  return data;
}

export default createTask;
