import { client } from "@kaneo/libs";
import type { InferRequestType } from "hono/client";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";

type GetProjectGroupsRequest = InferRequestType<
  (typeof client)["project-group"]["$get"]
>["query"];

async function getProjectGroups({ workspaceId }: GetProjectGroupsRequest) {
  if (!workspaceId) return;

  const response = await client["project-group"].$get({
    query: { workspaceId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(
    await response.json(),
    (group) => typeof group.id === "string" && typeof group.name === "string",
  );
}

export default getProjectGroups;
