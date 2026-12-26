import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { isStringList } from "@/lib/value-guards";
import { HttpError } from "@/lib/http-error";

async function getWorkspaceProjectAccess(workspaceId: string) {
  const response = await client.workspace[":workspaceId"][
    "project-access"
  ].$get({ param: { workspaceId } });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(
    await response.json(),
    (member) =>
      typeof member.userId === "string" && isStringList(member.projectIds),
  );
}

export default getWorkspaceProjectAccess;
