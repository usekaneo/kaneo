import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/settings/confirm-dialog";

type ArchiveTasksModalProps = {
  open: boolean;
  disabled?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  taskCount: number;
};

export function ArchiveTasksModal({
  open,
  disabled = false,
  onClose,
  onConfirm,
  taskCount,
}: ArchiveTasksModalProps) {
  const { t } = useTranslation();
  // Disable confirmation before the mutation observer reports its pending state.
  const [pending, setPending] = useState(false);
  const [shownCount, setShownCount] = useState(taskCount);
  if (open && !pending && taskCount !== shownCount) setShownCount(taskCount);

  const confirm = async () => {
    if (!open || disabled || pending || !taskCount) return;
    setPending(true);
    try {
      await onConfirm();
    } finally {
      setPending(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={t("tasks:archive.confirmTitle", { count: shownCount })}
      description={t("tasks:archive.confirmDescription")}
      confirmLabel={t("tasks:actions.archive")}
      destructive={false}
      pending={pending}
      confirmDisabled={disabled || !taskCount}
      onConfirm={confirm}
    />
  );
}
