import { createHash } from "node:crypto";
import type { z } from "zod";
import type { reorderTasksBody } from "../schema";

export type ReorderSnapshot = NonNullable<
  z.infer<typeof reorderTasksBody>["expectedTasks"]
>;
type Row = Extract<ReorderSnapshot, unknown[]>[number];

export function matchesReorderSnapshot(rows: Row[], expected: ReorderSnapshot) {
  if (Array.isArray(expected)) {
    const byId = new Map(expected.map((task) => [task.id, task]));
    return (
      byId.size === expected.length &&
      rows.length === expected.length &&
      rows.every(({ id, status, position }) => {
        const old = byId.get(id);
        return old?.status === status && old.position === position;
      })
    );
  }
  if (rows.length !== expected.count) return false;
  // Match the browser's ordering regardless of database collation.
  const snapshot = rows
    .map(({ id, position, status }) => JSON.stringify([id, position, status]))
    .sort()
    .join("\n");
  return (
    createHash("sha256").update(snapshot).digest("hex") === expected.sha256
  );
}
