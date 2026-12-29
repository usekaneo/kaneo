import { useQuery } from "@tanstack/react-query";
import useAuth from "@/components/providers/auth-provider/hooks/use-auth";
import { getAdminGithubApp } from "@/fetchers/admin/get-admin-github-app";

export const ADMIN_GITHUB_APP_QUERY_KEY = ["admin", "github-app"] as const;

function useAdminGithubApp() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  return useQuery({
    queryKey: [...ADMIN_GITHUB_APP_QUERY_KEY, userId],
    queryFn: getAdminGithubApp,
    enabled: userId !== "",
    // Linking an account and installing the App both happen on GitHub.
    refetchOnMount: "always",
  });
}

export default useAdminGithubApp;
