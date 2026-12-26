export const MAX_WORKSPACE_ROLE_NAME_LENGTH = 64;

export type WorkspaceRoleNameCheck =
  | { ok: true }
  | { ok: false; reason: string };

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export function checkWorkspaceRoleName(name: string): WorkspaceRoleNameCheck {
  const trimmed = name?.trim() ?? "";
  if (trimmed.length === 0) {
    return { ok: false, reason: "Role name is required." };
  }
  if (name !== trimmed) {
    return {
      ok: false,
      reason: "Role name may not start or end with whitespace.",
    };
  }
  // Better Auth lowercases a role name before saving it.
  if (trimmed.toLowerCase().length > MAX_WORKSPACE_ROLE_NAME_LENGTH) {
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
  if (hasControlCharacter(trimmed)) {
    return { ok: false, reason: "Role name contains invalid characters." };
  }
  return { ok: true };
}
