import { afterAll, beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { resetTestDatabase } from "./helpers/database";
import { invitationSecurityFixture } from "./helpers/invitation-security";

// The auth options read the setting once, when the module loads.
vi.hoisted(() => {
  process.env.INVITATION_EXPIRY_DAYS = "30";
});

beforeEach(async () => {
  await resetTestDatabase();
});
afterAll(() => {
  delete process.env.INVITATION_EXPIRY_DAYS;
});

const DAY = 24 * 60 * 60 * 1000;

async function daysUntilExpiry() {
  const [invitation] = await db.select().from(schema.invitationTable);
  return (invitation.expiresAt.getTime() - Date.now()) / DAY;
}

it("applies INVITATION_EXPIRY_DAYS to new and resent invitations", async () => {
  const { owner, invite } = await invitationSecurityFixture();

  expect((await invite(owner.cookies, "member")).status).toBe(200);
  expect(await daysUntilExpiry()).toBeCloseTo(30, 1);

  await db
    .update(schema.invitationTable)
    .set({ expiresAt: new Date(Date.now() + DAY) });
  expect((await invite(owner.cookies, "member", { resend: true })).status).toBe(
    200,
  );
  expect(await daysUntilExpiry()).toBeCloseTo(30, 1);
});
