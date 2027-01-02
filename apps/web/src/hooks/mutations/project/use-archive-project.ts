import { useMutation, useQueryClient } from "@tanstack/react-query";
import archiveProject from "@/fetchers/project/archive-project";
import { invalidateProjectArchive } from "@/lib/invalidate-project-archive";

export default function useArchiveProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: archiveProject,
    onSuccess: ({ workspaceId }) =>
      invalidateProjectArchive(queryClient, workspaceId),
  });
}
