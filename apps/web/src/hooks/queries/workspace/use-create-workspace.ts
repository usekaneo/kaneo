import { useMutation } from "@tanstack/react-query";
import { authClient } from "@/lib/auth-client";
import { createUniqueWorkspaceSlug } from "@/lib/utils/create-workspace-slug";

type CreateWorkspaceRequest = {
  name: string;
  description?: string;
};

export default function useCreateWorkspace() {
  return useMutation({
    mutationFn: async ({ name, description }: CreateWorkspaceRequest) => {
      const attempted = new Set<string>();
      for (;;) {
        const slug = createUniqueWorkspaceSlug(name, attempted);
        // Creation activates the workspace in this session.
        const { data, error } = await authClient.organization.create({
          name,
          slug,
          metadata: description ? { description } : undefined,
        });
        if (!error) return data;

        attempted.add(slug);
        if (
          error.code !== "ORGANIZATION_ALREADY_EXISTS" ||
          attempted.size >= 5
        ) {
          throw new Error(error.message);
        }
      }
    },
  });
}
