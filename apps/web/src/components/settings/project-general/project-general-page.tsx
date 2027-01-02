import { useParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import PageTitle from "@/components/page-title";
import { AutosaveNote } from "@/components/settings/autosave-note";
import { DuplicateProjectSection } from "@/components/settings/project-general/duplicate-project-section";
import { ProjectDangerZone } from "@/components/settings/project-general/project-danger-zone";
import { ProjectDetailsSection } from "@/components/settings/project-general/project-details-section";
import { ProjectTasksSection } from "@/components/settings/project-general/project-tasks-section";
import { useProjectAutosave } from "@/components/settings/project-general/use-project-autosave";
import { SettingsPage } from "@/components/settings/settings-page";
import useGetProjects from "@/hooks/queries/project/use-get-projects";
import { useGetTasks } from "@/hooks/queries/task/use-get-tasks";
import useActiveWorkspace from "@/hooks/queries/workspace/use-active-workspace";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";

export function ProjectGeneralPage() {
  const { t } = useTranslation();
  const { data: workspace } = useActiveWorkspace();
  const { projectId: rawProjectId } = useParams({ strict: false });
  const projectId = rawProjectId ?? "";
  const { data: project } = useGetTasks(projectId);
  const isCurrentProject = project?.id === projectId;
  const { canCreateProjects, canUpdateProjects, canDeleteProjects } =
    useWorkspacePermission();
  const canEdit = isCurrentProject && canUpdateProjects();
  const { data: activeProjects } = useGetProjects({
    workspaceId: workspace?.id ?? "",
  });
  const canArchive =
    canEdit && !!activeProjects?.some(({ id }) => id === projectId);
  const canDelete = canDeleteProjects();
  const { form, flushPendingSave } = useProjectAutosave({
    project,
    workspaceId: workspace?.id,
    canEdit,
  });

  return (
    <>
      <PageTitle title={t("settings:projectGeneral.pageTitle")} />
      <SettingsPage
        title={t("settings:projectGeneral.title")}
        description={
          isCurrentProject && project?.name
            ? t("settings:projectGeneral.subtitle", { name: project.name })
            : undefined
        }
        actions={canEdit ? <AutosaveNote /> : undefined}
      >
        <ProjectDetailsSection
          form={form}
          project={project}
          canEdit={canEdit}
        />
        {project ? (
          <ProjectTasksSection
            project={project}
            isCurrentProject={isCurrentProject}
            flushPendingSave={flushPendingSave}
          />
        ) : null}
        {project && isCurrentProject && workspace?.id && canCreateProjects() ? (
          <DuplicateProjectSection
            projectId={project.id}
            projectName={project.name}
            flushPendingSave={flushPendingSave}
          />
        ) : null}
        {canArchive || canDelete ? (
          <ProjectDangerZone
            project={project}
            isCurrentProject={isCurrentProject}
            workspaceId={workspace?.id}
            canArchive={canArchive}
            flushPendingSave={flushPendingSave}
            canDelete={canDelete}
          />
        ) : null}
      </SettingsPage>
    </>
  );
}
