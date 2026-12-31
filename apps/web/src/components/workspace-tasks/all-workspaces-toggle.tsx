import { Layers } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import type { WorkspaceBoardScope } from "./workspace-board-scope";

type AllWorkspacesToggleProps = {
  scope: WorkspaceBoardScope;
  onChange: (scope: WorkspaceBoardScope) => void;
};

export default function AllWorkspacesToggle({
  scope,
  onChange,
}: AllWorkspacesToggleProps) {
  const { t } = useTranslation();
  const label = t("workspace:tasks.allWorkspaces");
  const checked = scope === "all";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-pressed={checked}
            aria-label={label}
            onClick={() => onChange(checked ? "workspace" : "all")}
            className={cn(checked && "bg-accent")}
          />
        }
      >
        <Layers />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
