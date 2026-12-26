import { createFileRoute, redirect } from "@tanstack/react-router";
import { getPendingInvitations } from "@/fetchers/invitation/get-pending-invitations";
import getWorkspaces from "@/fetchers/workspace/get-workspaces";
import { setActiveWorkspace } from "@/fetchers/workspace/set-active-workspace";
import { authClient } from "@/lib/auth-client";
import {
  handleUnauthorized,
  HttpError,
  isUnauthorizedError,
} from "@/lib/http-error";

export const Route = createFileRoute("/_layout/_authenticated/dashboard/")({
  beforeLoad: async () => {
    try {
      const [workspaces, { data, error }] = await Promise.all([
        getWorkspaces(),
        authClient.getSession(),
      ]);
      if (error)
        throw new HttpError(error.status, error.message || error.statusText);
      if (!data) return handleUnauthorized();

      if (!workspaces.length) {
        const invitations = await getPendingInvitations();
        throw redirect({
          to: invitations.length ? "/invitations" : "/onboarding",
        });
      }

      const activeId = data.session.activeOrganizationId;
      const active = workspaces.find((workspace) => workspace.id === activeId);
      const workspaceId = active?.id ?? workspaces[0].id;
      if (!active) await setActiveWorkspace(workspaceId);
      throw redirect({
        to: "/dashboard/workspace/$workspaceId",
        params: { workspaceId },
      });
    } catch (error) {
      if (isUnauthorizedError(error)) return handleUnauthorized();
      throw error;
    }
  },
});
