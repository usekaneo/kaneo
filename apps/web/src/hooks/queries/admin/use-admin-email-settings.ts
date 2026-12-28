import { useQuery } from "@tanstack/react-query";
import useAuth from "@/components/providers/auth-provider/hooks/use-auth";
import { getAdminEmailSettings } from "@/fetchers/admin/get-admin-email-settings";

export const ADMIN_EMAIL_SETTINGS_QUERY_KEY = [
  "admin",
  "email-settings",
] as const;

function useAdminEmailSettings() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  return useQuery({
    queryKey: [...ADMIN_EMAIL_SETTINGS_QUERY_KEY, userId],
    queryFn: getAdminEmailSettings,
    enabled: userId !== "",
  });
}

export default useAdminEmailSettings;
