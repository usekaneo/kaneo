import { useMutation } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function AiCreditCheckoutNotice({
  status,
  otherWorkspaceId,
  onDismiss,
}: {
  status: "pending" | "paid" | "reversed" | "unknown" | "otherWorkspace";
  otherWorkspaceId?: string;
  onDismiss?: () => void;
}) {
  const { t } = useTranslation();
  const switchWorkspace = useMutation({
    mutationFn: async (organizationId: string) => {
      const { error } = await authClient.organization.setActive({
        organizationId,
      });
      if (error) throw error;
    },
  });
  const messages = {
    pending: t("settings:billing.ai.paymentPending"),
    paid: t("settings:billing.ai.paymentConfirmed"),
    reversed: t("settings:billing.ai.paymentReversed"),
    unknown: t("settings:billing.ai.paymentUnknown"),
    otherWorkspace: t("settings:billing.ai.paymentOtherWorkspace"),
  };

  return (
    <div className="flex flex-wrap items-center gap-2 bg-info/4 px-4 py-2 text-xs">
      <div className="min-w-0 flex-1 space-y-1">
        <p role="status">{messages[status]}</p>
        {switchWorkspace.isError ? (
          <p role="alert" className="text-destructive">
            {t("settings:billing.ai.switchCheckoutWorkspaceError")}
          </p>
        ) : null}
      </div>
      {otherWorkspaceId ? (
        <Button
          variant="outline"
          size="sm"
          loading={switchWorkspace.isPending}
          onClick={() => switchWorkspace.mutate(otherWorkspaceId)}
        >
          {t("settings:billing.ai.switchCheckoutWorkspace")}
        </Button>
      ) : null}
      {onDismiss ? (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("common:actions.close")}
          onClick={onDismiss}
        >
          <X />
        </Button>
      ) : null}
    </div>
  );
}
