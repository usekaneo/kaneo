import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback } from "react";
import { useUserPreferencesStore } from "@/store/user-preferences";
import {
  type ProjectRoute,
  type ProjectView,
  parseBoardLayout,
  PROJECT_ROUTE_PATHS,
  resolveProjectView,
  routeForView,
} from "./project-views";
import { viewLocation } from "./view-location";

export function useGoToProjectView({
  workspaceId,
  projectId,
  currentRoute,
}: {
  workspaceId: string;
  projectId: string;
  currentRoute: ProjectRoute;
}) {
  const navigate = useNavigate();
  const linkedLayout = useSearch({
    strict: false,
    select: (search) => search.layout,
  });
  const viewMode = useUserPreferencesStore((state) => state.viewMode);
  const setViewMode = useUserPreferencesStore((state) => state.setViewMode);
  const setTaskLayout = useUserPreferencesStore((state) => state.setTaskLayout);

  return useCallback(
    (view: ProjectView) => {
      if (view === "board" || view === "list") setViewMode(view);
      if (view !== "backlog") setTaskLayout(view);
      const route = routeForView(view);
      if (route === currentRoute) {
        if (route === "board" && linkedLayout && linkedLayout !== view) {
          navigate({
            to: PROJECT_ROUTE_PATHS.board,
            params: { workspaceId, projectId },
            search: (search: { taskId?: string }) => ({
              ...search,
              layout: undefined,
            }),
            replace: true,
          });
        }
        return;
      }
      const currentView = resolveProjectView(
        currentRoute,
        linkedLayout ?? viewMode,
      );
      navigate(
        viewLocation(route, workspaceId, projectId, {
          currentView,
          layout:
            currentRoute === "backlog" ? parseBoardLayout(view) : undefined,
        }),
      );
    },
    [
      currentRoute,
      linkedLayout,
      navigate,
      projectId,
      setTaskLayout,
      setViewMode,
      viewMode,
      workspaceId,
    ],
  );
}
