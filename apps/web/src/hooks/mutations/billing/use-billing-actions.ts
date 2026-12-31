import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  type BillingInterval,
  type BillingPlan,
  createBillingCheckout,
  createBillingPortal,
} from "@/fetchers/billing/create-checkout";
import { savePendingPurchase } from "@/lib/analytics/pending-purchase";
import { track } from "@/lib/analytics/track";
import { toast } from "@/lib/toast";

export function useCreateCheckout(workspaceId: string | undefined) {
  const { t } = useTranslation();
  return useMutation({
    mutationFn: (input: { plan: BillingPlan; interval: BillingInterval }) => {
      if (!workspaceId) throw new Error(t("settings:billing.openFailed"));
      return createBillingCheckout({ workspaceId, ...input });
    },
    onSuccess: ({ checkoutUrl }, { plan, interval }) => {
      track("Checkout Started", { props: { plan, interval } });
      savePendingPurchase({ plan, interval });
      window.location.href = checkoutUrl;
    },
    onError: (error) => {
      toast.error(error?.message || t("settings:billing.openFailed"));
    },
  });
}

export function useOpenBillingPortal(workspaceId: string | undefined) {
  const { t } = useTranslation();
  return useMutation({
    mutationFn: () => {
      if (!workspaceId) throw new Error(t("settings:billing.openFailed"));
      return createBillingPortal(workspaceId);
    },
    onSuccess: ({ portalUrl }) => {
      window.location.href = portalUrl;
    },
    onError: (error) => {
      toast.error(error?.message || t("settings:billing.openFailed"));
    },
  });
}
