import { Tag } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { TaskLabelsContextMenuItems } from "./task-labels-context-menu-items";

export function TaskLabelsContextMenu({
  taskId,
  workspaceId,
}: {
  taskId: string;
  workspaceId: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <ContextMenuSub open={open} onOpenChange={setOpen}>
      <ContextMenuSubTrigger>
        <Tag className="size-3.5 text-muted-foreground" />
        <span>{t("tasks:properties.labels")}</span>
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="w-56">
        {open && (
          <TaskLabelsContextMenuItems
            taskId={taskId}
            workspaceId={workspaceId}
          />
        )}
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}
