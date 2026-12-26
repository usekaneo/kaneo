import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import type { TaskReorder } from "./reorder-tasks";

export function compactReorderSnapshot(
  rows: NonNullable<TaskReorder["expectedTasks"]>,
) {
  // The backend locks the complete status groups and hashes these same tuples.
  const snapshot = rows
    .map(({ id, position, status }) => JSON.stringify([id, position, status]))
    .sort()
    .join("\n");
  return {
    statuses: [...new Set(rows.map(({ status }) => status))],
    count: rows.length,
    sha256: bytesToHex(sha256(utf8ToBytes(snapshot))),
  };
}
