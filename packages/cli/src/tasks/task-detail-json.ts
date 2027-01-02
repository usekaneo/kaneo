import type { TaskRecurrence } from "../api/schemas.js";
import { type DueDate, dueDateFields } from "./due-date.js";
import { type TaskAssignee, taskAssignees } from "./task-assignees.js";
import type { ResolvedTask } from "./resolve-task.js";

export type TaskDetailJson = DueDate & {
  readonly id: string;
  readonly ticketId: string | null;
  readonly number: number | null;
  readonly title: string;
  readonly description: string | null;
  readonly status: string;
  readonly statusName: string;
  readonly priority: string;
  /** The first of `assignees`. */
  readonly assignee: TaskAssignee | null;
  readonly assignees: ReadonlyArray<TaskAssignee>;
  readonly startDate: string | null;
  readonly recurrence: TaskRecurrence | null;
  readonly createdAt: string;
  readonly projectId: string;
  readonly projectKey: string;
  readonly projectName: string;
  readonly workspaceId: string;
  readonly url: string;
};

export function toTaskDetailJson(resolved: ResolvedTask): TaskDetailJson {
  const { task, project } = resolved;
  const column = resolved.columns.find(
    (candidate) => candidate.slug === task.status,
  );
  const assignees = taskAssignees(task);
  return {
    id: task.id,
    ticketId: resolved.ticketId,
    number: task.number,
    title: task.title,
    description: task.description,
    status: task.status,
    statusName: column?.name ?? task.status,
    priority: task.priority,
    assignee: assignees[0] ?? null,
    assignees,
    ...dueDateFields(task),
    startDate: task.startDate,
    recurrence: task.recurrence ?? null,
    createdAt: task.createdAt,
    projectId: task.projectId,
    projectKey: project.slug.toUpperCase(),
    projectName: project.name,
    workspaceId: resolved.workspaceId,
    url: resolved.url,
  };
}
