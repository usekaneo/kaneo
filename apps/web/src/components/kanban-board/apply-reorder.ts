import { produce } from "immer";
import type { ProjectWithTasks } from "@/types/project";

function uniqueColumns<T extends { slug: string }>(columns: T[]) {
  const index = new Map<string, T | null>();
  for (const column of columns)
    index.set(column.slug, index.has(column.slug) ? null : column);
  return index;
}

export function applyBoardReorder(
  project: ProjectWithTasks,
  tasks: Array<{ id: string; position: number | null; status?: string }>,
  previousOrder?: ReadonlyMap<string, number>,
): ProjectWithTasks {
  const changes = new Map(tasks.map((task) => [task.id, task]));
  return produce(project, (draft) => {
    const buckets = [
      ...draft.columns.map((column) => ({
        slug: column.slug,
        columnId: column.columnId ?? null,
        tasks: column.tasks,
      })),
      { slug: "planned", columnId: null, tasks: draft.plannedTasks },
      { slug: "archived", columnId: null, tasks: draft.archivedTasks },
    ];
    const destinations = uniqueColumns(buckets);
    const changedBuckets = new Set<(typeof buckets)[number]>();
    const moved: Array<{
      task: (typeof draft.columns)[number]["tasks"][number];
      destination: (typeof buckets)[number];
    }> = [];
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
        task.position = change.position;
        changedBuckets.add(destination);
        if (destination !== bucket) {
          task.status = destination.slug;
          task.columnId = destination.columnId;
          bucket.tasks.splice(index, 1);
          moved.push({ task, destination });
        }
      }
    }
    for (const { task, destination } of moved) destination.tasks.push(task);
    for (const bucket of buckets) {
      if (!changedBuckets.has(bucket)) continue;
      bucket.tasks.sort(
        (a, b) =>
          (a.position ?? Infinity) - (b.position ?? Infinity) ||
          (previousOrder?.get(a.id) ?? Infinity) -
            (previousOrder?.get(b.id) ?? Infinity) ||
          0,
      );
    }
  });
}

export function rollbackBoardReorder(
  current: ProjectWithTasks,
  previous: ProjectWithTasks,
  tasks: Array<{ id: string; position: number; status?: string }>,
) {
  const indexTasks = (board: ProjectWithTasks) =>
    new Map(
      [
        ...board.columns.flatMap((column) => column.tasks),
        ...board.plannedTasks,
        ...board.archivedTasks,
      ].map((task) => [task.id, task]),
    );
  const prior = indexTasks(previous);
  const cards = indexTasks(current);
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
  const previousOrder = new Map(
    [...prior.keys()].map((id, index) => [id, index]),
  );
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
