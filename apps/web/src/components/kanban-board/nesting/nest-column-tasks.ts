import type Task from "@/types/task";

export type CardRow = {
  task: Task;
  depth: number;
  /** The card this one is nested under. */
  parentId: string | null;
  /** Every card nested below this one, shown or not. */
  nestedCount: number;
  isExpanded: boolean;
};

type NestOptions = {
  isExpanded?: (taskId: string) => boolean;
  /** Cards that travel with the dragged parent. */
  hiddenIds?: ReadonlySet<string>;
  /** Keep this card mounted even inside a collapsed parent. */
  activeTaskId?: string | null;
};

const always = () => true;
const NONE: ReadonlySet<string> = new Set();

/**
 * Order a column's cards so each subtask follows its parent. A subtask nests
 * only under a parent shown in the same column. Without one it keeps its own
 * card, so every task of the column has exactly one place.
 */
export function nestColumnTasks(
  tasks: readonly Task[],
  {
    isExpanded = always,
    hiddenIds = NONE,
    activeTaskId = null,
  }: NestOptions = {},
): CardRow[] {
  const shown = hiddenIds.size
    ? tasks.filter((task) => !hiddenIds.has(task.id))
    : tasks;
  const ids = new Set(shown.map((task) => task.id));
  const parentOf = new Map<string, string>();
  const childrenOf = new Map<string, Task[]>();
  for (const task of shown) {
    const parentId = task.subtaskParents?.find(
      ({ id }) => id !== task.id && ids.has(id),
    )?.id;
    if (parentId === undefined) continue;
    parentOf.set(task.id, parentId);
    const siblings = childrenOf.get(parentId);
    if (siblings) siblings.push(task);
    else childrenOf.set(parentId, [task]);
  }

  const revealed = new Set<string>();
  for (
    let id = activeTaskId ? parentOf.get(activeTaskId) : undefined;
    id !== undefined && !revealed.has(id);
    id = parentOf.get(id)
  )
    revealed.add(id);

  const rows: CardRow[] = [];
  const placed = new Set<string>();
  const place = (
    task: Task,
    depth: number,
    parentId: string | null,
    isVisible: boolean,
  ): number => {
    placed.add(task.id);
    const row: CardRow = {
      task,
      depth,
      parentId,
      nestedCount: 0,
      isExpanded: revealed.has(task.id) || isExpanded(task.id),
    };
    if (isVisible) rows.push(row);
    for (const child of childrenOf.get(task.id) ?? []) {
      if (placed.has(child.id)) continue;
      row.nestedCount +=
        1 + place(child, depth + 1, task.id, isVisible && row.isExpanded);
    }
    return row.nestedCount;
  };
  for (const task of shown)
    if (!parentOf.has(task.id)) place(task, 0, null, true);
  // Old relations can form a cycle, which leaves its cards without a root.
  for (const task of shown)
    if (!placed.has(task.id)) place(task, 0, null, true);
  return rows;
}
