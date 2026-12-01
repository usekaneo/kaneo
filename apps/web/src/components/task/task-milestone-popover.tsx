import { Flag, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { OptionMenu } from "@/components/common/option-menu/option-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useCreateMilestone } from "@/hooks/mutations/milestone/use-create-milestone";
import { useUpdateTaskMilestone } from "@/hooks/mutations/task/use-update-task-milestone";
import { useGetMilestones } from "@/hooks/queries/milestone/use-get-milestones";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { toast } from "@/lib/toast";
import type Task from "@/types/task";

type TaskMilestonePopoverProps = {
  task: Task;
  children: React.ReactNode;
};

const NONE = "__none__";
const CREATE = "__create__";

export default function TaskMilestonePopover({
  task,
  children,
}: TaskMilestonePopoverProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { data: milestones = [] } = useGetMilestones(task.projectId);
  const { mutateAsync: updateTaskMilestone } = useUpdateTaskMilestone();
  const { mutateAsync: createMilestone } = useCreateMilestone();
  const { canUpdateTasks, canUpdateProjects } = useWorkspacePermission();

  if (!canUpdateTasks()) return <>{children}</>;

  const current = task.milestoneId ?? null;
  const title = query.trim();
  const canCreate =
    canUpdateProjects() &&
    title !== "" &&
    !milestones.some((milestone) => milestone.title === title);

  const assign = async (milestoneId: string | null) => {
    try {
      await updateTaskMilestone({
        id: task.id,
        projectId: task.projectId,
        milestoneId,
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("tasks:milestone.updateError"),
      );
    }
  };

  const select = async (value: string) => {
    setOpen(false);
    setQuery("");
    if (value !== CREATE) {
      const milestoneId = value === NONE ? null : value;
      if (milestoneId !== current) await assign(milestoneId);
      return;
    }
    try {
      const created = await createMilestone({
        projectId: task.projectId,
        data: { title },
      });
      await assign(created.id);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("tasks:milestone.createError"),
      );
    }
  };

  // Closed milestones are hidden unless the task is still in one.
  const choices = milestones.filter(
    (milestone) => milestone.state === "active" || milestone.id === current,
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <OptionMenu
          label={t("tasks:milestone.label")}
          placeholder={t("tasks:milestone.placeholder")}
          onQueryChange={setQuery}
          options={[
            {
              value: NONE,
              label: t("tasks:milestone.none"),
              selected: current === null,
              pinned: true,
            },
            ...choices.map((milestone) => ({
              value: milestone.id,
              label: milestone.title,
              icon: <Flag className="text-muted-foreground" />,
              selected: milestone.id === current,
              hint:
                milestone.state === "closed"
                  ? t("tasks:milestone.closed")
                  : undefined,
            })),
            ...(canCreate
              ? [
                  {
                    value: CREATE,
                    label: t("tasks:milestone.create", { title }),
                    icon: <Plus />,
                    pinned: true,
                  },
                ]
              : []),
          ]}
          onSelect={(value) => void select(value)}
        />
      </PopoverContent>
    </Popover>
  );
}
