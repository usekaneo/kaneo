import {
  WORKSPACE_CAPABILITY_NAMES,
  type WorkspaceCapability,
} from "@kaneo/permissions";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import getMyCapabilities from "@/fetchers/workspace/get-my-capabilities";
import useActiveWorkspace from "@/hooks/queries/workspace/use-active-workspace";
import { useGetActiveWorkspaceUser } from "@/hooks/queries/workspace-users/use-active-workspace-user";

// Capabilities are named permission bundles (see `workspaceCapabilities` in
// @kaneo/permissions). The server evaluates all of them in one request with
// the same rules it enforces, so custom workspace roles work in the UI: the
// local `checkRolePermission` only knows the static roles compiled into the
// auth client.
type CapabilityMap = Record<WorkspaceCapability, boolean>;

const noCapabilities = Object.fromEntries(
  WORKSPACE_CAPABILITY_NAMES.map((key) => [key, false]),
) as CapabilityMap;

export function useWorkspacePermission() {
  const { data: activeWorkspace } = useActiveWorkspace();
  const { data: activeMember } = useGetActiveWorkspaceUser();
  const workspaceId = activeWorkspace?.id;
  const role = activeMember?.role as string | undefined;

  const {
    data: capabilities,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["workspace-capabilities", workspaceId, role],
    enabled: Boolean(workspaceId && role),
    staleTime: 5 * 60 * 1000,
    queryFn: (): Promise<CapabilityMap> =>
      getMyCapabilities(workspaceId as string),
  });

  const can: CapabilityMap = capabilities ?? noCapabilities;

  const helpers = useMemo(() => {
    return {
      canCreateProjects: () => can.createProjects,
      canUpdateProjects: () => can.updateProjects,
      canShareProjects: () => can.shareProjects,
      canDeleteProjects: () => can.deleteProjects,
      canUpdateTasks: () => can.updateTasks,
      canCreateTasks: () => can.createTasks,
      canDeleteTasks: () => can.deleteTasks,
      canAssignTasks: () => can.assignTasks,
      canCreateLabels: () => can.createLabels,
      canUpdateLabels: () => can.updateLabels && can.updateTasks,
      canDeleteLabels: () => can.deleteLabels && can.updateTasks,
      canManageWorkspace: () => can.manageWorkspace,
      canManageSettings: () => can.manageSettings,
      canDeleteWorkspace: () => can.deleteWorkspace,
      canInviteUsers: () => can.inviteUsers,
      canManageTeam: () => can.manageTeam,
      canUpdateMembers: () => can.updateMembers,
      canRemoveMembers: () => can.removeMembers,
    };
  }, [can]);

  return {
    ...helpers,
    workspace: activeWorkspace,
    isOwner: role === "owner",
    isAdmin: role === "owner" || role === "admin",
    isCheckingPermissions:
      Boolean(workspaceId && role) &&
      (isLoading || (!capabilities && !isError)),
  };
}
