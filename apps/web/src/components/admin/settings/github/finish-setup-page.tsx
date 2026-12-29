import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { SettingsPage } from "@/components/settings/settings-page";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { finishAdminGithubAppSetup } from "@/fetchers/admin/finish-admin-github-app-setup";
import useAdminGithubAppMutation from "@/hooks/mutations/admin/use-admin-github-app-mutation";

type FinishSetupPageProps = { code?: string; state?: string };

/** Where GitHub sends the administrator after creating the App. */
export function FinishSetupPage({ code, state }: FinishSetupPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { mutate, error } = useAdminGithubAppMutation(
    finishAdminGithubAppSetup,
  );
  const started = useRef(false);
  const incomplete = !code || !state;

  useEffect(() => {
    // The code works once, so never send it twice.
    if (started.current || !code || !state) return;
    started.current = true;
    mutate(
      { code, state },
      {
        onSuccess: () =>
          navigate({ to: "/dashboard/settings/admin/settings", replace: true }),
      },
    );
  }, [code, state, mutate, navigate]);

  return (
    <SettingsPage title={t("settings:adminGithub.title")}>
      {incomplete || error ? (
        <div className="space-y-4" role="alert">
          <p className="text-sm">
            {error?.message || t("settings:adminGithub.setupIncomplete")}
          </p>
          <Button
            size="sm"
            variant="outline"
            render={
              <Link to="/dashboard/settings/admin/settings" replace>
                {t("settings:adminGithub.backToSettings")}
              </Link>
            }
          />
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm" role="status">
          <Spinner aria-hidden="true" />
          {t("settings:adminGithub.finishing")}
        </p>
      )}
    </SettingsPage>
  );
}
