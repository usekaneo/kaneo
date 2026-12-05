import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import PageTitle from "@/components/page-title";
import { MilestoneList } from "@/components/project/milestones/milestone-list";
import { SettingsPage } from "@/components/settings/settings-page";
import { SettingsSection } from "@/components/settings/settings-section";

export const Route = createFileRoute(
  "/_layout/_authenticated/dashboard/settings/projects/$projectId/milestones",
)({
  component: RouteComponent,
});

function RouteComponent() {
  const { t } = useTranslation();
  const { projectId } = Route.useParams();

  return (
    <>
      <PageTitle title={t("settings:projectMilestones.pageTitle")} />
      <SettingsPage
        title={t("settings:projectMilestones.title")}
        description={t("settings:projectMilestones.subtitle")}
      >
        <SettingsSection
          title={t("settings:projectMilestones.listTitle")}
          description={t("settings:projectMilestones.listDescription")}
        >
          <MilestoneList projectId={projectId} />
        </SettingsSection>
      </SettingsPage>
    </>
  );
}
