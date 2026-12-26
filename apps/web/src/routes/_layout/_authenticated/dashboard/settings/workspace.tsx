import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import getWorkspaces from "@/fetchers/workspace/get-workspaces";
import { setActiveWorkspace } from "@/fetchers/workspace/set-active-workspace";

export const Route = createFileRoute(
  "/_layout/_authenticated/dashboard/settings/workspace",
)({
  beforeLoad: async ({ context }) => {
    // Settings have no workspace ID in the URL. Only select a default when
    // the session confirms the user has no active workspace.
    const { session, sessionError } = context;
    if (sessionError || !session || session.session.activeOrganizationId)
      return;

    const [first] = await getWorkspaces();
    if (!first) throw redirect({ to: "/onboarding" });
    await setActiveWorkspace(first.id);
  },
  component: Outlet,
});
