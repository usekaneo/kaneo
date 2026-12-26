import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { schema } from "../../apps/api/src/database";
import { checkRegistrationAllowed } from "../../apps/api/src/utils/check-registration-allowed";
import { resetTestDatabase } from "./helpers/database";
import { insertFixture, createWorkspaceMember } from "./helpers/fixtures";

const email = "invitee@example.com";
const verified = { allowInvitationByEmail: true, emailVerified: true };

async function seedInvitation(
  overrides?: Partial<{ status: string; expiresAt: Date }>,
) {
  const inviter = await createWorkspaceMember({ role: "owner" });

  const invitation = await insertFixture(schema.invitationTable, {
    workspaceId: inviter.workspace.id,
    inviterId: inviter.user.id,
    email,
    role: "member",
    status: overrides?.status ?? "pending",
    expiresAt: overrides?.expiresAt ?? new Date(Date.now() + 86_400_000),
  });

  return invitation;
}

describe("API integration: invite-only registration", () => {
  beforeEach(async () => {
    await resetTestDatabase();
    process.env.DISABLE_REGISTRATION = "true";
  });

  afterEach(() => {
    process.env.DISABLE_REGISTRATION = "false";
  });

  it("rejects a provider email with no verification claim", async () => {
    await seedInvitation();
    const result = await checkRegistrationAllowed(email, undefined, {
      allowInvitationByEmail: true,
    });
    expect(result.allowed).toBe(false);
  });

  it("matches the invited address case-insensitively and rejects a different address", async () => {
    const invitation = await seedInvitation();
    const result = await checkRegistrationAllowed(
      email.toUpperCase(),
      undefined,
      verified,
    );
    expect(result.allowed).toBe(true);
    expect(result.invitation?.id).toBe(invitation.id);

    const stranger = await checkRegistrationAllowed(
      "stranger@example.com",
      undefined,
      verified,
    );
    expect(stranger.allowed).toBe(false);
  });

  it.each([
    ["expired", { expiresAt: new Date(Date.now() - 86_400_000) }],
    ["already accepted", { status: "accepted" }],
    ["canceled", { status: "canceled" }],
  ])(
    "rejects an OAuth signup when the invitation is %s",
    async (_label, overrides) => {
      await seedInvitation(overrides);
      const result = await checkRegistrationAllowed(email, undefined, verified);
      expect(result.allowed).toBe(false);
    },
  );

  it("keeps rejecting an unknown invitation id", async () => {
    await seedInvitation();
    const result = await checkRegistrationAllowed(
      email,
      "does-not-exist",
      verified,
    );
    expect(result.allowed).toBe(false);
  });
});
