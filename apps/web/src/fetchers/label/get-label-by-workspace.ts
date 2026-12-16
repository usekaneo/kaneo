import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import type { InferRequestType } from "hono/client";
import { HttpError } from "@/lib/http-error";
import { isLabel } from "./is-label";

export type GetLabelsByTaskRequest = InferRequestType<
  (typeof client)["label"]["workspace"][":workspaceId"]["$get"]
>["param"];

async function getLabelsByTask({ workspaceId }: GetLabelsByTaskRequest) {
  const response = await client.label.workspace[":workspaceId"].$get({
    param: {
      workspaceId,
    },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(await response.json(), isLabel);
}

export default getLabelsByTask;
