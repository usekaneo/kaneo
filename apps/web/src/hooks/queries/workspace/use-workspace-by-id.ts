import useActiveWorkspace from "./use-active-workspace";
import useGetWorkspaces from "./use-get-workspaces";

type WorkspaceRef = { id: string; slug?: string | null };

/**
 * A workspace of the user, falling back to the open one. On a board spanning
 * several workspaces a task's members, labels and links must come from the
 * task's own workspace, which is not always the open one.
 */
export default function useWorkspaceById(
  workspaceId: string | null | undefined,
): WorkspaceRef | undefined {
  const { data: active } = useActiveWorkspace();
  const { data: workspaces } = useGetWorkspaces();
  if (!workspaceId || workspaceId === active?.id) {
    return active ?? undefined;
  }
  return (
    workspaces?.find((workspace) => workspace.id === workspaceId) ?? {
      id: workspaceId,
    }
  );
}
