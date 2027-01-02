import { and, eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type db from "../../database";
import {
  userTable,
  workspaceRoleTable,
  workspaceTable,
  workspaceUserTable,
} from "../../database/schema";
import { hasInstanceAdminRole } from "../../utils/instance-admin-role";
import { rolesAllow } from "../../utils/role-permissions";
import { splitRoles } from "../../utils/split-roles";
import { workspaceArchivedError } from "../../workspace/archive/workspace-archived-error";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Route middleware checks API key scope. Hold the member lock used by
// lockAccessChange before checking project grants or locking tasks.
export async function lockTaskUpdateAccess(
  tx: Transaction,
  workspaceId: string,
  userId: string,
  action: "read" | "update" = "update",
) {
  const [workspace] = await tx
    .select({ archivedAt: workspaceTable.archivedAt })
    .from(workspaceTable)
    .where(eq(workspaceTable.id, workspaceId))
    .for("share");
  if (!workspace)
    throw new HTTPException(404, { message: "Workspace not found" });
  if (workspace.archivedAt) throw workspaceArchivedError();

  const [user] = await tx
    .select({ role: userTable.role })
    .from(userTable)
    .where(eq(userTable.id, userId))
    .for("share");
  if (hasInstanceAdminRole(user?.role)) return;

  const [member] = await tx
    .select({ role: workspaceUserTable.role })
    .from(workspaceUserTable)
    .where(
      and(
        eq(workspaceUserTable.workspaceId, workspaceId),
        eq(workspaceUserTable.userId, userId),
      ),
    )
    .for("share");
  const roles = splitRoles(member?.role);
  const stored = roles.length
    ? await tx
        .select({
          role: workspaceRoleTable.role,
          permission: workspaceRoleTable.permission,
        })
        .from(workspaceRoleTable)
        .where(
          and(
            eq(workspaceRoleTable.workspaceId, workspaceId),
            inArray(workspaceRoleTable.role, roles),
          ),
        )
        .for("share")
    : [];
  if (!rolesAllow(roles, stored, { task: [action] })) {
    throw new HTTPException(403, { message: "Insufficient permissions" });
  }
}
