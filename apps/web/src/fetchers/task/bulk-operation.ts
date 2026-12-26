import { client } from "@kaneo/libs";
import type { InferRequestType } from "hono/client";
import { HttpError } from "@/lib/http-error";

type BulkRequest = InferRequestType<typeof client.task.bulk.$patch>["json"];
export type ExpectedColumn = BulkRequest["expectedColumn"];

async function bulkOperation(json: BulkRequest) {
  const response = await client.task.bulk.$patch({
    json:
      json.operation === "updateDueDate" && json.value
        ? {
            ...json,
            dueDateTimeZone:
              json.dueDateTimeZone ??
              (Intl.DateTimeFormat().resolvedOptions().timeZone || undefined),
          }
        : json,
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default bulkOperation;
