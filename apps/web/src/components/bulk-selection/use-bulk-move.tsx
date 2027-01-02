import { useQueryClient } from "@tanstack/react-query";
import { FolderInputIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { OptionMenuItem } from "@/components/common/option-menu/option-menu-item";
import {
  type StatusColumn,
  statusMenuOptions,
} from "@/components/task/menus/status-menu-options";
import icons from "@/constants/project-icons";
import getColumns from "@/fetchers/column/get-columns";
import { useBulkMoveTasks } from "@/hooks/mutations/task/use-bulk-move-tasks";
import useGetProjects from "@/hooks/queries/project/use-get-projects";
import { useCachedProject } from "@/hooks/queries/task/use-cached-project";
import useActiveWorkspace from "@/hooks/queries/workspace/use-active-workspace";
import { toast } from "@/lib/toast";
import type { SelectionTokens } from "@/store/remove-from-selection";
import { getSelectedTasks } from "./get-selected-tasks";

type Destination = {
  projectId: string;
  columns: StatusColumn[];
  selection: SelectionTokens;
};

export function useBulkMove(
  selectionTokens: SelectionTokens,
  removeFromSelection: (submitted: SelectionTokens) => void,
) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const project = useCachedProject();
  const { data: workspace } = useActiveWorkspace();
  const { data: projects = [] } = useGetProjects({
    workspaceId: workspace?.id ?? "",
  });
  const { mutateAsync: moveTasks } = useBulkMoveTasks();
  const [destination, setDestination] = useState<Destination | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const busy = useRef(false);
  const currentSelection = useRef(selectionTokens);

  useEffect(() => {
    currentSelection.current = selectionTokens;
    return () => {
      currentSelection.current = new Map();
    };
  }, [selectionTokens]);

  const move = async (
    { projectId, columns, selection }: Destination,
    fallbackStatus?: string,
  ) => {
    const slugs = new Set(columns.map((column) => column.slug));
    const progress = toast.loading(t("tasks:bulk.moveToProjectPending"));
    const { moved } = await moveTasks({
      destinationProjectId: projectId,
      tasks: getSelectedTasks(project, selection).map(({ id, status }) => ({
        taskId: id,
        destinationStatus: slugs.has(status) ? status : fallbackStatus,
      })),
    }).finally(() => toast.dismiss(progress));

    removeFromSelection(
      new Map([...selection].filter(([taskId]) => moved.has(taskId))),
    );
    const failed = selection.size - moved.size;
    if (failed) {
      toast.error(t("tasks:bulk.moveToProjectError", { count: failed }));
      return;
    }
    toast.success(t("tasks:bulk.moveToProjectSuccess", { count: moved.size }), {
      icon: FolderInputIcon,
    });
  };

  const runOnce = async (count: number, action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
    } catch {
      toast.error(t("tasks:bulk.moveToProjectError", { count }));
    } finally {
      busy.current = false;
    }
  };

  const pickProject = (projectId: string) =>
    runOnce(selectionTokens.size, async () => {
      const columns = await queryClient.fetchQuery({
        queryKey: ["columns", projectId],
        queryFn: () => getColumns(projectId),
        // A paused request would move the tasks later, after reconnecting.
        networkMode: "always",
        staleTime: 0,
      });
      if (!columns.length) throw new Error("Project has no workflow");
      // The selection can change while the columns load.
      const selection = new Map(
        [...selectionTokens].filter(
          ([taskId, token]) => currentSelection.current.get(taskId) === token,
        ),
      );
      if (!selection.size) return;
      const next = { projectId, columns, selection };
      const slugs = new Set(columns.map((column) => column.slug));
      if (
        getSelectedTasks(project, selection).every((task) =>
          slugs.has(task.status),
        )
      ) {
        await move(next);
        return;
      }
      setDestination(next);
      setStatusOpen(true);
    });

  const pickStatus = async (status: string) => {
    if (!destination) return;
    await runOnce(destination.selection.size, () => move(destination, status));
  };

  const projectOptions: OptionMenuItem[] = projects
    .filter(({ id }) => id !== project?.id)
    .map(({ id, name, icon }) => {
      const ProjectIcon = icons[icon as keyof typeof icons] || icons.Layout;
      return {
        value: id,
        label: name,
        icon: <ProjectIcon className="size-4 text-muted-foreground" />,
      };
    });

  return {
    projectOptions,
    pickProject,
    status: {
      open: statusOpen,
      onOpenChange: setStatusOpen,
      options: statusMenuOptions(destination?.columns ?? [], null),
      pick: pickStatus,
    },
  };
}
