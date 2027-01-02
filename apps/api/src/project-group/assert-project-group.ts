import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type db from "../database";
import { projectGroupTable } from "../database/schema";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// A project may only join a group from its own workspace. `null` clears the
// assignment, and `undefined` leaves it untouched.
export async function assertProjectGroupInWorkspace(
  tx: Transaction,
  workspaceId: string,
  groupId: string | null | undefined,
) {
  if (groupId === null || groupId === undefined) return;

  const [group] = await tx
    .select({ id: projectGroupTable.id })
    .from(projectGroupTable)
    .where(
      and(
        eq(projectGroupTable.id, groupId),
        eq(projectGroupTable.workspaceId, workspaceId),
      ),
    )
    .limit(1);

  if (!group) {
    throw new HTTPException(400, {
      message: "Project group not found in this workspace",
    });
  }
}
