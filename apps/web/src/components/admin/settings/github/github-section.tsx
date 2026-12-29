import { useTranslation } from "react-i18next";
import { DirectoryErrorRow } from "@/components/admin/directory/directory-error-row";
import useAuth from "@/components/providers/auth-provider/hooks/use-auth";
import { SettingsCard } from "@/components/settings/settings-card";
import { SettingsRow } from "@/components/settings/settings-row";
import { SettingsRowsSkeleton } from "@/components/settings/settings-rows-skeleton";
import { SettingsSection } from "@/components/settings/settings-section";
import useAdminGithubApp from "@/hooks/queries/admin/use-admin-github-app";
import { hasInstanceAdminRole } from "@/lib/instance-admin";
import { CreateAppRow } from "./create-app-row";
import { GithubAppRow } from "./github-app-row";
import { GithubSignInRow } from "./github-sign-in-row";
import { LinkAccountRow } from "./link-account-row";

export function GithubSection() {
  const { user } = useAuth();
  return hasInstanceAdminRole(user?.role) ? <GithubSettings /> : null;
}

function GithubSettings() {
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useAdminGithubApp();
  const app = data?.lockedByEnv ? null : data?.app;

  return (
    <SettingsSection title={t("settings:adminGithub.title")}>
      <SettingsCard aria-busy={isLoading}>
        {isLoading ? <SettingsRowsSkeleton rows={2} /> : null}
        {isError ? (
          <DirectoryErrorRow
            message={t("settings:adminGithub.loadError")}
            retryLabel={t("settings:adminUsers.retry")}
            onRetry={() => refetch()}
          />
        ) : null}
        {data?.lockedByEnv ? (
          <SettingsRow
            title={t("settings:adminGithub.app")}
            description={t("settings:adminSettings.lockedByEnv", {
              name: "GITHUB_APP_ID",
            })}
          />
        ) : null}
        {data && !data.lockedByEnv && !app ? (
          <CreateAppRow publicUrl={data.publicUrl} />
        ) : null}
        {data && app ? (
          <>
            <GithubAppRow
              key={app.appId}
              app={app}
              connectedProjects={data.connectedProjects}
              githubOnlyUsers={data.githubOnlyUsers}
            />
            {data.signInLockedByEnv ? null : (
              <LinkAccountRow linked={app.accountLinked} />
            )}
            <GithubSignInRow
              key={`sign-in-${app.appId}`}
              app={app}
              lockedByEnv={data.signInLockedByEnv}
              githubOnlyUsers={data.githubOnlyUsers}
            />
          </>
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}
