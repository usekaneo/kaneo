import { describe, expect, it } from "vite-plus/test";
import { getUserActionTypes } from "./get-user-action-types";

const options = {
  isSelf: false,
  canSendPasswordReset: true,
  permissions: ["users:credentials", "users:disable", "users:delete"] as const,
};

describe("getUserActionTypes", () => {
  it("omits every email action for guests", () => {
    expect(
      getUserActionTypes(
        { isAnonymous: true, emailVerified: false, banned: false },
        options,
      ),
    ).toEqual(["deactivate", "delete"]);
  });

  it("offers only the actions the viewer has permission for", () => {
    expect(
      getUserActionTypes(
        { isAnonymous: false, emailVerified: false, banned: false },
        { ...options, permissions: ["users:disable"] },
      ),
    ).toEqual(["deactivate"]);
  });
});
