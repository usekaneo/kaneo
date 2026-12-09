export type WorkspaceBoardScope = "workspace" | "all";

/** Stored scopes from older or edited storage fall back to every workspace. */
export function parseWorkspaceBoardScope(raw: unknown): WorkspaceBoardScope {
  return raw === "workspace" ? "workspace" : "all";
}

/**
 * The workspaces whose members and labels the filters offer, the current one
 * first so a label group keeps its id from a workspace that is on the board.
 */
export function filterOptionWorkspaceIds(
  workspaceId: string,
  scope: WorkspaceBoardScope,
  memberships: ReadonlyArray<{ id: string }> | null | undefined,
) {
  if (scope !== "all") return [workspaceId];
  return [
    workspaceId,
    ...(memberships ?? [])
      .map((workspace) => workspace.id)
      .filter((id) => id !== workspaceId),
  ];
}
