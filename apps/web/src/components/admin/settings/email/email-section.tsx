import { useTranslation } from "react-i18next";
import useAuth from "@/components/providers/auth-provider/hooks/use-auth";
import { DirectoryErrorRow } from "@/components/admin/directory/directory-error-row";
import { SettingsCard } from "@/components/settings/settings-card";
import { SettingsRow } from "@/components/settings/settings-row";
import { SettingsRowsSkeleton } from "@/components/settings/settings-rows-skeleton";
import { SettingsSection } from "@/components/settings/settings-section";
import useAdminEmailSettings from "@/hooks/queries/admin/use-admin-email-settings";
import { hasInstanceAdminRole } from "@/lib/instance-admin";
import { CodeSignInRow } from "./code-sign-in-row";
import { MailServerRow } from "./mail-server-row";
import { TestEmailRow } from "./test-email-row";

type EmailSectionProps = { verificationRequired: boolean };

/** Administrators only: a mail server can read password reset links. */
export function EmailSection(props: EmailSectionProps) {
  const { user } = useAuth();
  return hasInstanceAdminRole(user?.role) ? <EmailSettings {...props} /> : null;
}

function EmailSettings({ verificationRequired }: EmailSectionProps) {
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useAdminEmailSettings();

  return (
    <SettingsSection title={t("settings:adminEmail.title")}>
      <SettingsCard aria-busy={isLoading}>
        {isLoading ? <SettingsRowsSkeleton rows={2} /> : null}
        {isError ? (
          <DirectoryErrorRow
            message={t("settings:adminEmail.loadError")}
            retryLabel={t("settings:adminUsers.retry")}
            onRetry={() => refetch()}
          />
        ) : null}
        {data?.lockedByEnv ? (
          <SettingsRow
            title={t("settings:adminEmail.server")}
            description={t("settings:adminSettings.lockedByEnv", {
              name: "SMTP_HOST, SMTP_FROM",
            })}
          />
        ) : null}
        {data && !data.lockedByEnv ? (
          <>
            <MailServerRow
              saved={data.saved}
              verificationRequired={verificationRequired}
            />
            {data.saved ? (
              <>
                <TestEmailRow testedAt={data.saved.testedAt} />
                <CodeSignInRow
                  saved={data.saved}
                  lockedByEnv={data.codeSignInLockedByEnv}
                />
              </>
            ) : null}
          </>
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}
