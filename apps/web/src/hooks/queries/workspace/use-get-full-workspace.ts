import { useQuery } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";

function useGetFullWorkspace(workspaceId: string | undefined) {
  return useQuery({
    queryKey: ["workspace", "full", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      const { data, error } = await authClient.organization.getFullOrganization(
        {
          query: {
            organizationId: workspaceId,
            membersLimit: 100,
          },
        },
      );

      if (error) {
        throw new Error(error.message || "Failed to get full workspace");
      }

      return data;
    },
  });
}

export default useGetFullWorkspace;
