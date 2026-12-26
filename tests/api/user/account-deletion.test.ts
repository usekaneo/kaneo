import { isOwnerRole } from "../../../apps/api/src/project-access/is-owner-role";
import { describe, expect, it } from "vite-plus/test";
import {
  planAccountDeletion,
  type WorkspaceMembershipSummary,
} from "../../../apps/api/src/user/account-deletion";

function membership(
  overrides: Partial<WorkspaceMembershipSummary> = {},
): WorkspaceMembershipSummary {
  return {
    workspaceId: "workspace-1",
    workspaceName: "Acme",
    isOwner: true,
    memberCount: 1,
    ownerCount: 1,
    ...overrides,
  };
}

describe("isOwnerRole", () => {
  it("requires an exact owner token in the role list", () => {
    expect(isOwnerRole("member,owner")).toBe(true);
    expect(isOwnerRole("OWNER")).toBe(false);
    expect(isOwnerRole("ownership")).toBe(false);
    expect(isOwnerRole("admin")).toBe(false);
  });
});

describe("planAccountDeletion", () => {
  it("plans each workspace independently", () => {
    const plan = planAccountDeletion([
      membership({ workspaceId: "solo" }),
      membership({
        workspaceId: "shared",
        workspaceName: "Shared",
        memberCount: 2,
        ownerCount: 1,
      }),
      membership({
        workspaceId: "guest",
        isOwner: false,
        memberCount: 5,
        ownerCount: 1,
      }),
    ]);

    expect(plan.workspaceIdsToDelete).toEqual(["solo"]);
    expect(plan.blockedWorkspaceNames).toEqual(["Shared"]);
    expect(plan.workspaceIdsToLeave).toEqual(["guest"]);
  });
});
