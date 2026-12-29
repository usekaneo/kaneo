import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings/settings-row";
import { Button } from "@/components/ui/button";
import { deleteAdminGithubApp } from "@/fetchers/admin/delete-admin-github-app";
import type { AdminGithubApp } from "@/fetchers/admin/github-app-types";
import useAdminGithubAppMutation from "@/hooks/mutations/admin/use-admin-github-app-mutation";
import { ConfirmDialog } from "../confirm-dialog";

type GithubAppRowProps = {
  app: AdminGithubApp;
  connectedProjects: number;
  githubOnlyUsers: number;
};

export function GithubAppRow({
  app,
  connectedProjects,
  githubOnlyUsers,
}: GithubAppRowProps) {
  const { t } = useTranslation();
  const [removing, setRemoving] = useState(false);
  const remove = useAdminGithubAppMutation<void>(deleteAdminGithubApp);
  const effects = [
    t("settings:adminGithub.removeProjects", { count: connectedProjects }),
    app.signInEnabled && githubOnlyUsers > 0
      ? t("settings:adminGithub.githubOnlyUsers", { count: githubOnlyUsers })
      : null,
    t("settings:adminGithub.removeOnGithub"),
  ];

  return (
    <SettingsRow
      stack
      title={t("settings:adminGithub.app")}
      description={`${app.name} · ${app.owner}`}
    >
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={remove.isPending}
        onClick={() => setRemoving(true)}
      >
        {t("settings:adminGithub.remove")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        render={
          <a href={app.installUrl} target="_blank" rel="noopener noreferrer">
            {t("settings:adminGithub.install")}
          </a>
        }
      />
      <ConfirmDialog
        destructive
        open={removing}
        title={t("settings:adminGithub.removeTitle")}
        description={effects.filter(Boolean).join(" ")}
        action={t("settings:adminGithub.remove")}
        onConfirm={() => remove.mutate()}
        onOpenChange={setRemoving}
      />
    </SettingsRow>
  );
}
