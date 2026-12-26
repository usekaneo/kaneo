import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellOffIcon, BellIcon } from "lucide-react";
import i18n from "i18next";
import deleteNotificationWorkspaceRule from "@/fetchers/notification-preferences/delete-notification-workspace-rule";
import type { NotificationPreferences } from "@/fetchers/notification-preferences/get-notification-preferences";
import updateNotificationPreferences from "@/fetchers/notification-preferences/update-notification-preferences";
import upsertNotificationWorkspaceRule, {
  type UpsertNotificationWorkspaceRuleRequest,
} from "@/fetchers/notification-preferences/upsert-notification-workspace-rule";
import { toast } from "@/lib/toast";

function usePreferencesMutation<T>(
  mutationFn: (input: T) => Promise<NotificationPreferences>,
  onSaved: () => void,
  failureMessage: () => string,
) {
  const queryClient = useQueryClient();

  return useMutation({
    // Each response replaces the complete settings, including workspace rules.
    scope: { id: "notification-preferences" },
    mutationFn,
    onSuccess: async (preferences) => {
      const queryKey = ["notification-preferences"];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, preferences);
      onSaved();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : failureMessage());
    },
  });
}

export function useUpdateNotificationPreferences({
  silent = false,
}: { silent?: boolean } = {}) {
  return usePreferencesMutation(
    updateNotificationPreferences,
    () => {
      if (!silent) {
        toast.success(
          i18n.t("settings:notificationsPage.toastPreferencesSaved"),
          { icon: BellIcon },
        );
      }
    },
    () => i18n.t("settings:notificationsPage.toastPreferencesSaveFailed"),
  );
}

export function useUpsertNotificationWorkspaceRule() {
  return usePreferencesMutation(
    ({
      workspaceId,
      json,
    }: {
      workspaceId: string;
      json: UpsertNotificationWorkspaceRuleRequest;
    }) => upsertNotificationWorkspaceRule(workspaceId, json),
    () =>
      toast.success(
        i18n.t("settings:notificationsPage.toastRuleSavedGeneric"),
        { icon: BellIcon },
      ),
    () => i18n.t("settings:notificationsPage.toastRuleSaveFailed"),
  );
}

export function useDeleteNotificationWorkspaceRule() {
  return usePreferencesMutation(
    deleteNotificationWorkspaceRule,
    () =>
      toast.success(
        i18n.t("settings:notificationsPage.toastRuleRemovedGeneric"),
        { icon: BellOffIcon },
      ),
    () => i18n.t("settings:notificationsPage.toastRuleRemoveFailed"),
  );
}
