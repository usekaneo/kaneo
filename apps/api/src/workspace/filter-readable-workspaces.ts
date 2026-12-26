import { and, inArray } from "drizzle-orm";
import db from "../database";
import { workspaceRoleTable } from "../database/schema";
import type {
  PermissionMap,
  StoredRolePermission,
} from "../utils/role-permissions";
import { splitRoles } from "../utils/split-roles";
import { canReadWorkspace, type WorkspaceAccess } from "./can-read-workspace";

type RoleReader = Pick<typeof db, "select">;

async function loadStoredRoles(
  rows: (WorkspaceAccess & { id: string })[],
  reader: RoleReader,
) {
  const pending = rows.filter((row) => !row.instanceAdmin);
  const workspaceIds = [...new Set(pending.map((row) => row.id))];
  const roles = [...new Set(pending.flatMap((row) => splitRoles(row.role)))];
  const byWorkspace = new Map<string, StoredRolePermission[]>();
  if (workspaceIds.length === 0 || roles.length === 0) return byWorkspace;

  const stored = await reader
    .select({
      workspaceId: workspaceRoleTable.workspaceId,
      role: workspaceRoleTable.role,
      permission: workspaceRoleTable.permission,
    })
    .from(workspaceRoleTable)
    .where(
      and(
        inArray(workspaceRoleTable.workspaceId, workspaceIds),
        inArray(workspaceRoleTable.role, roles),
      ),
    );

  for (const { workspaceId, ...role } of stored) {
    const list = byWorkspace.get(workspaceId) ?? [];
    list.push(role);
    byWorkspace.set(workspaceId, list);
  }
  return byWorkspace;
}

/** Callers inside a transaction pass it as `reader`, so one request never waits for a second pooled connection. */
export async function filterReadableWorkspaces<
  T extends WorkspaceAccess & { id: string },
>(
  rows: T[],
  permissions?: PermissionMap,
  reader: RoleReader = db,
): Promise<T[]> {
  const storedRoles = await loadStoredRoles(rows, reader);
  return rows.filter((row) =>
    canReadWorkspace(row, storedRoles.get(row.id) ?? [], permissions),
  );
}
