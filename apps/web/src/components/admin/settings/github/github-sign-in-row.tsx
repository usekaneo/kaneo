import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AdminGithubApp } from "@/fetchers/admin/github-app-types";
import { updateAdminGithubSignIn } from "@/fetchers/admin/update-admin-github-sign-in";
import useAdminGithubAppMutation from "@/hooks/mutations/admin/use-admin-github-app-mutation";
import { ConfirmDialog } from "../confirm-dialog";
import { SettingSwitchRow } from "../setting-switch-row";

type GithubSignInRowProps = {
  app: AdminGithubApp;
  lockedByEnv: boolean;
  githubOnlyUsers: number;
};

export function GithubSignInRow({
  app,
  lockedByEnv,
  githubOnlyUsers,
}: GithubSignInRowProps) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const update = useAdminGithubAppMutation(updateAdminGithubSignIn);
  const needsLink = !app.accountLinked && !app.signInEnabled;

  return (
    <>
      <SettingSwitchRow
        title={t("settings:adminGithub.signIn")}
        description={
          lockedByEnv
            ? t("settings:adminSettings.lockedByEnv", {
                name: "GITHUB_OAUTH_CLIENT_ID",
              })
            : needsLink
              ? t("settings:adminGithub.signInNeedsLink")
              : t("settings:adminGithub.signInDescription")
        }
        checked={lockedByEnv || app.signInEnabled}
        disabled={lockedByEnv || needsLink || update.isPending}
        onCheckedChange={(enabled) => {
          if (!enabled && githubOnlyUsers > 0) setConfirming(true);
          else update.mutate({ appId: app.appId, enabled });
        }}
      />
      <ConfirmDialog
        destructive
        open={confirming}
        title={t("settings:adminGithub.signInOffTitle")}
        description={t("settings:adminGithub.githubOnlyUsers", {
          count: githubOnlyUsers,
        })}
        action={t("settings:adminGithub.turnOff")}
        onConfirm={() => update.mutate({ appId: app.appId, enabled: false })}
        onOpenChange={setConfirming}
      />
    </>
  );
}
