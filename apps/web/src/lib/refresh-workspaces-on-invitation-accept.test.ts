import { describe, expect, it, vi } from "vite-plus/test";

// The auth client keeps the fetch it finds when it is created.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  globalThis.fetch = mock;
  return mock;
});

const { authClient } = await import("./auth-client");

function respondWith(status: number, body: unknown) {
  fetchMock.mockImplementation(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  );
}

async function workspaceListRefreshesAfter(action: () => Promise<unknown>) {
  const refreshed = vi.fn();
  const unlisten = authClient.$store.atoms.$listOrg.listen(refreshed);
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  try {
    await action();
    // Better Auth sets the signal on a timer after the response.
    vi.runAllTimers();
  } finally {
    vi.useRealTimers();
    unlisten();
  }
  return refreshed.mock.calls.length;
}

describe("refreshWorkspacesOnInvitationAccept", () => {
  it("refreshes the workspace list after an invitation is accepted", async () => {
    respondWith(200, {
      invitation: { id: "inv-1", organizationId: "ws-1" },
      member: { id: "mem-1", organizationId: "ws-1" },
    });

    expect(
      await workspaceListRefreshesAfter(() =>
        authClient.organization.acceptInvitation({ invitationId: "inv-1" }),
      ),
    ).toBe(1);
  });

  it("leaves the workspace list alone when accepting fails", async () => {
    respondWith(400, { message: "Invitation not found" });

    expect(
      await workspaceListRefreshesAfter(() =>
        authClient.organization.acceptInvitation({ invitationId: "inv-1" }),
      ),
    ).toBe(0);
  });

  it("leaves the workspace list alone after an invitation is rejected", async () => {
    respondWith(200, { invitation: { id: "inv-1" }, member: null });

    expect(
      await workspaceListRefreshesAfter(() =>
        authClient.organization.rejectInvitation({ invitationId: "inv-1" }),
      ),
    ).toBe(0);
  });
});
