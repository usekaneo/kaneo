import { differenceInCalendarDays } from "date-fns";
import type { AssignedTask } from "./assigned-tasks";

const DUE_BUCKETS = [
  "overdue",
  "today",
  "thisWeek",
  "later",
  "noDueDate",
] as const;

type DueBucket = (typeof DUE_BUCKETS)[number];

export type AssignedTaskGroup = {
  id: string;
  bucket?: DueBucket;
  title?: string;
  tasks: AssignedTask[];
};

function getDueBucket(dueDate: string | null, now: Date): DueBucket {
  if (!dueDate) return "noDueDate";
  const days = differenceInCalendarDays(new Date(dueDate), now);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= 7) return "thisWeek";
  return "later";
}

export function groupByDueDate(tasks: AssignedTask[]): AssignedTaskGroup[] {
  const now = new Date();
  const groups = new Map<DueBucket, AssignedTaskGroup>(
    DUE_BUCKETS.map((bucket) => [bucket, { id: bucket, bucket, tasks: [] }]),
  );
  for (const task of tasks) {
    groups.get(getDueBucket(task.dueDate, now))?.tasks.push(task);
  }
  return [...groups.values()].filter((group) => group.tasks.length);
}

export function groupByProject(tasks: AssignedTask[]): AssignedTaskGroup[] {
  const groups = new Map<string, AssignedTaskGroup>();
  for (const task of tasks) {
    const group = groups.get(task.projectId) ?? {
      id: task.projectId,
      title: task.projectName,
      tasks: [],
    };
    group.tasks.push(task);
    groups.set(task.projectId, group);
  }
  return [...groups.values()];
}
