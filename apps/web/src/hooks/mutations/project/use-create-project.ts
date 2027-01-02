import { useMutation } from "@tanstack/react-query";
import createProject from "@/fetchers/project/create-project";

function useCreateProject({
  name,
  slug,
  workspaceId,
  icon,
  groupId,
}: {
  name: string;
  slug: string;
  workspaceId: string;
  icon: string;
  groupId?: string | null;
}) {
  return useMutation({
    mutationFn: () => createProject({ name, slug, workspaceId, icon, groupId }),
  });
}

export default useCreateProject;
