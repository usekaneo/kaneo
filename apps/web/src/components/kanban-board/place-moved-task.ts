import { MAX_REORDER_TASKS } from "@/lib/task-reorder-limits";

type Positioned = { position?: number | null };

const SPACING = 1024;
const MAX_SHIFT = 4;
// Match the API's reorder limit and leave room for PostgreSQL's next integer.
const MAX_TASK_POSITION = 2_147_483_646;

function costAfter(tasks: Positioned[], index: number) {
  let floor = (tasks[index - 1]?.position ?? -1) + 1;
  let cost = 0;
  for (let i = index + 1; i < tasks.length; i++) {
    if ((tasks[i].position ?? -1) > floor) break;
    floor += 1;
    cost += 1;
  }
  return cost;
}

function costBefore(tasks: Positioned[], index: number) {
  let ceiling = (tasks[index + 1].position as number) - 1;
  if (ceiling < 0) return Number.POSITIVE_INFINITY;
  let cost = 0;
  for (let i = index - 1; i >= 0; i--) {
    const position = tasks[i].position;
    if (position != null && position < ceiling) break;
    ceiling -= 1;
    if (ceiling < 0) return Number.POSITIVE_INFINITY;
    cost += 1;
  }
  return cost;
}

function shiftBefore(tasks: Positioned[], index: number) {
  let ceiling = (tasks[index + 1].position as number) - 1;
  tasks[index].position = ceiling;
  for (let i = index - 1; i >= 0; i--) {
    const position = tasks[i].position;
    if (position != null && position < ceiling) break;
    ceiling -= 1;
    tasks[i].position = ceiling;
  }
}

function shiftAfter(tasks: Positioned[], index: number) {
  let floor = (tasks[index - 1]?.position ?? -1) + 1;
  tasks[index].position = floor;
  for (let i = index + 1; i < tasks.length; i++) {
    if ((tasks[i].position ?? -1) > floor) break;
    floor += 1;
    tasks[i].position = floor;
  }
}

function placeInGap(
  tasks: Positioned[],
  index: number,
): [firstChanged: number, lastChanged: number] {
  const low = tasks[index - 1]?.position ?? -1;
  const next = tasks[index + 1]?.position;
  if (next == null) {
    tasks[index].position = low + 1;
    return [index, index];
  }
  if (next - low > 1) {
    tasks[index].position = Math.floor((low + next) / 2);
    return [index, index];
  }
  const before = costBefore(tasks, index);
  const after = costAfter(tasks, index);
  // Spacing out a large column could exceed the atomic write limit.
  if (
    Math.min(before, after) <= MAX_SHIFT ||
    tasks.length > MAX_REORDER_TASKS
  ) {
    if (before < after) {
      shiftBefore(tasks, index);
      return [index - before, index];
    }
    shiftAfter(tasks, index);
    return [index, index + after];
  }
  tasks.forEach((task, position) => {
    task.position = (position + 1) * SPACING;
  });
  return [0, tasks.length - 1];
}

export function placeMovedTask(
  tasks: Positioned[],
  index: number,
  appendOnly = false,
) {
  let firstChanged = 0;
  let lastChanged = tasks.length - 1;
  if (appendOnly) {
    // An automatically sorted board may not be in manual position order.
    let last = -1;
    for (let i = 0; i < index; i++)
      last = Math.max(last, tasks[i].position ?? -1);
    tasks[index].position = last + 1;
  } else {
    [firstChanged, lastChanged] = placeInGap(tasks, index);
  }

  // Only the drop and shifted neighbours need writable positions. Existing
  // ties and trailing nulls can stay in place if manual order is preserved.
  if (
    tasks.some(
      ({ position }, i) =>
        (i >= firstChanged &&
          i <= lastChanged &&
          (position == null || position < 0 || position > MAX_TASK_POSITION)) ||
        (!appendOnly &&
          i > 0 &&
          (position ?? Infinity) < (tasks[i - 1].position ?? Infinity)),
    )
  ) {
    if (appendOnly) {
      // PostgreSQL sorts missing positions last. Append after those cards too.
      const [moved] = tasks.splice(index, 1);
      tasks.sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));
      tasks.push(moved);
    }
    tasks.forEach((task, position) => {
      task.position = position;
    });
  }
}
