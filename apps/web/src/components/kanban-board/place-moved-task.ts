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

function placeInGap(tasks: Positioned[], index: number) {
  const low = tasks[index - 1]?.position ?? -1;
  const next = tasks[index + 1]?.position;
  if (next == null) {
    tasks[index].position = low + 1;
    return;
  }
  if (next - low > 1) {
    tasks[index].position = Math.floor((low + next) / 2);
    return;
  }
  const before = costBefore(tasks, index);
  const after = costAfter(tasks, index);
  // Spacing out a large column could exceed the atomic write limit.
  if (
    Math.min(before, after) <= MAX_SHIFT ||
    tasks.length > MAX_REORDER_TASKS
  ) {
    if (before < after) shiftBefore(tasks, index);
    else shiftAfter(tasks, index);
    return;
  }
  tasks.forEach((task, position) => {
    task.position = (position + 1) * SPACING;
  });
}

export function placeMovedTask(
  tasks: Positioned[],
  index: number,
  appendOnly = false,
) {
  if (appendOnly) {
    // An automatically sorted board may not be in manual position order.
    let last = -1;
    for (let i = 0; i < index; i++)
      last = Math.max(last, tasks[i].position ?? -1);
    tasks[index].position = last + 1;
  } else {
    placeInGap(tasks, index);
  }

  // A legacy position can overflow the drop itself or a shifted neighbour.
  if (
    tasks.some(
      ({ position }, i) =>
        position == null ||
        position < 0 ||
        position > MAX_TASK_POSITION ||
        (!appendOnly &&
          i > 0 &&
          position <= (tasks[i - 1].position ?? Infinity)),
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
