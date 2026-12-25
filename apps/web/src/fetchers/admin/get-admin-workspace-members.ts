import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";

export async function getAdminWorkspaceMembers(workspaceId: string) {
  const response = await client.admin.workspaces[":workspaceId"].members.$get({
    param: { workspaceId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(
    await response.json(),
    (row) => typeof row.userId === "string",
  );
}
