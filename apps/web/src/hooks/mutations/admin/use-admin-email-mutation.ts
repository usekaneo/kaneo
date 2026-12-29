import type { AdminEmailSettings } from "@/fetchers/admin/email-settings-types";
import { ADMIN_EMAIL_SETTINGS_QUERY_KEY } from "@/hooks/queries/admin/use-admin-email-settings";
import useAdminSectionMutation from "./use-admin-section-mutation";

function useAdminEmailMutation<T>(
  mutationFn: (input: T) => Promise<AdminEmailSettings>,
) {
  return useAdminSectionMutation(ADMIN_EMAIL_SETTINGS_QUERY_KEY, mutationFn);
}

export default useAdminEmailMutation;
