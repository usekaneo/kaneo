export type TaskAssignee = {
  readonly id: string;
  readonly name: string | null;
};

/** Everyone assigned, also from a server that only sends the first person. */
export function taskAssignees(task: {
  readonly assignees?: ReadonlyArray<TaskAssignee>;
  readonly assigneeId: string | null;
  readonly assigneeName: string | null;
}): ReadonlyArray<TaskAssignee> {
  if (task.assignees) {
    return task.assignees.map(({ id, name }) => ({ id, name }));
  }
  return task.assigneeId
    ? [{ id: task.assigneeId, name: task.assigneeName }]
    : [];
}

export function assigneeNames(assignees: ReadonlyArray<TaskAssignee>): string {
  return assignees.map(({ id, name }) => name ?? id).join(", ");
}
