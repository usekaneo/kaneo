import type { BetterAuthClientPlugin } from "better-auth/client";

/**
 * Better Auth's organization client refreshes the workspace list after a
 * workspace is created, updated or deleted, but not after an invitation is
 * accepted. Without this, the workspace switcher keeps the list it loaded
 * before the user joined, which is empty for a new user.
 */
export const refreshWorkspacesOnInvitationAccept = () =>
  ({
    id: "refresh-workspaces-on-invitation-accept",
    atomListeners: [
      {
        matcher: (path) => path === "/organization/accept-invitation",
        signal: "$listOrg",
      },
    ],
  }) satisfies BetterAuthClientPlugin;
