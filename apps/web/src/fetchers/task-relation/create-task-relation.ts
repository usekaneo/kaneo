import { client } from "@kaneo/libs";
import type { InferRequestType } from "hono/client";
import { HttpError } from "@/lib/http-error";
import getTaskRelations from "./get-task-relations";

type Relation = InferRequestType<
  (typeof client)["task-relation"]["$post"]
>["json"];

async function createTaskRelation({
  confirmExisting = false,
  ...relation
}: Relation & { confirmExisting?: boolean }) {
  try {
    const response = await client["task-relation"].$post({ json: relation });
    if (!response.ok) throw await HttpError.fromResponse(response);
    return await response.json();
  } catch (error) {
    if (
      !confirmExisting ||
      (error instanceof HttpError && error.status < 500 && error.status !== 409)
    ) {
      throw error;
    }

    // The write may have committed before the response failed. A 409 alone
    // is ambiguous because the API also rejects the reverse direction.
    const rows = await getTaskRelations(relation.targetTaskId).catch(() => []);
    const existing = rows.find(
      (row) =>
        row.sourceTaskId === relation.sourceTaskId &&
        row.targetTaskId === relation.targetTaskId &&
        row.relationType === relation.relationType,
    );
    if (!existing) throw error;
    return existing;
  }
}

export default createTaskRelation;
