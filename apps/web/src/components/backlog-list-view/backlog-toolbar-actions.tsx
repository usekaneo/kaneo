import { ArrowRight, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/settings/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { type MoveAllProps, useMoveAllPlanned } from "./use-move-all-planned";

type BacklogToolbarActionsProps = MoveAllProps & {
  onPlan: () => void;
};

export function BacklogToolbarActions({
  onPlan,
  project,
  refetch,
}: BacklogToolbarActionsProps) {
  const { t } = useTranslation();
  const planLabel = t("tasks:backlog.plan");
  const moveAllLabel = t("tasks:backlog.moveAllToBoardTooltip");
  const moveAll = useMoveAllPlanned({ project, refetch });

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={planLabel}
              onClick={onPlan}
            />
          }
        >
          <Plus />
        </TooltipTrigger>
        <TooltipContent>{planLabel}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={moveAllLabel}
              disabled={!project || moveAll.dialog.pending}
              onClick={moveAll.request}
            />
          }
        >
          <ArrowRight />
        </TooltipTrigger>
        <TooltipContent>{moveAllLabel}</TooltipContent>
      </Tooltip>
      <ConfirmDialog {...moveAll.dialog} />
    </>
  );
}
