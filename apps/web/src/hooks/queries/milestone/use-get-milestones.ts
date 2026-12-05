import { useQuery } from "@tanstack/react-query";
import getMilestones from "@/fetchers/milestone/get-milestones";

export function useGetMilestones(projectId: string | undefined) {
  return useQuery({
    queryKey: ["milestones", projectId],
    queryFn: () => getMilestones(projectId ?? ""),
    enabled: !!projectId,
  });
}
