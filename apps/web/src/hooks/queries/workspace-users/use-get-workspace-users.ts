import { useQuery } from "@tanstack/react-query";
import { requireRecordList } from "@/fetchers/require-record-list";
import { authClient } from "@/lib/auth-client";

function useGetWorkspaceUsers(workspaceId: string | undefined) {
  return useQuery({
    queryKey: ["workspace-users", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await authClient.organization.listMembers({
        query: {
          organizationId: workspaceId,
        },
      });

      if (error) {
        throw new Error(error.message || "Failed to get workspace users");
      }

      return requireRecordList(
        data.members,
        (member) => typeof member.userId === "string",
      );
    },
  });
}

export default useGetWorkspaceUsers;
