import { requireRecordList } from "@/fetchers/require-record-list";
import { authClient } from "@/lib/auth-client";

export type GetActiveWorkspaceUsersRequest = {
  workspaceId: string;
};

async function getActiveWorkspaceUsers({
  workspaceId,
}: GetActiveWorkspaceUsersRequest) {
  const { data, error } = await authClient.organization.listMembers({
    query: {
      organizationId: workspaceId,
    },
  });

  if (error) {
    throw new Error(error.message || "Failed to fetch workspace users");
  }

  requireRecordList(
    data.members,
    (member) => typeof member.userId === "string",
  );
  return data;
}

export default getActiveWorkspaceUsers;
