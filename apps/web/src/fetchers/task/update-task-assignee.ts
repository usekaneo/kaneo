import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export type TaskAssigneeChange =
  | { add: string }
  | { remove: string }
  | { clear: true };

function sendChange(taskId: string, change: TaskAssigneeChange) {
  if ("clear" in change) {
    return client.task.assignee[":id"].$put({
      param: { id: taskId },
      json: { userId: null },
    });
  }
  const route = client.task[":id"].assignees[":userId"];
  return "add" in change
    ? route.$put({ param: { id: taskId, userId: change.add } })
    : route.$delete({ param: { id: taskId, userId: change.remove } });
}

async function updateTaskAssignee(taskId: string, change: TaskAssigneeChange) {
  const response = await sendChange(taskId, change);

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default updateTaskAssignee;
