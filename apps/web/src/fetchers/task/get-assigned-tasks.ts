import { client } from "@kaneo/libs";
import type { InferResponseType } from "hono/client";
import { isLabel } from "@/fetchers/label/is-label";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";

export type AssignedTasks = InferResponseType<
  (typeof client)["task"]["assigned"]["$get"],
  200
>;

export type AssignedTask = AssignedTasks["tasks"][number];

async function getAssignedTasks(workspaceId: string, countOnly = false) {
  const response = await client.task.assigned.$get({
    query: { workspaceId, countOnly: countOnly ? "true" : "false" },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  const data = await response.json();
  for (const task of requireRecordList(data.tasks)) {
    requireRecordList(task.labels, isLabel);
  }
  return data;
}

export default getAssignedTasks;
