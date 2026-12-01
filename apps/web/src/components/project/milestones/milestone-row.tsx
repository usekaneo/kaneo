import { Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { InlineNameInput } from "@/components/project/inline-name-input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { Milestone, MilestoneInput } from "@/types/milestone";
import { milestoneDateValue } from "./milestone-date";

type MilestoneRowProps = {
  milestone: Milestone;
  canEdit: boolean;
  onUpdate: (data: MilestoneInput) => Promise<boolean>;
  onDelete: () => void;
};

export function MilestoneRow({
  milestone,
  canEdit,
  onUpdate,
  onDelete,
}: MilestoneRowProps) {
  const { t } = useTranslation();

  return (
    <div className="group/row flex h-12 items-center gap-2.5 bg-card px-4">
      <InlineNameInput
        name={milestone.title}
        label={t("settings:projectMilestones.renameAria", {
          name: milestone.title,
        })}
        readOnly={!canEdit}
        onRename={(title) => onUpdate({ title })}
      />
      <input
        type="date"
        value={milestoneDateValue(milestone.dueDate)}
        disabled={!canEdit}
        aria-label={t("settings:projectMilestones.dueDateAria", {
          name: milestone.title,
        })}
        onChange={(event) =>
          void onUpdate({ dueDate: event.target.value || null })
        }
        className="h-7.5 w-34 shrink-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24 disabled:opacity-64 dark:bg-input/32"
      />
      <div className="flex w-13 shrink-0 justify-center">
        <Switch
          checked={milestone.state === "closed"}
          disabled={!canEdit}
          onCheckedChange={(closed) =>
            void onUpdate({ state: closed ? "closed" : "active" })
          }
          aria-label={t("settings:projectMilestones.closeAria", {
            name: milestone.title,
          })}
        />
      </div>
      <div className="flex w-7 shrink-0 justify-center">
        {canEdit ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("settings:projectMilestones.deleteAria", {
              name: milestone.title,
            })}
            onClick={onDelete}
            className="text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100"
          >
            <Trash2 aria-hidden="true" className="size-3.5" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
