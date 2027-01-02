import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/settings/confirm-dialog";
import type { SavedView } from "@/fetchers/saved-view";
import { useDeleteSavedView } from "@/hooks/mutations/saved-view/use-delete-saved-view";

type DeleteSavedViewDialogProps = {
  projectId: string;
  view: SavedView;
  open: boolean;
  onClose: () => void;
};

export function DeleteSavedViewDialog({
  projectId,
  view,
  open,
  onClose,
}: DeleteSavedViewDialogProps) {
  const { t } = useTranslation();
  const remove = useDeleteSavedView(projectId);

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !remove.isPending) onClose();
      }}
      title={t("tasks:savedViews.deleteTitle", { name: view.name })}
      description={t("tasks:savedViews.deleteDescription")}
      confirmLabel={t("common:actions.delete")}
      pendingLabel={t("common:actions.deleting")}
      pending={remove.isPending}
      onConfirm={() => remove.mutate(view.id, { onSettled: onClose })}
    />
  );
}
