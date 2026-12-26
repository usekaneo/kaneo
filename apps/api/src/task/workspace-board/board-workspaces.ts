import { and, eq, isNull } from "drizzle-orm";
import {
  userTable,
  workspaceTable,
  workspaceUserTable,
} from "../../database/schema";
import { workspaceAccessColumns } from "../../workspace/can-read-workspace";
import { filterReadableWorkspaces } from "../../workspace/filter-readable-workspaces";
import type { TaskReadDatabase } from "../bounded-read";
import type { WORKSPACE_BOARD_SCOPES } from "../schema";

export type WorkspaceBoardScope = (typeof WORKSPACE_BOARD_SCOPES)[number];

// The permissions the route checks for its own workspace.
const BOARD_PERMISSIONS = { project: ["read"], task: ["read"] };

/**
 * The workspaces one board covers, ordered by name. The route has already
 * authorized `workspaceId`; the "all" scope adds every other active workspace
 * the caller is a member of and may read projects and tasks in.
 */
export async function boardWorkspaces(
  db: TaskReadDatabase,
  userId: string,
  workspaceId: string,
  scope: WorkspaceBoardScope,
) {
  const [anchor] = await db
    .select({ id: workspaceTable.id, name: workspaceTable.name })
    .from(workspaceTable)
    .where(eq(workspaceTable.id, workspaceId))
    .limit(1);
  const anchors = anchor ? [anchor] : [];
  if (scope !== "all") return anchors;

  const memberships = await db
    .select({
      id: workspaceTable.id,
      name: workspaceTable.name,
      ...workspaceAccessColumns,
    })
    .from(workspaceTable)
    .innerJoin(
      workspaceUserTable,
      and(
        eq(workspaceUserTable.workspaceId, workspaceTable.id),
        eq(workspaceUserTable.userId, userId),
      ),
    )
    .innerJoin(userTable, eq(userTable.id, workspaceUserTable.userId))
    .where(isNull(workspaceTable.archivedAt));
  const readable = await filterReadableWorkspaces(
    memberships,
    BOARD_PERMISSIONS,
    db,
  );

  const byId = new Map(anchors.map((item) => [item.id, item]));
  for (const { id, name } of readable) byId.set(id, { id, name });
  return [...byId.values()].sort(
    (left, right) =>
      left.name.localeCompare(right.name, undefined, {
        sensitivity: "base",
      }) || left.id.localeCompare(right.id),
  );
}
