import { produce } from "immer";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";

type Bucket = {
  slug: string;
  columnId?: string | null;
  tasks: Task[];
  copy?: Task[];
  needsSort?: boolean;
};

function uniqueColumns<T extends { slug: string }>(columns: T[]) {
  const index = new Map<string, T | null>();
  for (const column of columns)
    index.set(column.slug, index.has(column.slug) ? null : column);
  return index;
}

function movedCard(task: Task, position: number | null, destination?: Bucket) {
  return produce(task, (card) => {
    card.position = position;
    if (destination) {
      card.status = destination.slug;
      card.columnId = destination.columnId ?? null;
    }
  });
}

export function applyBoardReorder(
  project: ProjectWithTasks,
  tasks: Array<{ id: string; position: number | null; status?: string }>,
  previousOrder?: ReadonlyMap<string, number>,
): ProjectWithTasks {
  const changes = new Map(tasks.map((task) => [task.id, task]));
  const planned = { slug: "planned", tasks: project.plannedTasks };
  const archived = { slug: "archived", tasks: project.archivedTasks };
  const buckets: Bucket[] = [
    ...project.columns.map(({ slug, columnId, tasks }) => ({
      slug,
      columnId,
      tasks,
    })),
    planned,
    archived,
  ];
  const destinations = uniqueColumns(buckets);

  // Scan the originals so reads don't draft every card. Appended cards
  // aren't visited again, and reverse traversal preserves the order of ties.
  for (const bucket of buckets) {
    for (let index = bucket.tasks.length - 1; index >= 0; index--) {
      const task = bucket.tasks[index];
      const change = changes.get(task.id);
      if (!change) continue;
      // An unchanged status already has an exact bucket. A status change
      // without a unique destination must wait for the refreshed board.
      const destination =
        change.status && change.status !== bucket.slug
          ? destinations.get(change.status)
          : bucket;
      if (!destination) continue;
      const target = (destination.copy ??= destination.tasks.slice());
      destination.needsSort = true;
      if (destination === bucket) {
        target[index] = movedCard(task, change.position);
      } else {
        const source = (bucket.copy ??= bucket.tasks.slice());
        source.splice(index, 1);
        target.push(movedCard(task, change.position, destination));
      }
    }
  }

  let next: ProjectWithTasks | undefined;
  for (const [index, bucket] of buckets.entries()) {
    const { copy } = bucket;
    if (!copy) continue;
    if (bucket.needsSort)
      copy.sort(
        (a, b) =>
          (a.position ?? Infinity) - (b.position ?? Infinity) ||
          (previousOrder?.get(a.id) ?? Infinity) -
            (previousOrder?.get(b.id) ?? Infinity) ||
          0,
      );
    if (
      copy.length === bucket.tasks.length &&
      copy.every((task, i) => task === bucket.tasks[i])
    )
      continue;
    next ??= { ...project };
    if (bucket === planned) next.plannedTasks = copy;
    else if (bucket === archived) next.archivedTasks = copy;
    else {
      if (next.columns === project.columns)
        next.columns = project.columns.slice();
      next.columns[index] = { ...project.columns[index], tasks: copy };
    }
  }
  return next ?? project;
}

export function rollbackBoardReorder(
  current: ProjectWithTasks,
  previous: ProjectWithTasks,
  tasks: Array<{ id: string; position: number; status?: string }>,
) {
  const changedIds = new Set(tasks.map((task) => task.id));
  const taskLists = (board: ProjectWithTasks) => [
    ...board.columns.map((column) => column.tasks),
    board.plannedTasks,
    board.archivedTasks,
  ];
  function indexChanges(lists: Task[][]) {
    const matching = new Map<string, Task>();
    for (const list of lists) {
      for (const task of list) {
        if (changedIds.has(task.id)) matching.set(task.id, task);
      }
    }
    return matching;
  }
  const previousLists = taskLists(previous);
  const prior = indexChanges(previousLists);
  const cards = indexChanges(taskLists(current));
  const before = uniqueColumns(previous.columns);
  const after = uniqueColumns(current.columns);
  const unchanged = (status: string | undefined) => {
    if (!status || status === "planned" || status === "archived") return true;
    const source = before.get(status);
    const target = after.get(status);
    return source && target && source.columnId === target.columnId;
  };
  if (
    !tasks.every(
      (change) =>
        unchanged(prior.get(change.id)?.status) &&
        unchanged(change.status) &&
        cards.get(change.id)?.position === change.position &&
        cards.get(change.id)?.status ===
          (change.status ?? prior.get(change.id)?.status),
    )
  )
    return null;

  // Only build the full tie order once we know the move can be rolled back.
  const previousOrder = new Map<string, number>();
  for (const list of previousLists) {
    for (const { id } of list) {
      if (!previousOrder.has(id)) previousOrder.set(id, previousOrder.size);
    }
  }
  return applyBoardReorder(
    current,
    tasks.flatMap((change) => {
      const task = prior.get(change.id);
      return task
        ? [
            {
              id: task.id,
              position: task.position ?? null,
              status: task.status,
            },
          ]
        : [];
    }),
    previousOrder,
  );
}
