import type { QueryClient } from "@tanstack/react-query";
import { pendingInvitationsQueryKey } from "@/hooks/queries/invitation/use-pending-invitations";
import { setActiveWorkspace } from "@/fetchers/workspace/set-active-workspace";
import { authClient } from "@/lib/auth-client";

type Invitation = {
  id: string;
  email: string;
  workspaceId?: string;
};

export async function acceptWorkspaceInvitation(
  queryClient: QueryClient,
  invitation: Invitation,
) {
  const { data, error } = await authClient.organization.acceptInvitation({
    invitationId: invitation.id,
  });
  if (error) throw new Error(error.message);

  // Joining consumes the invitation even if switching to the workspace fails.
  // The sidebar may be unmounted and does not refetch when it mounts.
  void queryClient.invalidateQueries({
    queryKey: pendingInvitationsQueryKey(invitation.email),
    refetchType: "all",
  });
  const workspaceId = data?.invitation.organizationId || invitation.workspaceId;
  if (!workspaceId) throw new Error();
  await setActiveWorkspace(workspaceId);
  return workspaceId;
}
