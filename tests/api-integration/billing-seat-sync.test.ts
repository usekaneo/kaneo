import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

const { updateSubscriptionSeats } = vi.hoisted(() => ({
  updateSubscriptionSeats: vi.fn(async () => ({ ok: true as const })),
}));
vi.mock("../../apps/api/src/billing/creem-client", () => ({
  updateSubscriptionSeats,
  createCheckoutSession: vi.fn(),
  createCustomerPortalLink: vi.fn(),
}));

import { syncWorkspaceSeats } from "../../apps/api/src/billing/controllers/sync-seats";
import db, { schema } from "../../apps/api/src/database";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";

async function addMember(workspaceId: string) {
  const member = await createWorkspaceMember();
  await db.insert(schema.workspaceUserTable).values({
    workspaceId,
    userId: member.user.id,
    role: "member",
    joinedAt: new Date(),
  });
}

async function teamBilling(workspaceId: string, seats: number) {
  await db.insert(schema.workspaceBillingTable).values({
    workspaceId,
    plan: "team",
    status: "active",
    seats,
    creemSubscriptionId: `sub-${workspaceId}`,
    creemProductId: "prod_team_monthly",
  });
}

describe("API integration: seat sync", () => {
  beforeAll(() => {
    vi.stubEnv("KANEO_CLOUD", "true");
    vi.stubEnv("CREEM_API_KEY", "creem_test_dummy");
    vi.stubEnv("CREEM_WEBHOOK_SECRET", "whsec_dummy");
  });
  afterAll(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    await resetTestDatabase();
    updateSubscriptionSeats.mockClear();
  });

  it("leaves the stored seat count alone when the provider rejects the update", async () => {
    const owner = await createWorkspaceMember({ role: "owner" });
    await teamBilling(owner.workspace.id, 1);
    await addMember(owner.workspace.id);
    updateSubscriptionSeats.mockRejectedValueOnce(new Error("Status 403"));

    await expect(syncWorkspaceSeats(owner.workspace.id)).rejects.toThrow(
      "Status 403",
    );

    const [row] = await db
      .select()
      .from(schema.workspaceBillingTable)
      .where(eq(schema.workspaceBillingTable.workspaceId, owner.workspace.id));
    expect(row.seats).toBe(1);
  });

  it("does nothing when the seat count already matches", async () => {
    const owner = await createWorkspaceMember({ role: "owner" });
    await teamBilling(owner.workspace.id, 1); // 1 member, seats already 1

    await syncWorkspaceSeats(owner.workspace.id);
    expect(updateSubscriptionSeats).not.toHaveBeenCalled();
  });

  it("skips personal plans", async () => {
    const owner = await createWorkspaceMember({ role: "owner" });
    await db.insert(schema.workspaceBillingTable).values({
      workspaceId: owner.workspace.id,
      plan: "personal",
      status: "active",
      seats: 1,
      creemSubscriptionId: `sub-${owner.workspace.id}`,
      creemProductId: "prod_personal_monthly",
    });
    await addMember(owner.workspace.id);

    await syncWorkspaceSeats(owner.workspace.id);
    expect(updateSubscriptionSeats).not.toHaveBeenCalled();
  });

  it("skips workspaces without an active subscription", async () => {
    const owner = await createWorkspaceMember({ role: "owner" });
    await db.insert(schema.workspaceBillingTable).values({
      workspaceId: owner.workspace.id,
      plan: "team",
      status: "canceled",
      seats: 1,
      creemSubscriptionId: `sub-${owner.workspace.id}`,
      creemProductId: "prod_team_monthly",
    });
    await addMember(owner.workspace.id);

    await syncWorkspaceSeats(owner.workspace.id);
    expect(updateSubscriptionSeats).not.toHaveBeenCalled();
  });
});
