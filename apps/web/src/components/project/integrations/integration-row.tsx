import { DisabledIntegrationDisconnect } from "./disabled-integration-disconnect";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { IntegrationStatus } from "@/components/project/integrations/get-integration-status";
import type { IntegrationDefinition } from "@/components/project/integrations/integration-definitions";
import { IntegrationStatusBadge } from "@/components/project/integrations/integration-status-badge";
import { integrationTriggerLabel } from "@/components/project/integrations/integration-trigger-label";
import { SettingsIconTile } from "@/components/settings/settings-icon-tile";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/cn";

type IntegrationRowProps = {
  disabled?: boolean;
  onRetry: () => void;
  integration: IntegrationDefinition;
  projectId: string;
  status: IntegrationStatus | undefined;
};

export function IntegrationRow({
  integration,
  onRetry,
  projectId,
  status,
  disabled = false,
}: IntegrationRowProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const name =
    typeof integration.name === "string"
      ? integration.name
      : t(integration.name.key);
  const state = status?.state ?? "loading";
  const isSetUp = state === "connected" || state === "paused";

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className="flex items-center gap-3.5 px-4 py-3.5">
        <SettingsIconTile className="text-foreground">
          <integration.icon
            aria-hidden="true"
            className={cn("size-4", integration.iconClassName)}
          />
        </SettingsIconTile>
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-medium">{name}</p>
            <IntegrationStatusBadge state={state} />
          </div>
          {disabled ? (
            <p className="text-xs text-muted-foreground">
              {t("settings:projectIntegrations.turnedOffByAdmin")}
            </p>
          ) : isSetUp && status?.detail ? (
            <p className="truncate font-mono text-xs text-muted-foreground">
              {status.detail}
            </p>
          ) : (
            <p className="line-clamp-2 text-xs text-muted-foreground">
              {t(integration.descriptionKey)}
            </p>
          )}
        </div>
        {disabled ? (
          <DisabledIntegrationDisconnect
            integrationId={integration.id}
            projectId={projectId}
            name={name}
          />
        ) : state === "unavailable" && !open ? (
          <Button
            className="w-24 shrink-0"
            onClick={onRetry}
            size="sm"
            type="button"
            variant="outline"
          >
            {t("common:error.tryAgain")}
          </Button>
        ) : (
          <CollapsibleTrigger
            disabled={state === "loading" && !open}
            className={buttonVariants({
              variant: "outline",
              size: "sm",
              className: "w-24 shrink-0",
            })}
          >
            {t(integrationTriggerLabel(state, open))}
          </CollapsibleTrigger>
        )}
      </div>
      {!disabled ? (
        <CollapsiblePanel>
          <div className="border-t border-border bg-muted/30">
            <integration.Settings key={projectId} projectId={projectId} />
          </div>
        </CollapsiblePanel>
      ) : null}
    </Collapsible>
  );
}
