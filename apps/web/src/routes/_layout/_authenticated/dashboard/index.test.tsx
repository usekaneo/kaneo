import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { Route as dashboard } from "./index";
import { Route as settings } from "./settings/workspace";

const { getSession, list, invitations, setActive } = vi.hoisted(() => ({
  getSession: vi.fn(),
  list: vi.fn(),
  invitations: vi.fn(),
  setActive: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  redirect: (options: unknown) => ({ redirect: options }),
  Outlet: () => null,
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: { getSession, organization: { list, setActive } },
}));
vi.mock("@/fetchers/invitation/get-pending-invitations", () => ({
  getPendingInvitations: invitations,
}));

const session = { session: { activeOrganizationId: null } };
const openDashboard = () => dashboard.options.beforeLoad!({} as never);
const openSettings = () =>
  settings.options.beforeLoad!({
    context: { session, sessionError: false },
  } as never);

beforeEach(() => {
  vi.clearAllMocks();
  getSession.mockResolvedValue({ data: session, error: null });
  list.mockResolvedValue({ data: [{ id: "first" }, { id: "chosen" }] });
  invitations.mockResolvedValue([]);
  setActive.mockResolvedValue({ error: null });
});

describe("workspace selection", () => {
  it("uses the current workspace without requesting invitations", async () => {
    getSession.mockResolvedValue({
      data: { session: { activeOrganizationId: "chosen" } },
    });
    await expect(openDashboard()).rejects.toMatchObject({
      redirect: { params: { workspaceId: "chosen" } },
    });
    expect(invitations).not.toHaveBeenCalled();
    expect(setActive).not.toHaveBeenCalled();
  });

  it("keeps the active choice when the session lookup fails", async () => {
    getSession.mockResolvedValue({
      error: { status: 503, message: "Unavailable" },
    });
    await expect(openDashboard()).rejects.toThrow("Unavailable");
    expect(setActive).not.toHaveBeenCalled();
  });

  it.each([
    ["dashboard", openDashboard],
    ["settings", openSettings],
  ] as const)(
    "reports a rejected workspace switch before opening %s",
    async (_name, open) => {
      setActive.mockResolvedValue({
        error: { status: 403, message: "Access changed" },
      });
      await expect(open()).rejects.toThrow("Access changed");
      expect(setActive).toHaveBeenCalledWith({ organizationId: "first" });
    },
  );

  it("does not start onboarding after a failed membership lookup in settings", async () => {
    list.mockResolvedValue({ error: { status: 503, message: "Unavailable" } });
    await expect(openSettings()).rejects.toThrow("Unavailable");
    expect(setActive).not.toHaveBeenCalled();
  });

  it.each([
    ["/invitations", [{ id: "invite" }]],
    ["/onboarding", []],
  ] as const)("routes users without a workspace to %s", async (to, pending) => {
    list.mockResolvedValue({ data: [] });
    invitations.mockResolvedValue(pending);
    await expect(openDashboard()).rejects.toMatchObject({ redirect: { to } });
    expect(setActive).not.toHaveBeenCalled();
  });
});
