import { createFileRoute } from "@tanstack/react-router";
import { BillingSettingsPage } from "@/components/billing/billing-settings-page";

export const Route = createFileRoute(
  "/_layout/_authenticated/dashboard/settings/workspace/billing",
)({
  component: RouteComponent,
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    checkout?: string;
    checkoutWorkspaceId?: string;
    aiTopupId?: string;
  } => {
    const checkout =
      typeof search.checkout === "string" ? search.checkout : undefined;
    return {
      checkout,
      checkoutWorkspaceId:
        checkout === "ai-success" &&
        typeof search.checkoutWorkspaceId === "string"
          ? search.checkoutWorkspaceId
          : undefined,
      aiTopupId:
        checkout === "ai-success" &&
        typeof search.aiTopupId === "string" &&
        search.aiTopupId.length > 0 &&
        search.aiTopupId.length <= 128
          ? search.aiTopupId
          : undefined,
    };
  },
});

function RouteComponent() {
  const { checkout, checkoutWorkspaceId, aiTopupId } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <BillingSettingsPage
      checkout={checkout}
      checkoutWorkspaceId={checkoutWorkspaceId}
      checkoutTopupId={aiTopupId}
      onDismissCheckout={() => navigate({ search: {}, replace: true })}
    />
  );
}
