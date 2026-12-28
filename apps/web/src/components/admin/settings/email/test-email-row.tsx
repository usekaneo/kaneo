import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings/settings-row";
import { Button } from "@/components/ui/button";
import useSendAdminTestEmail from "@/hooks/mutations/admin/use-send-admin-test-email";
import { ADMIN_EMAIL_SETTINGS_QUERY_KEY } from "@/hooks/queries/admin/use-admin-email-settings";
import { formatDateTime } from "@/lib/format";

type TestEmailRowProps = { testedAt: string | null };

export function TestEmailRow({ testedAt }: TestEmailRowProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const sendTestEmail = useSendAdminTestEmail();

  return (
    <SettingsRow
      stack
      title={t("settings:adminSystem.email.sendTest")}
      description={
        testedAt
          ? t("settings:adminEmail.tested", { date: formatDateTime(testedAt) })
          : t("settings:adminEmail.notTested")
      }
    >
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={sendTestEmail.isPending}
        onClick={() =>
          sendTestEmail.mutate(undefined, {
            onSuccess: () =>
              void queryClient.invalidateQueries({
                queryKey: ADMIN_EMAIL_SETTINGS_QUERY_KEY,
              }),
          })
        }
      >
        {sendTestEmail.isPending
          ? t("settings:adminSystem.email.sending")
          : t("settings:adminSystem.email.send")}
      </Button>
    </SettingsRow>
  );
}
