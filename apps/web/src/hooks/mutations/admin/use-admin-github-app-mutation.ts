import type { AdminGithubAppSettings } from "@/fetchers/admin/github-app-types";
import { ADMIN_GITHUB_APP_QUERY_KEY } from "@/hooks/queries/admin/use-admin-github-app";
import useAdminSectionMutation from "./use-admin-section-mutation";

function useAdminGithubAppMutation<T>(
  mutationFn: (input: T) => Promise<AdminGithubAppSettings>,
) {
  return useAdminSectionMutation(ADMIN_GITHUB_APP_QUERY_KEY, mutationFn);
}

export default useAdminGithubAppMutation;
