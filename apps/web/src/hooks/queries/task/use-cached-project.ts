import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useContext } from "react";
import type { ProjectWithTasks } from "@/types/project";
import { useBoardProgress } from "./board-progress";
import { BoardProjectContext } from "./board-project-context";
import { tasksQueryOptions } from "./tasks-query-options";

export function useCachedProject<T = ProjectWithTasks>(
  select?: (project: ProjectWithTasks) => T,
) {
  const shownBoard = useContext(BoardProjectContext);
  const { projectId = "" } = useParams({ strict: false });
  const queryClient = useQueryClient();
  const progress = useBoardProgress(projectId);
  const cached = useQuery({
    ...tasksQueryOptions(queryClient, projectId),
    enabled: false,
    placeholderData: progress,
    select,
  }).data;
  if (!shownBoard) return cached;
  return select ? select(shownBoard) : (shownBoard as T);
}
