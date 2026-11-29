import { AiCreditCard } from "./ai-credit-card";
import { AiCreditCheckoutNotice } from "./ai-credit-checkout-notice";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { CheckoutSuccessCallout } from "@/components/billing/checkout-success-callout";
import { CurrentPlanCard } from "@/components/billing/current-plan-card";
import { PlanPicker } from "@/components/billing/plan-picker";
import PageTitle from "@/components/page-title";
import { SettingsPage } from "@/components/settings/settings-page";
import { SettingsSection } from "@/components/settings/settings-section";
import { Spinner } from "@/components/ui/spinner";
import { useGetBilling } from "@/hooks/queries/billing/use-get-billing";
import useGetConfig from "@/hooks/queries/config/use-get-config";
import { useTrackSubscription } from "@/hooks/use-track-subscription";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";

type BillingSettingsPageProps = {
  checkout: string | undefined;
  checkoutWorkspaceId?: string;
  checkoutTopupId?: string;
  onDismissCheckout: () => void;
};

export function BillingSettingsPage({
  checkout,
  checkoutWorkspaceId,
  checkoutTopupId,
  onDismissCheckout,
}: BillingSettingsPageProps) {
  const { t } = useTranslation();
  const { workspace, isAdmin, canManageSettings } = useWorkspacePermission();
  const workspaceId = workspace?.id;
  const { data: billing, isLoading } = useGetBilling(workspaceId);
  const { data: config } = useGetConfig();
  const planPickerRef = useRef<HTMLDivElement>(null);
  useTrackSubscription(checkout, billing?.seats);
  const otherCheckoutWorkspaceId =
    checkout === "ai-success" &&
    workspaceId &&
    checkoutWorkspaceId !== workspaceId
      ? checkoutWorkspaceId
      : undefined;
  const otherCheckout = otherCheckoutWorkspaceId ? (
    <AiCreditCheckoutNotice
      status="otherWorkspace"
      otherWorkspaceId={otherCheckoutWorkspaceId}
      onDismiss={onDismissCheckout}
    />
  ) : null;
  const aiCredit = workspaceId ? (
    <AiCreditCard
      key={workspaceId}
      workspaceId={workspaceId}
      canManage={canManageSettings()}
      checkout={otherCheckoutWorkspaceId ? undefined : checkout}
      checkoutTopupId={otherCheckoutWorkspaceId ? undefined : checkoutTopupId}
      onDismissCheckout={onDismissCheckout}
    />
  ) : null;

  if (isLoading) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (!billing?.billingEnabled) {
    return (
      <>
        <PageTitle title={t("settings:billing.pageTitle")} />
        <SettingsPage
          title={t("settings:billing.pageTitle")}
          description={t("settings:billing.disabled")}
        >
          {config?.isCloud ? (
            <>
              {otherCheckout}
              {aiCredit}
            </>
          ) : null}
        </SettingsPage>
      </>
    );
  }

  const showPlanPicker =
    !billing.foundingFree && !(billing.plan && billing.status);

  const scrollToPlanPicker = () => {
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    planPickerRef.current?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  return (
    <>
      <PageTitle title={t("settings:billing.pageTitle")} />
      <SettingsPage
        title={t("settings:billing.pageTitle")}
        description={
          workspace?.name
            ? t("settings:billing.subtitle", { workspace: workspace.name })
            : undefined
        }
      >
        {checkout === "success" ? (
          <CheckoutSuccessCallout onDismiss={onDismissCheckout} />
        ) : null}

        <SettingsSection title={t("settings:billing.currentPlan.title")}>
          <CurrentPlanCard
            billing={billing}
            workspaceId={workspaceId}
            canManage={isAdmin}
            onChoosePlan={scrollToPlanPicker}
          />
        </SettingsSection>

        {otherCheckout}
        {aiCredit}

        {showPlanPicker ? (
          <div ref={planPickerRef} className="scroll-mt-6">
            <SettingsSection
              title={t("settings:billing.choosePlan.title")}
              description={t("settings:billing.choosePlan.subtitle")}
            >
              <PlanPicker workspaceId={workspaceId} canManage={isAdmin} />
            </SettingsSection>
          </div>
        ) : null}
      </SettingsPage>
    </>
  );
}
