import { MailIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings/settings-row";
import { StatusBadge } from "@/components/settings/status-badge";
import { Switch } from "@/components/ui/switch";
import type { NotificationPreferences } from "@/fetchers/notification-preferences/get-notification-preferences";
import { useUpdateNotificationPreferences } from "@/hooks/mutations/notification-preferences/use-notification-preferences";
import useGetConfig from "@/hooks/queries/config/use-get-config";

type EmailChannelRowProps = {
  preferences: NotificationPreferences;
};

export function EmailChannelRow({ preferences }: EmailChannelRowProps) {
  const { t } = useTranslation();
  const { data: config } = useGetConfig();
  const { mutate, isPending, variables } = useUpdateNotificationPreferences();
  const enabled = isPending
    ? (variables?.emailEnabled ?? preferences.emailEnabled)
    : preferences.emailEnabled;

  return (
    <SettingsRow
      icon={<MailIcon />}
      title={t("settings:notificationsPage.emailTitle")}
      badge={
        config?.hasSmtp === false ? (
          <StatusBadge tone="warning">
            {t("settings:adminSettings.requiresSmtp")}
          </StatusBadge>
        ) : enabled && config?.hasSmtp && preferences.emailAddress ? (
          <StatusBadge tone="success">
            {t("settings:notificationsPage.statusOn")}
          </StatusBadge>
        ) : null
      }
      description={
        preferences.emailAddress ? (
          <span className="font-mono">{preferences.emailAddress}</span>
        ) : (
          t("settings:notificationsPage.accountEmailNoAddress")
        )
      }
    >
      <Switch
        aria-label={t("settings:notificationsPage.emailToggleLabel")}
        checked={enabled}
        disabled={
          isPending ||
          !preferences.emailAddress ||
          (!enabled && !config?.hasSmtp)
        }
        onCheckedChange={(checked) => mutate({ emailEnabled: checked })}
      />
    </SettingsRow>
  );
}
