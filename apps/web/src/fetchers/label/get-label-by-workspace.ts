import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import type { InferRequestType } from "hono/client";
import { HttpError } from "@/lib/http-error";
import { isLabel } from "./is-label";

type GetLabelsByWorkspaceRequest = InferRequestType<
  (typeof client)["label"]["workspace"][":workspaceId"]["$get"]
>;

async function getLabelsByWorkspace({
  workspaceId,
  definitionsOnly,
}: GetLabelsByWorkspaceRequest["param"] &
  GetLabelsByWorkspaceRequest["query"]) {
  const response = await client.label.workspace[":workspaceId"].$get({
    param: { workspaceId },
    query: { definitionsOnly },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  const labels = requireRecordList(await response.json(), isLabel);
  // Older servers ignore the query parameter. Filter before caching and sorting.
  return definitionsOnly === "true"
    ? labels.filter((label) => !label.taskId)
    : labels;
}

export default getLabelsByWorkspace;
