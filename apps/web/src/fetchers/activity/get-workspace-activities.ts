import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import type { InferResponseType } from "hono/client";
import { HttpError } from "@/lib/http-error";

export type WorkspaceActivity = InferResponseType<
  (typeof client)["activity"]["workspace"][":workspaceId"]["$get"],
  200
>[number];

async function getWorkspaceActivities(workspaceId: string) {
  const response = await client.activity.workspace[":workspaceId"].$get({
    param: { workspaceId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(await response.json());
}

export default getWorkspaceActivities;
