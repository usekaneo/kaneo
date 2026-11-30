import { ShortcutKeys } from "@/components/shortcuts/shortcut-keys";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AgentButton } from "@/components/agent/agent-button";
import { AgentPanel } from "@/components/agent/agent-panel";
import MobileProjectNav from "@/components/common/header/mobile-project-nav";
import ProjectCrumbSelect from "@/components/common/header/project-crumb-select";
import WorkspaceCrumbSelect from "@/components/common/header/workspace-crumb-select";
import Layout from "@/components/common/layout";
import { ProjectScopeToggle } from "@/components/project/views/project-scope-toggle";
import {
  type BoardLayout,
  type ProjectRoute,
  resolveProjectView,
} from "@/components/project/views/project-views";
import { useGoToProjectView } from "@/components/project/views/use-go-to-project-view";
import { useProjectViewShortcuts } from "@/components/project/views/use-project-view-shortcuts";
import { useTasksView } from "@/components/project/views/use-tasks-view";
import { viewLocation } from "@/components/project/views/view-location";
import CreateProjectModal from "@/components/shared/modals/create-project-modal";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import useAgentConfig from "@/hooks/queries/agent/use-agent-config";
import useGetProject from "@/hooks/queries/project/use-get-project";
import { useProjectWebSocket } from "@/hooks/use-project-websocket";
import { cn } from "@/lib/cn";
import { pluginLayoutId } from "@/lib/plugins/plugin-layout-id";
import { usePluginViewShortcuts } from "@/lib/plugins/runtime/use-plugin-view-shortcuts";
import { useProjectPluginViews } from "@/lib/plugins/runtime/use-project-plugin-views";
import { getProjectUnavailableReason } from "@/lib/project-unavailable-reason";
import { useAgentPanelStore } from "@/store/agent-panel";
import { useBackgroundStore } from "@/store/background";
import {
  type TaskLayout,
  useUserPreferencesStore,
} from "@/store/user-preferences";
import ProjectUnavailable from "./project-unavailable";

type ProjectLayoutProps = {
  projectId: string;
  workspaceId: string;
  toolbar?: ReactNode;
  summary?: ReactNode;
  filterBar?: ReactNode;
  children: ReactNode;
  showViewSwitcher?: boolean;
  activeView?: ProjectRoute;
  boardLayout?: BoardLayout;
  tasksReturnTo?: TaskLayout;
};

export default function ProjectLayout({
  projectId,
  workspaceId,
  toolbar,
  summary,
  filterBar,
  children,
  showViewSwitcher = true,
  activeView,
  boardLayout,
  tasksReturnTo,
}: ProjectLayoutProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: project, error: projectError } = useGetProject({
    id: projectId,
    workspaceId,
  });
  const unavailableReason = getProjectUnavailableReason(projectError);
  const [isCreateProjectModalOpen, setIsCreateProjectModalOpen] =
    useState(false);
  const { background } = useBackgroundStore();
  const viewMode = useUserPreferencesStore((state) => state.viewMode);
  const { data: agentConfig } = useAgentConfig(workspaceId);
  const agentEnabled = agentConfig?.enabled === true && !unavailableReason;
  const agentOpen = useAgentPanelStore((state) => state.open);
  const setAgentOpen = useAgentPanelStore((state) => state.setOpen);
  const agentButton = useRef<HTMLButtonElement>(null);
  const pluginViews = useProjectPluginViews(workspaceId, projectId);
  const backlogReturnView = useTasksView(pluginViews, tasksReturnTo);

  useProjectWebSocket(unavailableReason ? "" : projectId);

  const resolvedRoute: ProjectRoute =
    activeView ??
    (location.pathname.includes("/backlog")
      ? "backlog"
      : location.pathname.includes("/calendar")
        ? "calendar"
        : "board");
  const currentView = resolveProjectView(
    resolvedRoute,
    boardLayout ?? viewMode,
  );
  const tasksView = currentView === "backlog" ? backlogReturnView : currentView;
  const showViews = showViewSwitcher && !unavailableReason;

  const goToView = useGoToProjectView({
    workspaceId,
    projectId,
    currentRoute: resolvedRoute,
  });
  useProjectViewShortcuts(goToView, currentView, tasksView, showViews);
  usePluginViewShortcuts(
    pluginViews,
    (view) => goToView(pluginLayoutId(view)),
    showViews,
  );

  const handleProjectSwitch = (nextProjectId: string) => {
    navigate(viewLocation(resolvedRoute, workspaceId, nextProjectId));
  };

  return (
    <>
      <Layout.Header
        className={cn("h-11 border-border/80 px-2", {
          "bg-card/90 backdrop-blur": !!background,
        })}
      >
        <div className="flex w-full min-w-0 items-center gap-2">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <SidebarTrigger className="-ml-1 h-7 w-7 shrink-0 cursor-pointer text-foreground/85 hover:text-foreground" />
              </TooltipTrigger>
              <TooltipContent>
                <p className="flex items-center gap-2 text-[10px]">
                  {t("navigation:settingsLayout.toggleSidebar")}
                  <ShortcutKeys id="toggleSidebar" />
                </p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <div className="h-4 w-px shrink-0 bg-border/80" />

          <div className="hidden min-w-0 items-center gap-1 md:flex">
            <WorkspaceCrumbSelect />
            <span className="text-foreground/30 text-xs">/</span>
            <ProjectCrumbSelect
              workspaceId={workspaceId}
              projectId={projectId}
              projectName={project?.name}
              onSelectProject={handleProjectSwitch}
              onAddProject={() => setIsCreateProjectModalOpen(true)}
            />
          </div>

          <div className="min-w-0 md:hidden">
            <MobileProjectNav
              workspaceId={workspaceId}
              projectId={projectId}
              projectName={project?.name}
              onSelectProject={handleProjectSwitch}
              onAddProject={() => setIsCreateProjectModalOpen(true)}
            />
          </div>

          {agentEnabled && (
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              <AgentButton ref={agentButton} />
            </div>
          )}
        </div>
      </Layout.Header>

      {unavailableReason ? null : (
        <TooltipProvider>
          <div
            className={cn(
              "flex h-11 shrink-0 items-center gap-2.5 border-border/80 border-b px-2 sm:px-3",
              { "bg-card/80 backdrop-blur": !!background },
            )}
          >
            {showViewSwitcher && (
              <ProjectScopeToggle
                workspaceId={workspaceId}
                projectId={projectId}
                currentView={currentView}
                tasksView={tasksView}
                onSelect={goToView}
              />
            )}
            {summary}
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {toolbar}
            </div>
          </div>
          <div className={cn({ "bg-card/80 backdrop-blur": !!background })}>
            {filterBar}
          </div>
        </TooltipProvider>
      )}

      <Layout.Content>
        {unavailableReason ? (
          <ProjectUnavailable
            reason={unavailableReason}
            workspaceId={workspaceId}
          />
        ) : (
          children
        )}
      </Layout.Content>

      {agentEnabled && agentOpen && (
        <Layout.Aside>
          <AgentPanel
            key={projectId}
            workspaceId={workspaceId}
            projectId={projectId}
            projectName={project?.name}
            onClose={() => {
              setAgentOpen(false);
              agentButton.current?.focus();
            }}
          />
        </Layout.Aside>
      )}

      <CreateProjectModal
        open={isCreateProjectModalOpen}
        onClose={() => setIsCreateProjectModalOpen(false)}
      />
    </>
  );
}
