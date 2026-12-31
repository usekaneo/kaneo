import {
  WORKSPACE_CAPABILITY_NAMES,
  type WorkspaceCapability,
  workspaceCapabilities,
} from "@kaneo/permissions";
import type { PermissionMap } from "../../utils/role-permissions";

function getMyCapabilities(
  allows: (permissions: PermissionMap) => boolean,
): Record<WorkspaceCapability, boolean> {
  const result = {} as Record<WorkspaceCapability, boolean>;
  for (const name of WORKSPACE_CAPABILITY_NAMES) {
    const permissions: PermissionMap = {};
    for (const [resource, actions] of Object.entries(
      workspaceCapabilities[name],
    )) {
      permissions[resource] = [...actions];
    }
    result[name] = allows(permissions);
  }
  // The label picker reads and updates in separate requests. Different
  // workspace roles can grant those permissions independently.
  result.updateLabels &&= allows({ label: ["read"] });
  return result;
}

export default getMyCapabilities;
