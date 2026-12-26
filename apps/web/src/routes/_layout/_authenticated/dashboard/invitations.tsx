import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import Layout from "@/components/common/layout";
import { PendingInvitations } from "@/components/invitations/pending-invitations";
import PageTitle from "@/components/page-title";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

export const Route = createFileRoute(
  "/_layout/_authenticated/dashboard/invitations",
)({
  component: InvitationsPage,
});

function InvitationsPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageTitle title={t("invitations:pageTitle")} />
      <Layout>
        <Layout.Header>
          <div className="flex items-center gap-1 w-full">
            <SidebarTrigger className="-ml-1 h-6 w-6" />
            <Separator
              orientation="vertical"
              className="mx-1.5 data-[orientation=vertical]:h-2.5"
            />
            <h1 className="text-xs text-card-foreground">
              {t("invitations:pendingInvitations")}
            </h1>
          </div>
        </Layout.Header>
        <Layout.Content>
          <div className="p-6 space-y-6">
            <PendingInvitations />
          </div>
        </Layout.Content>
      </Layout>
    </>
  );
}
