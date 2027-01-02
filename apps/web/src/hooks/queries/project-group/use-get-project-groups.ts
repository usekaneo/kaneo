import { useQuery } from "@tanstack/react-query";
import getProjectGroups from "@/fetchers/project-group/get-project-groups";

function useGetProjectGroups(workspaceId: string, refreshWhileVisible = false) {
  return useQuery({
    queryFn: () => getProjectGroups({ workspaceId }),
    queryKey: ["project-groups", workspaceId],
    enabled: !!workspaceId,
    // The sidebar shows combined progress without a socket, like projects.
    ...(refreshWhileVisible
      ? {
          refetchInterval: 30_000,
          refetchOnWindowFocus: "always" as const,
          refetchOnMount: "always" as const,
        }
      : {}),
  });
}

export default useGetProjectGroups;
