import { useNavigate } from "@tanstack/react-router";
import { CornerDownRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import type Task from "@/types/task";
import { stopCardEvents } from "./stop-card-events";
import { taskChipClass } from "./task-chip-class";

export function TaskParentIndicators({
  parents,
  workspaceId,
}: {
  parents: Task["subtaskParents"];
  workspaceId: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  if (!parents?.length) return null;

  return (
    <div className="mt-2 flex flex-wrap gap-1">
      {parents.map((parent) => {
        const label = t("tasks:subtasks.parentIndicator", {
          title: parent.title,
        });
        return (
          <Tooltip key={parent.id}>
            <TooltipTrigger
              type="button"
              aria-label={label}
              className={taskChipClass}
              {...stopCardEvents}
              onKeyDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                void navigate({
                  to: "/dashboard/workspace/$workspaceId/project/$projectId/task/$taskId",
                  params: {
                    workspaceId,
                    projectId: parent.projectId,
                    taskId: parent.id,
                  },
                });
              }}
            >
              <CornerDownRight className="size-3.5" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup>{label}</TooltipPopup>
          </Tooltip>
        );
      })}
    </div>
  );
}
