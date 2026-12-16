import { produce } from "immer";
import type { QuickAssigneeMember } from "@/components/project/task-filters/quick-assignee-bar";
import type { ProjectWithTasks } from "@/types/project";
import { placeMovedTask } from "../place-moved-task";

type MoveSwimlaneTaskInput = {
  project: ProjectWithTasks;
  activeId: string;
  targetColumnId: string;
  targetUserId: string;
  overTaskId?: string;
  members: QuickAssigneeMember[];
  appendOnly?: boolean;
};

export function moveSwimlaneTask({
  project,
  activeId,
  targetColumnId,
  targetUserId,
  overTaskId,
  members,
  appendOnly = false,
}: MoveSwimlaneTaskInput) {
  const sourceColumn = project.columns.find((column) =>
    column.tasks.some((task) => task.id === activeId),
  );
  const destinationColumn = project.columns.find(
    (column) => column.id === targetColumnId,
  );
  if (!sourceColumn || !destinationColumn) return null;

  const activeTask = sourceColumn.tasks.find((task) => task.id === activeId);
  if (!activeTask) return null;

  const currentUserId = activeTask.userId ?? "";
  const assigneeChanged = currentUserId !== targetUserId;

  if (
    !assigneeChanged &&
    sourceColumn.id === destinationColumn.id &&
    (appendOnly || activeId === overTaskId)
  ) {
    return null;
  }

  const targetMember = targetUserId
    ? members.find((member) => member.userId === targetUserId)
    : undefined;

  const next = produce(project, (draft) => {
    const from = draft.columns.find((col) => col.id === sourceColumn.id);
    const to = draft.columns.find((col) => col.id === destinationColumn.id);
    if (!from || !to) return;

    const sourceIndex = from.tasks.findIndex((task) => task.id === activeId);
    if (sourceIndex === -1) return;
    const [task] = from.tasks.splice(sourceIndex, 1);

    task.status = to.slug;
    if (assigneeChanged) {
      const normalized = targetUserId || null;
      task.userId = normalized;
      task.assigneeId = normalized;
      task.assigneeName = normalized
        ? (targetMember?.user?.name ?? null)
        : null;
      task.assigneeImage = normalized
        ? (targetMember?.user?.image ?? null)
        : null;
    }

    if (appendOnly) {
      task.position =
        Math.max(-1, ...to.tasks.map((item) => item.position ?? -1)) + 1;
      to.tasks.push(task);
      return;
    }

    const foundIndex = overTaskId
      ? to.tasks.findIndex((item) => item.id === overTaskId)
      : -1;
    let index = to.tasks.length;
    if (foundIndex !== -1) {
      index =
        from.id !== to.id || sourceIndex <= foundIndex
          ? foundIndex + 1
          : foundIndex;
    }

    to.tasks.splice(index, 0, task);
    placeMovedTask(to.tasks, index);
  });

  const previous = new Map(
    project.columns
      .flatMap((column) => column.tasks)
      .map((task) => [task.id, task]),
  );

  const tasks = next.columns
    .flatMap((column) => column.tasks)
    .filter((task) => {
      const old = previous.get(task.id);
      return old?.position !== task.position || old.status !== task.status;
    })
    .map((task) => ({
      id: task.id,
      position: task.position ?? 0,
      ...(previous.get(task.id)?.status !== task.status
        ? { status: task.status }
        : {}),
    }));

  const expectedTasks = project.columns
    .filter(
      (column) =>
        column.id === sourceColumn.id || column.id === destinationColumn.id,
    )
    .flatMap((column) =>
      column.tasks.map((task) => ({
        id: task.id,
        position: task.position ?? null,
        status: task.status,
      })),
    );

  return {
    project: next,
    tasks,
    expectedTasks,
    assigneeChanged,
    nextUserId: targetUserId,
    movedTask: activeTask,
  };
}
