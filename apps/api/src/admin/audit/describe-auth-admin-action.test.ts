import { describe, expect, it } from "vite-plus/test";
import type { AuditUserSnapshot } from "./audit-user-snapshot";
import { describeAuthAdminAction } from "./describe-auth-admin-action";

const target: AuditUserSnapshot = {
  id: "u1",
  name: "Tom",
  email: "tom@example.com",
  role: "user",
  banned: false,
  banReason: null,
  banExpires: null,
  emailVerified: true,
  image: null,
  locale: "en-US",
};

const update = (data: Record<string, unknown>, returned: object) =>
  describeAuthAdminAction({
    path: "/admin/update-user",
    body: { userId: "u1", data },
    target,
    returned: { ...target, ...returned },
  });

describe("describeAuthAdminAction", () => {
  it("names changed fields without copying their values", () => {
    expect(update({ image: "data:..." }, { image: "data:..." })).toEqual([
      expect.objectContaining({
        action: "user.updated",
        metadata: { fields: ["image"], changes: {} },
      }),
    ]);
  });

  it("shows a verification cleared by an email change", () => {
    expect(
      update(
        { email: "tim@example.com" },
        { email: "tim@example.com", emailVerified: false },
      ).map((entry) => entry.metadata),
    ).toEqual([
      {
        fields: ["email", "emailVerified"],
        changes: {
          email: { from: "tom@example.com", to: "tim@example.com" },
          emailVerified: { from: true, to: false },
        },
      },
    ]);
  });

  it("treats a ban through update-user as a deactivation", () => {
    expect(
      update(
        { banned: true, banReason: "Spam" },
        { banned: true, banReason: "Spam" },
      ).map((entry) => [entry.action, entry.metadata]),
    ).toEqual([["user.deactivated", { reason: "Spam", expiresAt: null }]]);
  });

  it("does not record a duplicate ban", () => {
    expect(
      describeAuthAdminAction({
        path: "/admin/ban-user",
        body: { userId: "u1", banReason: "Spam" },
        target: { ...target, banned: true, banReason: "Spam" },
        returned: { user: { ...target, banned: true, banReason: "Spam" } },
      }),
    ).toEqual([]);
  });

  it("requires a known target for deactivation", () => {
    expect(
      describeAuthAdminAction({
        path: "/admin/ban-user",
        body: { userId: "u1" },
        target: undefined,
        returned: { user: target },
      }),
    ).toEqual([]);
  });

  it("does not record a revocation without a session ID", () => {
    expect(
      describeAuthAdminAction({
        path: "/admin/revoke-user-session",
        body: { sessionToken: "secret-token" },
        target,
        returned: { success: true },
      }),
    ).toEqual([]);
  });
});
