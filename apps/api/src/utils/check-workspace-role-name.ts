export const MAX_WORKSPACE_ROLE_NAME_LENGTH = 64;

export type WorkspaceRoleNameCheck =
  | { ok: true }
  | { ok: false; reason: string };

export function checkWorkspaceRoleName(name: string): WorkspaceRoleNameCheck {
  const trimmed = name?.trim() ?? "";
  if (trimmed.length === 0) {
    return { ok: false, reason: "Role name is required." };
  }
  if (trimmed.length > MAX_WORKSPACE_ROLE_NAME_LENGTH) {
    return {
      ok: false,
      reason: `Role name must be ${MAX_WORKSPACE_ROLE_NAME_LENGTH} characters or fewer.`,
    };
  }
  // Better Auth and splitRoles() store multiple member roles as a
  // comma-separated string, so commas in a role name break role assignment
  // with HTTP 400 "Role not found".
  if (trimmed.includes(",")) {
    return { ok: false, reason: "Role name may not contain commas." };
  }
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    return { ok: false, reason: "Role name contains invalid characters." };
  }
  return { ok: true };
}
