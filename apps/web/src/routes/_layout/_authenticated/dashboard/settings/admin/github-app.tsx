import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod/v4";
import { FinishSetupPage } from "@/components/admin/settings/github/finish-setup-page";
import PageTitle from "@/components/page-title";

const searchSchema = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
});

export const Route = createFileRoute(
  "/_layout/_authenticated/dashboard/settings/admin/github-app",
)({
  component: RouteComponent,
  validateSearch: searchSchema,
});

function RouteComponent() {
  const { t } = useTranslation();
  const { code, state } = Route.useSearch();

  return (
    <>
      <PageTitle title={t("settings:adminGithub.title")} />
      <FinishSetupPage code={code} state={state} />
    </>
  );
}
