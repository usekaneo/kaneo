import { applyBoardReorder } from "@/components/kanban-board/apply-reorder";
import { placeMovedTask } from "@/components/kanban-board/place-moved-task";
import type { ProjectWithTasks } from "@/types/project";

// Match the API's reorder limit and leave room for PostgreSQL's next integer.
const MAX_TASK_POSITION = 2_147_483_646;

export function moveBacklogTask(
  project: ProjectWithTasks,
  activeId: string,
  overId: string,
) {
  if (activeId === overId) return null;
  const sections = [
    { status: "planned", tasks: project.plannedTasks },
    { status: "archived", tasks: project.archivedTasks },
  ];
  const source = sections.find(({ tasks }) =>
    tasks.some((task) => task.id === activeId),
  );
  const destination = sections.find(
    ({ status, tasks }) =>
      status === overId || tasks.some((task) => task.id === overId),
  );
  if (!source || !destination) return null;

  const sourceIndex = source.tasks.findIndex((task) => task.id === activeId);
  const oldPositions = new Map(
    destination.tasks.map(({ id, position }) => [id, position]),
  );
  const ordered = destination.tasks
    .filter((task) => task.id !== activeId)
    .map(({ id, position }) => ({ id, position }));
  const targetIndex =
    source === destination && overId !== destination.status
      ? ordered.findIndex((task) => task.id === overId)
      : ordered.length;
  const index =
    source === destination &&
    overId !== destination.status &&
    sourceIndex <= targetIndex
      ? targetIndex + 1
      : targetIndex;
  ordered.splice(index, 0, {
    id: activeId,
    position: source.tasks[sourceIndex].position,
  });
  placeMovedTask(ordered, index);
  // Imported boards can have missing, tied, or already exhausted positions.
  // Normalize the destination if its intended order cannot be expressed as is.
  if (
    ordered.some(
      ({ position }, index) =>
        position == null ||
        position < 0 ||
        position > MAX_TASK_POSITION ||
        (index > 0 && position <= (ordered[index - 1].position ?? Infinity)),
    )
  ) {
    ordered.forEach((task, position) => {
      task.position = position;
    });
  }

  const tasks = ordered.flatMap(({ id, position }) => {
    if (id === activeId && source !== destination)
      return [{ id, position: position ?? 0, status: destination.status }];
    return position === oldPositions.get(id)
      ? []
      : [{ id, position: position ?? 0 }];
  });
  if (!tasks.length) return null;

  const expectedTasks = sections
    .filter((section) => section === source || section === destination)
    .flatMap(({ tasks }) =>
      tasks.map(({ id, position, status }) => ({
        id,
        position: position ?? null,
        status,
      })),
    );

  return { tasks, expectedTasks, project: applyBoardReorder(project, tasks) };
}
