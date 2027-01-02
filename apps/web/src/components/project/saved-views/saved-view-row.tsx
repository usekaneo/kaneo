import { Check, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { RowActionsMenu } from "@/components/settings/row-actions-menu";
import { Button } from "@/components/ui/button";

type SavedViewRowProps = {
  name: string;
  /** The board already shows exactly this view. */
  active: boolean;
  canOpen: boolean;
  onOpen: () => void;
  onRename: () => void;
  onUpdate: () => void;
  onDelete: () => void;
};

export function SavedViewRow({
  name,
  active,
  canOpen,
  onOpen,
  onRename,
  onUpdate,
  onDelete,
}: SavedViewRowProps) {
  const { t } = useTranslation();

  return (
    <li className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        aria-current={active || undefined}
        disabled={!canOpen}
        className="min-w-0 flex-1 justify-start px-2 font-normal"
        onClick={onOpen}
      >
        <span className="truncate">{name}</span>
        {active && <Check className="ml-auto" aria-hidden="true" />}
      </Button>
      <RowActionsMenu
        label={t("tasks:savedViews.actions", { name })}
        actions={[
          {
            id: "rename",
            label: t("tasks:savedViews.rename"),
            icon: Pencil,
            onSelect: onRename,
          },
          {
            id: "update",
            label: t("tasks:savedViews.update"),
            icon: RefreshCw,
            onSelect: onUpdate,
            disabled: active,
          },
          {
            id: "delete",
            label: t("common:actions.delete"),
            icon: Trash2,
            onSelect: onDelete,
            destructive: true,
          },
        ]}
      />
    </li>
  );
}
