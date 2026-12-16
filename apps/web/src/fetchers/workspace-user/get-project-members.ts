import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";

export type GetProjectMembersRequest = {
  workspaceId: string;
  projectId: string;
};

async function getProjectMembers({
  workspaceId,
  projectId,
}: GetProjectMembersRequest) {
  const response = await client.workspace[":workspaceId"].members.$get({
    param: { workspaceId },
    query: { projectId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(await response.json());
}

export default getProjectMembers;
