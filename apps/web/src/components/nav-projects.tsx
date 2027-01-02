import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  restrictToFirstScrollableAncestor,
  restrictToVerticalAxis,
} from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import {
  ChevronRight,
  Folder,
  FolderPlus,
  Forward,
  MoreHorizontal,
  Plus,
  Settings,
  Trash2,
  Trash2Icon,
  LinkIcon,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { NavProjectGroupSection } from "@/components/project-group/nav-project-group-section";
import { ProjectGroupNameDialog } from "@/components/project-group/project-group-name-dialog";
import { ProjectProgress } from "@/components/project-progress";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/menu";
import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import icons from "@/constants/project-icons";
import useDeleteProject from "@/hooks/mutations/project/use-delete-project";
import useDeleteProjectGroup from "@/hooks/mutations/project-group/use-delete-project-group";
import useReorderProjects from "@/hooks/mutations/project/use-reorder-projects";
import useGetProjectGroups from "@/hooks/queries/project-group/use-get-project-groups";
import useGetProjects from "@/hooks/queries/project/use-get-projects";
import useActiveWorkspace from "@/hooks/queries/workspace/use-active-workspace";
import { useBoardHoverPrefetch } from "@/hooks/use-board-hover-prefetch";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import {
  flattenProjectSections,
  groupProjectsByGroup,
} from "@/lib/group-projects";
import { EASE_OUT_CSS } from "@/lib/motion";
import { toast } from "@/lib/toast";
import type { ProjectWithTasks } from "@/types/project";
import type { ProjectGroup } from "@/types/project-group";
import CreateProjectModal from "./shared/modals/create-project-modal";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";

function SortableProjectItem({
  id,
  canReorder,
  children,
}: {
  id: string;
  canReorder: boolean;
  children: ReactNode;
}) {
  const { listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id,
      disabled: !canReorder,
      // The reorder already moves the row; animating the index change too
      // replays the same move from a stale offset.
      animateLayoutChanges: () => false,
      // dnd-kit defaults to `ease`; this is the app's curve.
      transition: { duration: 200, easing: EASE_OUT_CSS },
    });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    // `listeners` without `attributes`: the latter puts role="button" and a tab
    // stop on the row, wrapping the link and the dropdown inside it.
    <SidebarMenuItem
      ref={setNodeRef}
      style={style}
      data-kaneo-sortable=""
      className={isDragging ? "opacity-0" : undefined}
      {...(canReorder ? listeners : {})}
    >
      {children}
    </SidebarMenuItem>
  );
}

export function NavProjects() {
  const { t } = useTranslation();
  const { isMobile } = useSidebar();
  const { data: workspace } = useActiveWorkspace();
  const { data: projects } = useGetProjects(
    {
      workspaceId: workspace?.id || "",
    },
    true,
  );
  const { data: groups } = useGetProjectGroups(workspace?.id || "", true);
  const queryClient = useQueryClient();
  const { mutateAsync: deleteProject } = useDeleteProject();
  const { mutateAsync: deleteProjectGroup } = useDeleteProjectGroup();
  const reorderProjects = useReorderProjects();
  const { canCreateProjects, canDeleteProjects, canUpdateProjects } =
    useWorkspacePermission();
  const canCreate = canCreateProjects();
  const canDeleteProject = canDeleteProjects();
  // Matches the API, which gates /project/reorder on `project: ["update"]`
  // alone — not the create+update+delete bundle.
  const canUpdate = canUpdateProjects();
  const canReorder = canUpdate;
  const navigate = useNavigate();
  const boardHoverPrefetch = useBoardHoverPrefetch(workspace?.id ?? "");
  const { workspaceId: currentWorkspaceId, projectId: currentProjectId } =
    useParams({
      strict: false,
    });

  const [isCreateProjectModalOpen, setIsCreateProjectModalOpen] =
    useState(false);
  const [isDeleteProjectModalOpen, setIsDeleteProjectModalOpen] =
    useState(false);
  const [projectToDeleteId, setProjectToDeleteID] = useState<string | null>(
    null,
  );
  const [draggingProjectId, setDraggingProjectId] = useState<string | null>(
    null,
  );
  const [groupDialog, setGroupDialog] = useState<{
    group: ProjectGroup | null;
  } | null>(null);
  const [groupToDelete, setGroupToDelete] = useState<ProjectGroup | null>(null);
  const [isDeleteGroupModalOpen, setIsDeleteGroupModalOpen] = useState(false);

  const { sections, ungrouped } = useMemo(
    () => groupProjectsByGroup(projects, groups),
    [projects, groups],
  );
  const orderedProjects = useMemo(
    () => flattenProjectSections({ sections, ungrouped }),
    [sections, ungrouped],
  );

  const draggingProject = projects?.find(
    (project) => project.id === draggingProjectId,
  );

  const isCurrentProject = (projectId: string) => {
    return (
      currentProjectId === projectId && currentWorkspaceId === workspace?.id
    );
  };

  const handleProjectClick = (project: ProjectWithTasks) => {
    navigate({
      to: "/dashboard/workspace/$workspaceId/project/$projectId/board",
      params: {
        workspaceId: workspace?.id || "",
        projectId: project.id,
      },
    });
  };

  // Below these thresholds the row is still a link and the sidebar still
  // scrolls; above them the gesture becomes a drag.
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: 8 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
  );

  const handleDragStart = (event: DragStartEvent) => {
    document.body.classList.add("kaneo-dragging");
    setDraggingProjectId(String(event.active.id));
  };

  const endDrag = () => {
    document.body.classList.remove("kaneo-dragging");
    setDraggingProjectId(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    endDrag();

    if (!over || active.id === over.id || !projects || !workspace) return;

    const oldIndex = orderedProjects.findIndex(
      (project) => project.id === active.id,
    );
    const newIndex = orderedProjects.findIndex(
      (project) => project.id === over.id,
    );

    if (oldIndex === -1 || newIndex === -1) return;

    // Reordering only changes the shared position list, never membership, so a
    // drop across groups would leave the row in its own group at a different
    // slot. Treat it as a cancelled drag.
    const activeGroupId = orderedProjects[oldIndex].groupId ?? null;
    const overGroupId = orderedProjects[newIndex].groupId ?? null;
    if (activeGroupId !== overGroupId) return;

    const reordered = arrayMove(orderedProjects, oldIndex, newIndex);

    reorderProjects(workspace.id, reordered, {
      onError: () => {
        toast.error(t("workspace:projects.reorderError"));
      },
    });
  };

  const renderProjectRow = (project: NonNullable<typeof projects>[number]) => {
    const ProjectIcon =
      icons[project.icon as keyof typeof icons] || icons.Layout;

    return (
      <SortableProjectItem
        key={project.id}
        id={project.id}
        canReorder={canReorder}
      >
        <SidebarMenuButton
          isActive={isCurrentProject(project.id)}
          size="default"
          className="h-8 text-sm"
          onClick={() => handleProjectClick(project)}
          {...boardHoverPrefetch(project.id)}
        >
          <ProjectIcon aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{project.name}</span>
          {/* Gives way to the row menu, which sits here on hover. */}
          <ProjectProgress
            percentage={project.statistics.completionPercentage}
            className="text-muted-foreground max-md:hidden group-focus-within/menu-item:opacity-0 group-hover/menu-item:opacity-0 group-has-data-popup-open/menu-item:opacity-0"
          />
        </SidebarMenuButton>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                // The row is the drag source; this press
                // must not reach it.
                onPointerDown={(event) => event.stopPropagation()}
                className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-md p-0 text-sidebar-foreground outline-hidden ring-sidebar-ring transition-transform hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 peer-hover/menu-button:text-sidebar-accent-foreground after:-inset-2 after:absolute md:after:hidden [&>svg]:size-4 group-data-[collapsible=icon]:hidden group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 data-popup-open:opacity-100 peer-data-[active=true]/menu-button:text-sidebar-accent-foreground md:opacity-0"
              />
            }
          >
            <MoreHorizontal />
            <span className="sr-only">{t("navigation:sidebar.more")}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-44 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align={isMobile ? "end" : "start"}
          >
            <DropdownMenuItem
              className="h-7 items-start cursor-pointer text-sm"
              onClick={() => handleProjectClick(project)}
            >
              <Folder className="text-muted-foreground" />
              <span>{t("navigation:projectList.viewProject")}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              className="h-7 items-start cursor-pointer text-sm"
              onClick={() => {
                navigator.clipboard.writeText(
                  `${window.location.origin}/dashboard/workspace/${workspace?.id}/project/${project.id}`,
                );
                toast.success(t("navigation:projectList.linkCopied"), {
                  icon: LinkIcon,
                });
              }}
            >
              <Forward className="text-muted-foreground" />
              <span>{t("navigation:projectList.shareProject")}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              className="h-7 items-start cursor-pointer text-sm"
              onClick={() => {
                navigate({
                  to: "/dashboard/settings/projects/$projectId/general",
                  params: { projectId: project.id },
                });
              }}
            >
              <Settings className="text-muted-foreground" />
              <span>{t("navigation:projectList.projectSettings")}</span>
            </DropdownMenuItem>
            {canDeleteProject && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="h-7 items-start text-destructive cursor-pointer text-sm"
                  onClick={() => {
                    setProjectToDeleteID(project.id);
                    setIsDeleteProjectModalOpen(true);
                  }}
                >
                  <Trash2 className="text-destructive" />
                  <span>{t("navigation:projectList.deleteProject")}</span>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SortableProjectItem>
    );
  };

  if (!workspace) return null;

  return (
    <>
      <Collapsible defaultOpen className="group/collapsible">
        <SidebarGroup className="group-data-[collapsible=icon]:hidden gap-1 p-2 pt-1">
          <CollapsibleTrigger
            className="data-panel-open:[&_svg]:rotate-90"
            render={
              <SidebarGroupLabel className="h-7 cursor-pointer justify-start gap-1 px-0 text-sidebar-accent-foreground" />
            }
          >
            <span>{t("navigation:sidebar.projects")}</span>
            <ChevronRight className="h-3.5 w-3.5 text-sidebar-foreground/60 transition-transform duration-200" />
          </CollapsibleTrigger>
          {canCreate && (
            <SidebarGroupAction
              className="top-2 right-2 text-sidebar-foreground/70"
              title={t("navigation:projectList.addProject")}
              onClick={() => setIsCreateProjectModalOpen(true)}
            >
              <Plus />
              <span className="sr-only">
                {t("navigation:projectList.addProject")}
              </span>
            </SidebarGroupAction>
          )}
          <CollapsiblePanel className="-m-1 p-1">
            <SidebarGroupContent className="space-y-0.5">
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                modifiers={[
                  restrictToVerticalAxis,
                  restrictToFirstScrollableAncestor,
                ]}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                onDragCancel={endDrag}
              >
                <SortableContext
                  items={orderedProjects.map((project) => project.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {sections.map(({ group, projects: groupProjects }) => (
                    <NavProjectGroupSection
                      key={group.id}
                      group={group}
                      canUpdate={canUpdate}
                      canDelete={canDeleteProject}
                      isMobile={isMobile}
                      onRename={(target) => setGroupDialog({ group: target })}
                      onDelete={(target) => {
                        setGroupToDelete(target);
                        setIsDeleteGroupModalOpen(true);
                      }}
                    >
                      {groupProjects.length === 0 ? (
                        <li className="px-1.5 py-1 text-[11px] text-sidebar-foreground/40">
                          {t("navigation:projectGroups.empty")}
                        </li>
                      ) : (
                        groupProjects.map(renderProjectRow)
                      )}
                    </NavProjectGroupSection>
                  ))}
                  {ungrouped.length > 0 && (
                    <SidebarMenu className="gap-0.5">
                      {ungrouped.map(renderProjectRow)}
                    </SidebarMenu>
                  )}
                </SortableContext>

                {/* Portalled: `SidebarContent` is `overflow-auto` and clips it. */}
                {createPortal(
                  <DragOverlay dropAnimation={null}>
                    {draggingProject ? (
                      <div className="flex h-8 w-(--sidebar-width) max-w-64 items-center rounded-lg border bg-sidebar not-dark:bg-clip-padding px-2 text-sm text-sidebar-accent-foreground shadow-lg/5">
                        <span className="truncate">{draggingProject.name}</span>
                      </div>
                    ) : null}
                  </DragOverlay>,
                  document.body,
                )}
              </DndContext>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setGroupDialog({ group: null })}
                  className="mt-0.5 flex h-7 w-full cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-sidebar-foreground/60 text-xs font-medium outline-hidden ring-sidebar-ring transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2"
                >
                  <FolderPlus className="size-3.5 shrink-0" />
                  <span>{t("navigation:projectGroups.newGroup")}</span>
                </button>
              )}
            </SidebarGroupContent>
          </CollapsiblePanel>
        </SidebarGroup>
      </Collapsible>

      <CreateProjectModal
        open={isCreateProjectModalOpen}
        onClose={() => setIsCreateProjectModalOpen(false)}
      />

      <ProjectGroupNameDialog
        open={!!groupDialog}
        workspaceId={workspace.id}
        group={groupDialog?.group ?? null}
        onClose={() => setGroupDialog(null)}
      />

      <AlertDialog
        open={isDeleteGroupModalOpen}
        onOpenChange={setIsDeleteGroupModalOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("navigation:projectGroups.deleteConfirmTitle", {
                name: groupToDelete?.name ?? "",
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("navigation:projectGroups.deleteConfirmDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" size="sm" />}>
              {t("common:actions.cancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={async () => {
                    if (!groupToDelete) return;
                    try {
                      await deleteProjectGroup({ id: groupToDelete.id });
                      toast.success(
                        t("navigation:projectGroups.deletedToast"),
                        { icon: Trash2Icon },
                      );
                    } catch (error) {
                      toast.error(
                        error instanceof Error
                          ? error.message
                          : t("navigation:projectGroups.deleteError"),
                      );
                    }
                  }}
                />
              }
            >
              {t("navigation:projectGroups.deleteGroup")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={isDeleteProjectModalOpen}
        onOpenChange={setIsDeleteProjectModalOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("navigation:projectList.deleteConfirmTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("navigation:projectList.deleteConfirmDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" size="sm" />}>
              {t("common:actions.cancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={async () => {
                    await deleteProject({
                      id: projectToDeleteId || "",
                    });
                    toast.success(t("navigation:projectList.deletedToast"), {
                      icon: Trash2Icon,
                    });
                    queryClient.invalidateQueries({
                      queryKey: ["projects"],
                    });
                    navigate({
                      to: "/dashboard/workspace/$workspaceId",
                      params: {
                        workspaceId: workspace?.id || "",
                      },
                    });
                  }}
                />
              }
            >
              {t("navigation:projectList.deleteProject")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
