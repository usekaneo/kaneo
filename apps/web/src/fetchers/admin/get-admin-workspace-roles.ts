import { client } from "@kaneo/libs";
import { isStringList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";

export async function getAdminWorkspaceRoles(workspaceId: string) {
  const response = await client.admin.workspaces[":workspaceId"].roles.$get({
    param: { workspaceId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  const roles = await response.json();
  if (!isStringList(roles)) throw new Error("Invalid role list");
  return roles;
}
