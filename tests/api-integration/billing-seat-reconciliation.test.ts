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

import db, { schema } from "../../apps/api/src/database";
import { reconcileWorkspaceSeats } from "../../apps/api/src/scheduler/seat-reconciliation";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";
import { addWorkspaceMember } from "./helpers/project-access/add-workspace-member";

async function billing(
  workspaceId: string,
  overrides: Partial<typeof schema.workspaceBillingTable.$inferInsert> = {},
) {
  await db.insert(schema.workspaceBillingTable).values({
    workspaceId,
    plan: "team",
    status: "active",
    seats: 1,
    creemSubscriptionId: `sub-${workspaceId}`,
    creemProductId: "prod_team_monthly",
    ...overrides,
  });
}

async function seatsOf(workspaceId: string) {
  const [row] = await db
    .select({ seats: schema.workspaceBillingTable.seats })
    .from(schema.workspaceBillingTable)
    .where(eq(schema.workspaceBillingTable.workspaceId, workspaceId));
  return row?.seats;
}

describe("API integration: seat reconciliation", () => {
  beforeAll(() => {
    vi.stubEnv("KANEO_CLOUD", "true");
    vi.stubEnv("CREEM_API_KEY", "creem_test_dummy");
    vi.stubEnv("CREEM_WEBHOOK_SECRET", "whsec_dummy");
  });
  afterAll(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    await resetTestDatabase();
    updateSubscriptionSeats.mockReset();
  });

  it("repairs upward and downward drift for the correct subscriptions", async () => {
    const owner = await createWorkspaceMember({ role: "owner" });
    await billing(owner.workspace.id, { seats: 1 });
    await addWorkspaceMember(owner.workspace.id);
    await addWorkspaceMember(owner.workspace.id);
    const smaller = await createWorkspaceMember({ role: "owner" });
    await billing(smaller.workspace.id, { seats: 5 });

    await reconcileWorkspaceSeats();

    expect(updateSubscriptionSeats).toHaveBeenCalledWith({
      subscriptionId: `sub-${owner.workspace.id}`,
      productId: "prod_team_monthly",
      units: 3,
    });
    expect(await seatsOf(owner.workspace.id)).toBe(3);
    expect(updateSubscriptionSeats).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: `sub-${smaller.workspace.id}`,
        units: 1,
      }),
    );
    expect(await seatsOf(smaller.workspace.id)).toBe(1);
    expect(updateSubscriptionSeats).toHaveBeenCalledTimes(2);
  });

  it("skips synchronized, personal and inactive workspaces", async () => {
    const owner = await createWorkspaceMember({ role: "owner" });
    await billing(owner.workspace.id, { seats: 1 });
    const personal = await createWorkspaceMember({ role: "owner" });
    await billing(personal.workspace.id, { plan: "personal", seats: 9 });

    const canceled = await createWorkspaceMember({ role: "owner" });
    await billing(canceled.workspace.id, { status: "canceled", seats: 9 });

    await reconcileWorkspaceSeats();

    expect(updateSubscriptionSeats).not.toHaveBeenCalled();
  });

  it("keeps going when one workspace fails to sync", async () => {
    const first = await createWorkspaceMember({ role: "owner" });
    await billing(first.workspace.id, { seats: 4 });
    const second = await createWorkspaceMember({ role: "owner" });
    await billing(second.workspace.id, { seats: 4 });

    updateSubscriptionSeats.mockImplementationOnce(async () => {
      throw new Error("provider unavailable");
    });

    await expect(reconcileWorkspaceSeats()).resolves.toEqual({
      degraded: true,
    });

    expect(updateSubscriptionSeats).toHaveBeenCalledTimes(2);
    const seats = [
      await seatsOf(first.workspace.id),
      await seatsOf(second.workspace.id),
    ].sort();
    expect(seats).toEqual([1, 4]);
  });
});
