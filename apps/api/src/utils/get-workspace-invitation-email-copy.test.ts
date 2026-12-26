import { describe, expect, it } from "vite-plus/test";
import { getInvitationEmailSubject } from "./get-invitation-email-subject";
import { getInvitationRoleLabel } from "./get-workspace-invitation-email-copy";

describe("workspace invitation email copy", () => {
  it("interpolates the invitation into the Traditional Chinese subject", () => {
    expect(
      getInvitationEmailSubject("zh_TW", "Alice", "產品團隊", "Acme"),
    ).toBe("Alice 邀請你加入 Acme 上的 產品團隊");
  });

  it("matches the whole language subtag", () => {
    expect(getInvitationRoleLabel("da-DK", "member")).toBe("Medlem");
    expect(getInvitationRoleLabel("dav-KE", "member")).toBe("Member");
  });
});
