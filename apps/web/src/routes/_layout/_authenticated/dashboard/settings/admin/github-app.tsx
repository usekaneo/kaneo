import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { FinishSetupPage } from "@/components/admin/settings/github/finish-setup-page";
import PageTitle from "@/components/page-title";

export const Route = createFileRoute(
  "/_layout/_authenticated/dashboard/settings/admin/github-app",
)({
  component: RouteComponent,
});

function RouteComponent() {
  const { t } = useTranslation();

  return (
    <>
      <PageTitle title={t("settings:adminGithub.title")} />
      <FinishSetupPage />
    </>
  );
}
