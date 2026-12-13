import { onlineManager } from "@tanstack/react-query";
import { SquareKanbanIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useBulkOperations } from "@/hooks/mutations/task/use-bulk-operations";
import { HttpError } from "@/lib/http-error";
import { getStatusDisplayLabel } from "@/lib/i18n/domain";
import { toast } from "@/lib/toast";
import type { ProjectWithTasks } from "@/types/project";
import { getBacklogDestination } from "./get-backlog-destination";

export type MoveAllProps = {
  project?: ProjectWithTasks;
  refetch: () => Promise<{ data?: ProjectWithTasks; isError: boolean }>;
};

type PlannedMove = {
  workspaceId: string;
  projectId: string;
  columnId: string;
  taskIds: Set<string>;
  slug: string;
  name: string;
};

// A paused TanStack refetch can stay pending until the next connection.
// Abandon this confirmation immediately if connectivity is lost.
async function refreshWhileOnline(refetch: MoveAllProps["refetch"]) {
  if (!onlineManager.isOnline()) throw new Error("Offline");
  let unsubscribe: (() => void) | undefined;
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        unsubscribe = onlineManager.subscribe((online) => {
          if (!online) reject(new Error("Offline"));
        });
      }),
      refetch(),
    ]);
  } finally {
    unsubscribe?.();
  }
}

export function useMoveAllPlanned({ project, refetch }: MoveAllProps) {
  const { t } = useTranslation();
  const { bulkChangeStatus } = useBulkOperations();
  const [move, setMove] = useState<PlannedMove | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const request = () => {
    if (!project || submitting.current) return;
    if (!project.plannedTasks.length) {
      toast.info(t("tasks:backlog.noTasksToMove"));
      return;
    }
    const column = getBacklogDestination(project.columns);
    if (!column) {
      toast.info(t("tasks:backlog.noOpenColumn"));
      return;
    }
    if (!column.columnId) {
      toast.info(t("tasks:backlog.moveAllChanged"));
      void refetch();
      return;
    }
    setMove({
      workspaceId: project.workspaceId,
      projectId: project.id,
      columnId: column.columnId,
      taskIds: new Set(project.plannedTasks.map((task) => task.id)),
      slug: column.slug,
      name: column.name,
    });
  };

  const details = {
    count: move?.taskIds.size ?? 0,
    column: move ? getStatusDisplayLabel(move.slug, move.name) : "",
  };

  const confirm = async () => {
    if (!move || submitting.current) return;
    submitting.current = true;
    setPending(true);
    try {
      // The board may still be loading pages or have changed during confirmation.
      const { data, isError } = await refreshWhileOnline(refetch);
      if (!active.current) return;
      if (isError || !data) {
        toast.error(t("tasks:bulk.moveToBoardError"));
        return;
      }
      const column = getBacklogDestination(data.columns);
      if (
        data.id !== move.projectId ||
        data.workspaceId !== move.workspaceId ||
        column?.columnId !== move.columnId ||
        column.slug !== move.slug ||
        column.name !== move.name ||
        data.plannedTasks.length !== move.taskIds.size ||
        data.plannedTasks.some((task) => !move.taskIds.has(task.id))
      ) {
        toast.info(t("tasks:backlog.moveAllChanged"));
        return;
      }
      const result = await bulkChangeStatus({
        taskIds: [...move.taskIds],
        status: column.slug,
        expectedColumn: {
          workspaceId: move.workspaceId,
          projectId: move.projectId,
          columnId: move.columnId,
          name: move.name,
          slug: move.slug,
        },
      }).catch((error: unknown) => {
        if (error instanceof HttpError && error.status === 409) return null;
        throw error;
      });
      if (!active.current) return;
      if (!result?.success || result.updatedCount !== move.taskIds.size) {
        toast.info(t("tasks:backlog.moveAllChanged"));
        await refreshWhileOnline(refetch);
        return;
      }
      toast.success(t("tasks:backlog.moveAllToColumnSuccess", details), {
        icon: SquareKanbanIcon,
      });
    } catch {
      if (active.current) toast.error(t("tasks:bulk.moveToBoardError"));
    } finally {
      submitting.current = false;
      setPending(false);
      setMove(null);
    }
  };

  return {
    request,
    dialog: {
      open: !!move,
      onOpenChange: (open: boolean) => {
        if (!open && !pending) setMove(null);
      },
      pending,
      title: t("tasks:backlog.moveAllToColumnConfirm", details),
      confirmLabel: t("tasks:backlog.moveAll"),
      destructive: false,
      onConfirm: confirm,
    },
  };
}
