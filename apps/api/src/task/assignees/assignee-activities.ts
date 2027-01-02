import type { activityTable } from "../../database/schema";
import type { TaskAssignee } from "./load-task-assignees";

type Assignees = readonly Pick<TaskAssignee, "id" | "name">[];

export function assigneeDiff<T extends { id: string }>(
  before: readonly T[],
  after: readonly T[],
) {
  const beforeIds = new Set(before.map(({ id }) => id));
  const afterIds = new Set(after.map(({ id }) => id));
  return {
    added: after.filter(({ id }) => !beforeIds.has(id)),
    removed: before.filter(({ id }) => !afterIds.has(id)),
  };
}

export function unassignedActivity(
  taskId: string,
  actorId: string | null,
  assignee: Pick<TaskAssignee, "id" | "name">,
): typeof activityTable.$inferInsert {
  return {
    taskId,
    type: "unassigned",
    userId: actorId,
    content: null,
    eventData: { oldAssigneeId: assignee.id, oldAssignee: assignee.name },
  };
}

/** One entry per person removed from or added to the task. */
export function assigneeActivities(
  taskId: string,
  actorId: string | null,
  before: Assignees,
  after: Assignees,
): (typeof activityTable.$inferInsert)[] {
  const { added, removed } = assigneeDiff(before, after);
  return [
    ...removed.map((person) => unassignedActivity(taskId, actorId, person)),
    ...added.map((person) => ({
      taskId,
      type: "assignee_changed",
      userId: actorId,
      content: null,
      eventData: {
        newAssigneeId: person.id,
        newAssignee: person.name,
        isSelfAssigned: actorId === person.id,
      },
    })),
  ];
}
