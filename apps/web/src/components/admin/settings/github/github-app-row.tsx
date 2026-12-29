import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/settings/settings-row";
import { Button } from "@/components/ui/button";
import { deleteAdminGithubApp } from "@/fetchers/admin/delete-admin-github-app";
import type { AdminGithubApp } from "@/fetchers/admin/github-app-types";
import useAdminGithubAppMutation from "@/hooks/mutations/admin/use-admin-github-app-mutation";
import { ConfirmDialog } from "../confirm-dialog";
import { AddLogoDialog } from "./add-logo-dialog";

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
  const [addingLogo, setAddingLogo] = useState(false);
  const remove = useAdminGithubAppMutation(deleteAdminGithubApp);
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
      <div className="flex min-w-0 flex-wrap items-center gap-2">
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
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setAddingLogo(true)}
        >
          {t("settings:adminGithub.addLogo")}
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
      </div>
      {addingLogo ? (
        <AddLogoDialog
          settingsUrl={app.settingsUrl}
          onClose={() => setAddingLogo(false)}
        />
      ) : null}
      <ConfirmDialog
        destructive
        open={removing}
        title={t("settings:adminGithub.removeTitle")}
        description={effects.filter(Boolean).join(" ")}
        action={t("settings:adminGithub.remove")}
        onConfirm={() => remove.mutate(app.appId)}
        onOpenChange={setRemoving}
      />
    </SettingsRow>
  );
}
