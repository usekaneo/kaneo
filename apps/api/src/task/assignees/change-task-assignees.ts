import { inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { userTable } from "../../database/schema";
import type { DbOrTx } from "../../project-access/db-or-tx";
import { assertAssignableUser } from "../../utils/assert-assignable-user";
import { loadTaskAssignees, type TaskAssignee } from "./load-task-assignees";
import { type AssigneeChange, nextAssigneeIds } from "./next-assignee-ids";
import { MAX_ASSIGNEES } from "./schema";
import { writeTaskAssignees } from "./write-task-assignees";

export type AssigneesBeforeAfter = {
  before: TaskAssignee[];
  after: TaskAssignee[];
  /** Set when the change was saved. */
  updatedAt?: Date;
};

/**
 * Applies one change to every task and checks that each newly assigned person
 * may work on it. The caller must hold the row locks of the tasks.
 */
export async function changeTaskAssignees(
  tx: DbOrTx,
  tasks: readonly { id: string; projectId: string }[],
  workspaceId: string,
  change: AssigneeChange,
): Promise<Map<string, AssigneesBeforeAfter>> {
  const current = await loadTaskAssignees(
    tx,
    tasks.map((task) => task.id),
  );
  const people = new Map<string, TaskAssignee>();
  const nextIds = new Map<string, string[]>();
  const addedProjects = new Map<string, Set<string>>();

  for (const task of tasks) {
    const before = current.get(task.id) ?? [];
    for (const person of before) people.set(person.id, person);
    const beforeIds = before.map((person) => person.id);
    const ids = nextAssigneeIds(beforeIds, change);
    if (ids.length > MAX_ASSIGNEES && ids.length > before.length)
      throw new HTTPException(400, {
        message: `A task can have at most ${MAX_ASSIGNEES} assignees`,
      });
    nextIds.set(task.id, ids);
    for (const id of ids) {
      if (beforeIds.includes(id)) continue;
      const projects = addedProjects.get(id) ?? new Set();
      addedProjects.set(id, projects.add(task.projectId));
    }
  }

  for (const [userId, projectIds] of addedProjects)
    await assertAssignableUser(userId, workspaceId, [...projectIds], tx);

  const unknownIds = [...addedProjects.keys()].filter((id) => !people.has(id));
  if (unknownIds.length > 0) {
    const added = await tx
      .select({
        id: userTable.id,
        name: userTable.name,
        image: userTable.image,
      })
      .from(userTable)
      .where(inArray(userTable.id, unknownIds));
    for (const person of added) people.set(person.id, person);
  }

  const result = new Map<string, AssigneesBeforeAfter>();
  const writes = new Map<string, string[]>();
  for (const [taskId, ids] of nextIds) {
    const before = current.get(taskId) ?? [];
    const after = ids.flatMap((id) => people.get(id) ?? []);
    result.set(taskId, { before, after });
    if (before.map((person) => person.id).join() !== ids.join())
      writes.set(taskId, ids);
  }
  const updatedAt = await writeTaskAssignees(tx, writes);
  for (const taskId of writes.keys()) {
    const change = result.get(taskId);
    if (change) change.updatedAt = updatedAt;
  }
  return result;
}
