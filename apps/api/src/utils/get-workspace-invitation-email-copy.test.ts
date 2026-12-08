import { describe, expect, it } from "vite-plus/test";
import { getInvitationEmailSubject } from "./get-invitation-email-subject";
import { getInvitationRoleLabel } from "./get-workspace-invitation-email-copy";

describe("workspace invitation email copy", () => {
  it("writes the invitation in Danish for a Danish locale", () => {
    expect(getInvitationEmailSubject("da-DK", "Mette", "Design", "Acme")).toBe(
      "Mette har inviteret dig til Design på Acme",
    );
    expect(getInvitationRoleLabel("da-DK", "member")).toBe("Medlem");
  });
});
