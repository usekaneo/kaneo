import { Effect } from "effect";
import { removeTaskAssignee, updateTaskAssignee } from "../api/task-actions.js";
import { taskAssignees } from "./task-assignees.js";

/** Leaves the given person as the only assignee, or nobody. */
export const replaceAssignee = Effect.fn("tasks.replaceAssignee")(function* (
  task: { readonly id: string } & Parameters<typeof taskAssignees>[0],
  userId: string | null,
) {
  yield* updateTaskAssignee(task.id, userId);
  // The server keeps the others when it gets the first assignee again.
  if (userId === null || userId !== task.assigneeId) return;
  for (const { id } of taskAssignees(task)) {
    if (id !== userId) yield* removeTaskAssignee(task.id, id);
  }
});
