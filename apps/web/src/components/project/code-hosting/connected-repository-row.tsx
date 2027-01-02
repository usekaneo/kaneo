import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";
import { IntegrationStatusBadge } from "@/components/project/integrations/integration-status-badge";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

export type ConnectedRepository = {
  id: string;
  name: string;
  isActive: boolean;
  panel: ReactNode;
};

type ConnectedRepositoryRowProps = {
  repository: ConnectedRepository;
  defaultOpen: boolean;
};

export function ConnectedRepositoryRow({
  repository,
  defaultOpen,
}: ConnectedRepositoryRowProps) {
  return (
    <Collapsible defaultOpen={defaultOpen}>
      <CollapsibleTrigger className="group flex w-full items-center gap-2 px-4 py-3 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        <ChevronRightIcon
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-90"
        />
        <span className="min-w-0 truncate font-mono text-[13px]">
          {repository.name}
        </span>
        <IntegrationStatusBadge
          state={repository.isActive ? "connected" : "paused"}
        />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="border-t border-border">{repository.panel}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
