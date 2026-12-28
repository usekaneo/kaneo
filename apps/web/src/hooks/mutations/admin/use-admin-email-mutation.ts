import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { AdminEmailSettings } from "@/fetchers/admin/email-settings-types";
import { ADMIN_AUDIT_LOG_QUERY_KEY } from "@/hooks/queries/admin/use-admin-audit-log";
import { ADMIN_EMAIL_SETTINGS_QUERY_KEY } from "@/hooks/queries/admin/use-admin-email-settings";
import { ADMIN_SETTINGS_QUERY_KEY } from "@/hooks/queries/admin/use-admin-settings";
import { ADMIN_SYSTEM_STATUS_QUERY_KEY } from "@/hooks/queries/admin/use-admin-system-status";
import { configQueryOptions } from "@/hooks/queries/config/use-get-config";
import { toast } from "@/lib/toast";

/** Runs an email settings change and refreshes everything that shows it. */
function useAdminEmailMutation<T>(
  mutationFn: (input: T) => Promise<AdminEmailSettings>,
) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    // The input can hold a password; don't keep it after the form closes.
    gcTime: 0,
    onSuccess: (settings) => {
      queryClient.setQueriesData(
        { queryKey: ADMIN_EMAIL_SETTINGS_QUERY_KEY },
        settings,
      );
      for (const queryKey of [
        configQueryOptions().queryKey,
        ADMIN_SETTINGS_QUERY_KEY,
        ADMIN_SYSTEM_STATUS_QUERY_KEY,
        ADMIN_AUDIT_LOG_QUERY_KEY,
      ]) {
        void queryClient.invalidateQueries({ queryKey, refetchType: "all" });
      }
      toast.success(t("settings:adminSettings.toast.saved"));
    },
    onError: (error) => {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : t("settings:adminSettings.toast.error"),
      );
    },
  });
}

export default useAdminEmailMutation;
