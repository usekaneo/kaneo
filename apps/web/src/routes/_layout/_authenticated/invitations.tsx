import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { PendingInvitations } from "@/components/invitations/pending-invitations";
import PageTitle from "@/components/page-title";
import useAuth from "@/components/providers/auth-provider/hooks/use-auth";
import useWorkspaceCreationAccess from "@/hooks/use-workspace-creation-access";

export const Route = createFileRoute("/_layout/_authenticated/invitations")({
  component: InvitationsPage,
});

function InvitationsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { canCreateWorkspace } = useWorkspaceCreationAccess();
  const continueSetup = () =>
    navigate({ to: user?.name ? "/onboarding" : "/profile-setup" });

  return (
    <>
      <PageTitle title={t("invitations:pageTitle")} />
      <div className="flex w-full min-h-svh items-center justify-center p-6 bg-background">
        <div className="w-full max-w-2xl space-y-8">
          <div className="space-y-3 text-center">
            <h1 className="text-3xl font-semibold">
              {t("invitations:pendingInvitations")}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t("invitations:acceptSubtitle")}
            </p>
          </div>
          <div className="space-y-6">
            <PendingInvitations
              className="bg-card shadow-sm"
              onContinue={canCreateWorkspace ? continueSetup : undefined}
            />
          </div>
        </div>
      </div>
    </>
  );
}
