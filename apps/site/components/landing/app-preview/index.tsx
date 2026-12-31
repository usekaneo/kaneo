"use client";

import type * as React from "react";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import BoardToolbar from "@/components/project-board-toolbar";
import { PrivateListView } from "@/components/project-private-list-view";
import { Button } from "@/components/ui/button";
import { SidebarProvider } from "@/components/ui/sidebar";
import { useTaskFilters } from "@/hooks/use-task-filters";
import { cn } from "@/lib/utils";
import type Task from "@/types/task";
import { projectViews, type PreviewView } from "./project-views";
import { getAssignedTasks, indexTasks } from "./assigned-tasks";
import { PreviewBoard } from "./board-view";
import { PreviewCalendar } from "./calendar-view";
import { PreviewGantt } from "./gantt-view";
import { HomeView } from "./home-view";
import { InboxView } from "./inbox-view";
import {
  buildColumns,
  CURRENT_USER,
  MOCK_PROJECTS,
  MOCK_TASK_DETAILS,
  MOCK_USERS,
  WORKSPACE_NAME,
  MOCK_WORKSPACE_LABELS,
} from "./mock-data";
import { MOCK_NOTIFICATIONS } from "./mock-inbox";
import { MyTasksView } from "./my-tasks-view";
import { type PreviewPage, PreviewSidebar } from "./sidebar";
import { PreviewTaskDetailsPanel } from "./task-details";

const PREVIEW_W = 1400;
const PREVIEW_H = 860;

export type PreviewMode = PreviewView | PreviewPage;

const PAGES: readonly PreviewMode[] = ["home", "inbox", "my-tasks"];

function isPage(mode: PreviewMode): mode is PreviewPage {
  return PAGES.includes(mode);
}

export type AppPreviewHandle = {
  moveTask: (taskId: string, status: string) => void;
};

export function AppPreview({
  mode: viewMode,
  onModeChange: setViewMode,
  tourRef,
}: {
  mode: PreviewMode;
  onModeChange: (mode: PreviewMode) => void;
  tourRef?: React.Ref<AppPreviewHandle>;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [taskDetails, setTaskDetails] = useState(MOCK_TASK_DETAILS);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const taskTrigger = useRef<HTMLElement | null>(null);
  const previousScrollLeft = useRef(0);
  const openTask = (task: Task) => {
    taskTrigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    previousScrollLeft.current = wrapperRef.current?.scrollLeft ?? 0;
    setSelectedTaskId(task.id);
    if (wrapperRef.current && wrapperRef.current.clientWidth < 768) {
      wrapperRef.current.scrollLeft = wrapperRef.current.scrollWidth;
    }
  };
  const closeTask = () => {
    setSelectedTaskId(null);
    if (wrapperRef.current)
      wrapperRef.current.scrollLeft = previousScrollLeft.current;
    taskTrigger.current?.focus({ preventScroll: true });
  };

  const [activeProjectId, setActiveProjectId] = useState(MOCK_PROJECTS[0].id);
  const page = isPage(viewMode) ? viewMode : null;
  // The project view to return to after visiting a workspace page.
  const lastView = useRef<PreviewView>("board");
  const view = isPage(viewMode) ? lastView.current : viewMode;
  useEffect(() => {
    if (!isPage(viewMode)) lastView.current = viewMode;
    setSelectedTaskId(null);
  }, [viewMode]);

  const [taskStatuses, setTaskStatuses] = useState<Record<string, string>>({});
  useImperativeHandle(
    tourRef,
    () => ({
      moveTask: (taskId, status) =>
        setTaskStatuses((current) => ({ ...current, [taskId]: status })),
    }),
    [],
  );
  const projects = useMemo(
    () =>
      MOCK_PROJECTS.map((project) => {
        const tasks = project.columns
          .flatMap((column) => column.tasks)
          .map((task) => ({
            ...task,
            status: taskStatuses[task.id] ?? task.status,
          }));
        return { ...project, columns: buildColumns(tasks) };
      }),
    [taskStatuses],
  );
  const activeProject =
    projects.find((project) => project.id === activeProjectId) ?? projects[0];
  const tasks = useMemo(() => indexTasks(projects), [projects]);
  const assignedTasks = useMemo(
    () => getAssignedTasks(tasks, CURRENT_USER.id),
    [tasks],
  );
  const [notifications, setNotifications] = useState(MOCK_NOTIFICATIONS);
  const unreadCount = notifications.filter(
    (notification) => !notification.isRead,
  ).length;

  const selectedTask = selectedTaskId ? tasks.get(selectedTaskId) : undefined;

  const {
    filters,
    filteredProject,
    updateFilter,
    clearFilters,
    hasActiveFilters,
  } = useTaskFilters(activeProject);

  const handleProjectSelect = useCallback(
    (id: string) => {
      setSelectedTaskId(null);
      setActiveProjectId(id);
      if (page) setViewMode(lastView.current);
    },
    [page, setViewMode],
  );

  // Scale preview to fill the container width; boost on mobile for legibility
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) {
        const boost = w < 768 ? 2.5 : 1;
        setScale((w / PREVIEW_W) * boost);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={wrapperRef}
      className="relative w-full overflow-x-auto md:overflow-x-hidden [-webkit-overflow-scrolling:touch]"
      style={{ height: PREVIEW_H * scale }}
    >
      <div
        style={{
          width: PREVIEW_W,
          height: PREVIEW_H,
          transform: `scale(${scale}) translateZ(0)`,
          transformOrigin: "top left",
          willChange: "transform",
          backfaceVisibility: "hidden" as const,
          WebkitFontSmoothing: "subpixel-antialiased",
        }}
        className="absolute top-0 left-0 overflow-hidden rounded-xl border border-border/70 bg-background shadow-2xl ring-1 ring-black/5"
      >
        <SidebarProvider>
          <PreviewSidebar
            projects={projects}
            activePage={page}
            activeProjectId={activeProjectId}
            unreadCount={unreadCount}
            assignedCount={assignedTasks.length}
            onPageSelect={setViewMode}
            onProjectSelect={handleProjectSelect}
          />

          <div
            data-slot="sidebar-inset"
            className="relative m-2 flex w-full flex-1 flex-col overflow-hidden rounded-xl border border-border/80 bg-background shadow-sm/5 md:peer-data-[state=expanded]:ms-0"
          >
            {page === "home" ? (
              <HomeView
                projects={projects}
                assignedTasks={assignedTasks}
                tasks={tasks}
                onTaskClick={openTask}
                onProjectSelect={handleProjectSelect}
                onViewAllTasks={() => setViewMode("my-tasks")}
              />
            ) : page === "inbox" ? (
              <InboxView
                notifications={notifications}
                onNotificationsChange={setNotifications}
                tasks={tasks}
                onOpenTask={openTask}
              />
            ) : page === "my-tasks" ? (
              <MyTasksView tasks={assignedTasks} onTaskClick={openTask} />
            ) : (
              <>
                <header className="h-11 flex shrink-0 items-center gap-2 border-b border-border/80 bg-card px-2">
                  <div className="flex w-full items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {/* Breadcrumb */}
                      <div className="flex min-w-0 items-center gap-1">
                        <span className="text-sm text-muted-foreground truncate">
                          {WORKSPACE_NAME}
                        </span>
                        <span className="text-muted-foreground/70 text-xs">
                          /
                        </span>
                        <span className="text-sm font-medium truncate">
                          {activeProject.name}
                        </span>
                      </div>

                      {/* View switcher */}
                      <div className="h-8 items-center gap-0.5 rounded-lg border border-border/80 bg-background p-0.5 inline-flex">
                        {projectViews.map(({ mode, icon: Icon, label }) => (
                          <Button
                            key={mode}
                            variant={view === mode ? "secondary" : "ghost"}
                            size="xs"
                            aria-pressed={view === mode}
                            data-tour-target={mode}
                            onClick={() => setViewMode(mode)}
                            className={cn(
                              "h-6 gap-1.5 rounded-md px-2 text-xs",
                              view !== mode && "text-muted-foreground",
                            )}
                          >
                            <Icon className="size-3.5" />
                            {label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </div>
                </header>

                {view === "board" || view === "list" ? (
                  <BoardToolbar
                    project={activeProject}
                    filters={filters}
                    updateFilter={updateFilter}
                    clearFilters={clearFilters}
                    hasActiveFilters={hasActiveFilters}
                    users={MOCK_USERS}
                    workspaceLabels={MOCK_WORKSPACE_LABELS}
                    viewMode={view}
                    setViewMode={setViewMode}
                  />
                ) : null}

                <div className="relative flex-1 overflow-hidden flex flex-col min-h-0 bg-linear-to-b from-muted/20 to-background">
                  {view === "calendar" ? (
                    <PreviewCalendar
                      project={activeProject}
                      onTaskClick={openTask}
                    />
                  ) : view === "gantt" ? (
                    <PreviewGantt
                      key={activeProject.id}
                      project={activeProject}
                      onTaskClick={openTask}
                    />
                  ) : view === "board" ? (
                    <PreviewBoard
                      details={taskDetails}
                      project={filteredProject}
                      onTaskClick={openTask}
                    />
                  ) : (
                    <PrivateListView
                      project={filteredProject}
                      onTaskClick={openTask}
                    />
                  )}
                </div>
              </>
            )}
          </div>
        </SidebarProvider>
        {selectedTask && (
          <PreviewTaskDetailsPanel
            key={selectedTask.id}
            task={selectedTask}
            projectSlug={selectedTask.projectSlug}
            statusName={selectedTask.statusName}
            details={taskDetails[selectedTask.id]}
            onChange={(details) =>
              setTaskDetails((current) => ({
                ...current,
                [selectedTask.id]: details,
              }))
            }
            onClose={closeTask}
          />
        )}
      </div>
    </div>
  );
}
