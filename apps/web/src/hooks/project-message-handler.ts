import { applyBoardReorder } from "@/components/kanban-board/apply-reorder";
import {
  getBoardCacheVersion,
  markBoardCacheChanged,
} from "@/lib/board-cache-version";
import type { ProjectBroadcastMessage } from "@kaneo/libs";
import type { QueryClient } from "@tanstack/react-query";
import getTask from "@/fetchers/task/get-task";
import getLabelsByTask from "@/fetchers/label/get-labels-by-task";
import getExternalLinks from "@/fetchers/external-link/get-external-links";
import type { ResumePreview } from "@/fetchers/integration-sync/types";
import { hasProjectBoardTask } from "@/lib/board-task";
import { patchBoardTask } from "@/lib/patch-board-task";
import { isPerTaskRelationQuery } from "@/lib/relation-query-keys";
import { invalidateTaskRelations } from "@/lib/invalidate-task-relations";
import { invalidateTaskFieldDetails } from "@/lib/invalidate-project-field-values";
import { createProjectReads } from "./project-reads";
import type { ProjectWithTasks } from "@/types/project";
import {
  hasSyncTaskSample,
  patchSyncTaskTitles,
} from "@/lib/patch-sync-task-titles";

export function createProjectMessageHandler({
  projectId,
  queryClient,
  requestReconcile,
  reconcileBurst,
  isReconcilePending,
}: {
  projectId: string;
  queryClient: QueryClient;
  requestReconcile: () => void;
  reconcileBurst: () => void;
  isReconcilePending: () => boolean;
}) {
  const projectReads = createProjectReads(queryClient, projectId);
  const pendingMessages = new Map<string, ProjectBroadcastMessage>();
  const taskVersions = new Map<string, number>();
  const titleVersions = new Map<string, number>();
  const refreshingTasks = new Set<string>();
  const parentCountVersions = new Map<string, number>();
  const refreshingIndicators = new Set<string>();
  const recentStatusChanges: string[] = [];
  let indicatorBatch = 0;
  let requestSequence = 0;

  function invalidateDetails(message: ProjectBroadcastMessage) {
    if (["PROJECT_UPDATED", "TASK_LABEL_UPDATED"].includes(message.type)) {
      queryClient.invalidateQueries({
        queryKey: ["integration-sync", projectId],
      });
      queryClient.invalidateQueries({
        queryKey: ["integration-sync-preview", projectId],
      });
    }
    if (message.type === "PROJECT_UPDATED") {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["labels"] });
      queryClient.invalidateQueries({ queryKey: ["columns", projectId] });
      if (message.linksChanged)
        queryClient.invalidateQueries({ queryKey: ["external-links"] });
      return;
    }

    if (message.type === "TASK_RELATION_UPDATED") {
      if (message.sourceTaskId) {
        queryClient.invalidateQueries({
          queryKey: ["task", message.sourceTaskId],
        });
        queryClient.invalidateQueries({
          queryKey: ["task-relations", message.sourceTaskId],
          refetchType: "all",
        });
      }
      if (message.targetTaskId) {
        queryClient.invalidateQueries({
          queryKey: ["task", message.targetTaskId],
        });
        queryClient.invalidateQueries({
          queryKey: ["task-relations", message.targetTaskId],
          refetchType: "all",
        });
      }
      if (!message.sourceTaskId && !message.targetTaskId) {
        // Every per-task relation query, but not the project one: those
        // responses embed each linked task's status, so a status change
        // stales them, while the project query returns edges alone and a
        // prefix match would refetch it needlessly.
        queryClient.invalidateQueries({
          predicate: isPerTaskRelationQuery,
        });
      }
    } else {
      queryClient.invalidateQueries({
        queryKey: ["task", message.taskId],
      });
    }

    if (message.type === "TASK_LABEL_UPDATED") {
      queryClient.invalidateQueries({
        queryKey: ["labels", message.taskId],
      });
    }

    if (
      (message.type === "TASK_UPDATED" || message.type === "TASK_MOVED") &&
      message.taskId
    ) {
      queryClient.invalidateQueries({
        queryKey: ["external-links", message.taskId],
      });
    }

    if (message.type === "COMMENT_UPDATED") {
      queryClient.invalidateQueries({
        queryKey: ["activities", message.taskId],
      });
      queryClient.invalidateQueries({
        queryKey: ["comments", message.taskId],
      });
    }
  }

  function dispatch(
    incoming: ProjectBroadcastMessage,
    isCurrent: () => boolean,
  ) {
    if (incoming.statusChangeId && incoming.projectId !== projectId) return;
    // Older clients need both messages. Either one is sufficient here, even
    // when the other is dropped. An unmarked relation can affect the whole board.
    const statusTaskId =
      (incoming.type === "TASK_UPDATED" ||
        incoming.type === "TASK_RELATION_UPDATED") &&
      incoming.statusChangeId &&
      !incoming.parentIndicatorOnly &&
      !incoming.sourceTaskId &&
      !incoming.targetTaskId
        ? incoming.type === "TASK_RELATION_UPDATED"
          ? (incoming.statusTaskId ?? incoming.taskId)
          : incoming.taskId
        : undefined;
    if (statusTaskId && incoming.statusChangeId) {
      // The two frames can straddle other edits. Bound the history even
      // when a companion frame never arrives.
      if (recentStatusChanges.includes(incoming.statusChangeId)) return;
      recentStatusChanges.push(incoming.statusChangeId);
      if (recentStatusChanges.length > 32) recentStatusChanges.shift();
      // Invalidation alone reuses a pre-edit first load of an open task.
      const queryKey = ["task", statusTaskId];
      const detail = queryClient.getQueryState(queryKey);
      if (detail?.fetchStatus === "fetching" && detail.data === undefined)
        void queryClient.cancelQueries({
          queryKey,
          type: "active",
          exact: true,
        });
      void invalidateTaskRelations(queryClient, statusTaskId);
    }
    const message = statusTaskId
      ? { ...incoming, type: "TASK_UPDATED" as const, taskId: statusTaskId }
      : incoming;
    if (message.type === "TASK_CUSTOM_FIELD_UPDATED") {
      if (
        message.projectId === projectId &&
        typeof message.taskId === "string" &&
        message.taskId
      ) {
        projectReads.fields();
        invalidateTaskFieldDetails(queryClient, projectId, message.taskId);
      }
      return;
    }
    if (
      message.type === "TASK_UPDATED" &&
      message.parentIndicatorOnly &&
      message.taskId
    ) {
      const taskId = message.taskId;
      const key = ["tasks", projectId];
      if (queryClient.getQueryState(key)?.fetchStatus === "fetching") {
        pendingMessages.set(`parent-indicator:${taskId}`, message);
        return;
      }
      // Reset closed details without refetching every cached child.
      const relationKey = ["task-relations", taskId];
      if (queryClient.getQueryState(relationKey))
        void queryClient.resetQueries({ queryKey: relationKey, exact: true });
      const board = queryClient.getQueryData<ProjectWithTasks>(key);
      if (!board) return;
      if (
        refreshingIndicators.size >= 8 ||
        refreshingIndicators.has(taskId) ||
        isReconcilePending()
      ) {
        // A late child response must not restart the shared board refresh.
        indicatorBatch++;
        reconcileBurst();
        return;
      }
      if (!hasProjectBoardTask(board, taskId)) return;
      const boardVersion = markBoardCacheChanged(
        queryClient,
        projectId,
        taskId,
      );
      const batch = indicatorBatch;
      const isCurrentIndicator = () =>
        isCurrent() && batch === indicatorBatch && !isReconcilePending();
      refreshingIndicators.add(taskId);
      void getTask(taskId, "board")
        .then((task) => {
          if (!isCurrentIndicator()) return;
          if (
            getBoardCacheVersion(queryClient, projectId, taskId) !==
            boardVersion
          ) {
            void queryClient.invalidateQueries({ queryKey: key });
            return;
          }
          queryClient.setQueryData<ProjectWithTasks>(key, (board) =>
            board
              ? (patchBoardTask(board, taskId, {
                  projectId,
                  isSubtask: task.isSubtask,
                  subtaskParents: task.subtaskParents,
                }) ?? board)
              : board,
          );
        })
        .catch(() => {
          if (isCurrentIndicator())
            void queryClient.invalidateQueries({ queryKey: key });
        })
        .finally(() => refreshingIndicators.delete(taskId));
      return;
    }
    if (message.type === "PROJECT_MEMBERS_UPDATED") {
      void queryClient.invalidateQueries({
        predicate: (query) =>
          query.queryKey[0] === "workspace-users" &&
          query.queryKey[2] === "project" &&
          query.queryKey[3] === projectId,
      });
      return;
    }
    if (
      message.taskId &&
      [
        "TASK_UPDATED",
        "TASK_LABEL_UPDATED",
        "TASK_MOVED",
        "TASK_DELETED",
      ].includes(message.type)
    )
      // An open comparison needs a fresh token; other tasks and closed
      // dialogs must not cause provider reads during routine edits.
      for (const query of queryClient.getQueryCache().findAll({
        queryKey: ["integration-sync-review", projectId],
        type: "active",
      })) {
        const review = query.state.data as ResumePreview | undefined;
        if ((review?.task.id ?? query.meta?.taskId) !== message.taskId)
          continue;
        const filters = { queryKey: query.queryKey, exact: true };
        // Invalidation reuses an initial fetch with no data. Reset it so
        // a pre-edit snapshot cannot become the first displayed token.
        if (!review) void queryClient.resetQueries(filters);
        else void queryClient.invalidateQueries(filters);
      }
    let titleTaskRequest: ReturnType<typeof getTask> | undefined;
    if (
      message.taskId &&
      message.taskTitleChanged &&
      hasSyncTaskSample(queryClient, projectId, message.taskId)
    ) {
      const taskId = message.taskId;
      const version = (titleVersions.get(taskId) ?? 0) + 1;
      titleVersions.set(taskId, version);
      // Read titles through the task API, which enforces task-read permission.
      titleTaskRequest = getTask(taskId, "board");
      void titleTaskRequest
        .then((task) => {
          if (
            isCurrent() &&
            titleVersions.get(taskId) === version &&
            task.projectId === projectId
          )
            patchSyncTaskTitles(queryClient, projectId, taskId, task.title);
        })
        .catch(() => {});
    }
    if (["TASK_CREATED", "TASK_DELETED", "TASK_MOVED"].includes(message.type)) {
      projectReads.fields();
      queryClient.invalidateQueries({
        queryKey: ["integration-sync", projectId],
      });
      queryClient.invalidateQueries({
        queryKey: ["integration-sync-preview", projectId],
      });
    }
    if (message.type === "PROJECT_MOVED") {
      markBoardCacheChanged(queryClient, projectId);
      for (const queryKey of [
        ["projects"],
        ["project", projectId],
        ["tasks", projectId],
        ["task"],
        ["task-relations"],
        ["external-links"],
      ]) {
        queryClient.invalidateQueries({ queryKey });
      }
      return;
    }

    // The list view reads relations per project, and no per-task key
    // reaches that query. Only the events that can change which edges
    // belong to the project qualify: an edit, a label or a comment
    // leaves the edge set alone and would cost every mounted list a
    // refetch. Creating a linked subtask emits a separate relation
    // event even when both writes share a transaction. A status refresh
    // has no edge endpoints and only affects the per-task responses.
    //
    // This sits ahead of the branching below because several of those
    // paths return before reaching invalidateDetails.
    if (
      (message.type === "TASK_RELATION_UPDATED" &&
        (message.sourceTaskId || message.targetTaskId)) ||
      message.type === "TASK_DELETED" ||
      message.type === "TASK_MOVED"
    ) {
      projectReads.hierarchy();
    }

    if (message.type === "TASK_MOVED" && message.taskId) {
      void invalidateTaskRelations(queryClient, message.taskId);
      void queryClient.invalidateQueries({
        queryKey: ["custom-field-values", message.taskId],
      });
    }

    const boardState = queryClient.getQueryState(["tasks", projectId]);
    if (boardState?.fetchStatus === "fetching") {
      if (
        statusTaskId ||
        [
          "TASK_CREATED",
          "TASK_DELETED",
          "TASK_MOVED",
          "TASKS_REORDERED",
        ].includes(message.type)
      ) {
        // Pages can span different snapshots of a child and its parent
        // counts, or skip boundary tasks when membership or order changes.
        requestReconcile();
        markBoardCacheChanged(queryClient, projectId);
        const ids =
          message.type === "TASKS_REORDERED"
            ? Array.isArray(message.tasks)
              ? message.tasks.map((task: { id: string }) => task.id)
              : []
            : message.taskId
              ? [message.taskId]
              : [];
        for (const id of ids) {
          queryClient.invalidateQueries({ queryKey: ["task", id] });
          if (message.type === "TASK_MOVED" || statusTaskId)
            queryClient.invalidateQueries({
              queryKey: ["external-links", id],
            });
        }
        return;
      }
      pendingMessages.set(
        `${message.type}:${message.taskId ?? ""}:${message.sourceTaskId ?? ""}:${message.targetTaskId ?? ""}`,
        message,
      );
      return;
    }
    if (message.type === "TASKS_REORDERED") {
      for (const change of Array.isArray(message.tasks) ? message.tasks : []) {
        queryClient.invalidateQueries({ queryKey: ["task", change.id] });
        taskVersions.set(change.id, (taskVersions.get(change.id) ?? 0) + 1);
        markBoardCacheChanged(queryClient, projectId, change.id);
      }
      const board = queryClient.getQueryData<ProjectWithTasks>([
        "tasks",
        projectId,
      ]);
      if (!board || !Array.isArray(message.tasks)) {
        void queryClient.invalidateQueries({
          queryKey: ["tasks", projectId],
        });
        return;
      }
      const knownTasks = new Set([
        ...board.columns.flatMap((column) =>
          column.tasks.map((task) => task.id),
        ),
        ...board.plannedTasks.map((task) => task.id),
        ...board.archivedTasks.map((task) => task.id),
      ]);
      const destinations = new Map([
        ["planned", 1],
        ["archived", 1],
      ]);
      for (const { slug } of board.columns)
        destinations.set(slug, (destinations.get(slug) ?? 0) + 1);
      if (
        message.tasks.some(
          (change: { id: string; status?: string }) =>
            !knownTasks.has(change.id) ||
            (change.status !== undefined &&
              destinations.get(change.status) !== 1),
        )
      ) {
        markBoardCacheChanged(queryClient, projectId);
        void queryClient.invalidateQueries({
          queryKey: ["tasks", projectId],
        });
        // A slug alone cannot identify one of several matching columns.
        return;
      }
      queryClient.setQueryData(
        ["tasks", projectId],
        applyBoardReorder(board, message.tasks),
      );
      // The reorder supersedes in-flight card reads without supplying their
      // other fields, including parent progress after a status change.
      if (message.tasks.some(({ id }) => refreshingTasks.has(id)))
        reconcileBurst();
      return;
    }
    if (
      message.type === "TASK_UPDATED" ||
      message.type === "TASK_CREATED" ||
      message.type === "TASK_DELETED" ||
      message.type === "TASK_LABEL_UPDATED" ||
      message.type === "TASK_MOVED" ||
      message.type === "TASK_RELATION_UPDATED" ||
      message.type === "COMMENT_UPDATED" ||
      message.type === "PROJECT_UPDATED"
    ) {
      if (
        message.type === "PROJECT_UPDATED" ||
        message.type === "TASK_RELATION_UPDATED" ||
        // Patching an inactive board would clear its pending full refresh.
        (statusTaskId && boardState?.isInvalidated)
      ) {
        markBoardCacheChanged(queryClient, projectId);
        void queryClient.invalidateQueries({
          queryKey: ["tasks", projectId],
        });
      } else if (!message.taskId && message.type !== "COMMENT_UPDATED") {
        markBoardCacheChanged(queryClient, projectId);
        void queryClient.invalidateQueries({
          queryKey: ["tasks", projectId],
        });
      } else if (message.taskId && message.type !== "COMMENT_UPDATED") {
        const taskId = message.taskId;
        const sequence = ++requestSequence;
        const version = (taskVersions.get(taskId) ?? 0) + 1;
        taskVersions.set(taskId, version);
        const boardVersion = markBoardCacheChanged(
          queryClient,
          projectId,
          taskId,
        );
        if (message.type === "TASK_DELETED") {
          queryClient.setQueryData<ProjectWithTasks>(
            ["tasks", projectId],
            (board) =>
              board ? (patchBoardTask(board, taskId) ?? board) : board,
          );
        } else if (!queryClient.getQueryData(["tasks", projectId])) {
          // Calendar, backlog and detail-only views have no board to
          // patch. Their active detail queries are invalidated below.
        } else if (
          refreshingTasks.size >= 4 ||
          refreshingTasks.has(taskId) ||
          isReconcilePending()
        ) {
          reconcileBurst();
        } else {
          refreshingTasks.add(taskId);
          void Promise.all([
            titleTaskRequest ?? getTask(taskId, "board"),
            getLabelsByTask({ taskId }),
            getExternalLinks(taskId),
          ])
            .then(([task, labels, externalLinks]) => {
              if (!isCurrent() || taskVersions.get(taskId) !== version) return;
              const queryKey = ["tasks", projectId];
              if (
                getBoardCacheVersion(queryClient, projectId, taskId) !==
                  boardVersion ||
                (statusTaskId &&
                  (task.projectId !== projectId ||
                    task.id !== statusTaskId ||
                    (task.isSubtask && !task.parentSubtaskCounts)))
              ) {
                void queryClient.invalidateQueries({ queryKey });
                return;
              }
              let staleCounts =
                (parentCountVersions.get(taskId) ?? 0) > sequence;
              if (task.projectId === projectId)
                patchSyncTaskTitles(queryClient, projectId, taskId, task.title);
              const { subtaskCounts, ...taskFields } = task;
              const snapshot =
                queryClient.getQueryState<ProjectWithTasks>(queryKey);
              if (!snapshot?.data) return;
              const updated = patchBoardTask(snapshot.data, taskId, {
                ...taskFields,
                ...(!staleCounts ? { subtaskCounts } : {}),
                labels,
                externalLinks: externalLinks.map((link) => ({
                  ...link,
                  metadata:
                    link.metadata &&
                    typeof link.metadata === "object" &&
                    !Array.isArray(link.metadata)
                      ? link.metadata
                      : null,
                })),
              });
              if (!updated) {
                markBoardCacheChanged(queryClient, projectId);
                void queryClient.invalidateQueries({ queryKey });
                return;
              }
              queryClient.setQueryData(queryKey, updated);
              if (!staleCounts) parentCountVersions.set(taskId, sequence);
              for (const progress of task.parentSubtaskCounts ?? []) {
                if (
                  (parentCountVersions.get(progress.taskId) ?? 0) > sequence
                ) {
                  staleCounts = true;
                  continue;
                }
                parentCountVersions.set(progress.taskId, sequence);
                queryClient.setQueryData<ProjectWithTasks>(
                  ["tasks", projectId],
                  (board) =>
                    board
                      ? (patchBoardTask(board, progress.taskId, {
                          projectId,
                          subtaskCounts: {
                            completed: progress.completed,
                            total: progress.total,
                          },
                        }) ?? board)
                      : board,
                );
              }
              // Every setQueryData clears invalidation. Keep a pending board
              // refresh across unmounts and apply it after the last parent.
              if (staleCounts || snapshot.isInvalidated)
                void queryClient.invalidateQueries({ queryKey });
            })
            .catch(() => {
              if (isCurrent() && taskVersions.get(taskId) === version)
                void queryClient.invalidateQueries({
                  queryKey: ["tasks", projectId],
                });
            })
            .finally(() => refreshingTasks.delete(taskId));
        }
      }

      invalidateDetails(message);
    }
  }

  return { dispatch, invalidateDetails, pendingMessages, projectReads };
}
