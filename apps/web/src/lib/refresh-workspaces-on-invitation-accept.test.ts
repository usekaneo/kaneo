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

async function workspaceListRefreshedBy(action: () => Promise<unknown>) {
  const $listOrg = authClient.$store.atoms.$listOrg;
  const before = $listOrg.get();
  await action();
  // Better Auth flips the signal on a short timer after the response.
  await new Promise((resolve) => setTimeout(resolve, 50));
  return $listOrg.get() !== before;
}

describe("refreshWorkspacesOnInvitationAccept", () => {
  it("refreshes the workspace list after an invitation is accepted", async () => {
    respondWith(200, {
      invitation: { id: "inv-1", organizationId: "ws-1" },
      member: { id: "mem-1", organizationId: "ws-1" },
    });

    expect(
      await workspaceListRefreshedBy(() =>
        authClient.organization.acceptInvitation({ invitationId: "inv-1" }),
      ),
    ).toBe(true);
  });

  it("leaves the workspace list alone when accepting fails", async () => {
    respondWith(400, { message: "Invitation not found" });

    expect(
      await workspaceListRefreshedBy(() =>
        authClient.organization.acceptInvitation({ invitationId: "inv-1" }),
      ),
    ).toBe(false);
  });

  it("leaves the workspace list alone after an invitation is rejected", async () => {
    respondWith(200, { invitation: { id: "inv-1" }, member: null });

    expect(
      await workspaceListRefreshedBy(() =>
        authClient.organization.rejectInvitation({ invitationId: "inv-1" }),
      ),
    ).toBe(false);
  });
});
