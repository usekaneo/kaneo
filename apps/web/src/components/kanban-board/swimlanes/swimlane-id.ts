import { UNASSIGNED_ASSIGNEE_ID } from "@/lib/task-filters/unassigned-assignee";

const SWIMLANE_PREFIX = "swimlane::";

export function swimlaneCellId(laneId: string, columnId: string): string {
  return `${SWIMLANE_PREFIX}${laneId}::${columnId}`;
}

export function parseSwimlaneCellId(
  id: string,
): { laneId: string; columnId: string } | null {
  if (!id.startsWith(SWIMLANE_PREFIX)) return null;
  const rest = id.slice(SWIMLANE_PREFIX.length);
  const separatorIndex = rest.indexOf("::");
  if (separatorIndex === -1) return null;
  const laneId = rest.slice(0, separatorIndex);
  const columnId = rest.slice(separatorIndex + 2);
  if (!laneId || !columnId) return null;
  return { laneId, columnId };
}

export function laneIdToAssigneeId(laneId: string): string {
  return laneId === UNASSIGNED_ASSIGNEE_ID ? "" : laneId;
}
