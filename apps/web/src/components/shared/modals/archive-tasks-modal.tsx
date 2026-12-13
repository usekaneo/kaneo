import { ArchiveIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/settings/confirm-dialog";
import { useBulkArchiveTasks } from "@/hooks/mutations/task/use-bulk-archive-tasks";
import { toast } from "@/lib/toast";
import type Task from "@/types/task";

type ArchiveTasksModalProps = {
  open: boolean;
  disabled?: boolean;
  onClose: () => void;
  tasks: readonly Pick<Task, "id" | "projectId">[];
};

export function ArchiveTasksModal({
  open,
  disabled = false,
  onClose,
  tasks,
}: ArchiveTasksModalProps) {
  const { t } = useTranslation();
  const { mutateAsync: archive } = useBulkArchiveTasks();
  // Disable the button immediately, before the mutation observer notifies React.
  const [isPending, setIsPending] = useState(false);
  const [shownCount, setShownCount] = useState(tasks.length);
  if (open && !isPending && tasks.length !== shownCount)
    setShownCount(tasks.length);

  const handleConfirm = async () => {
    if (!open || disabled || isPending || !tasks.length) return;
    const taskIds = tasks.map((task) => task.id);
    setIsPending(true);
    try {
      await archive({ projectId: tasks[0].projectId, taskIds });
    } catch {
      toast.error(t("tasks:bulk.archiveError"));
      return;
    } finally {
      setIsPending(false);
    }
    toast.success(t("tasks:archive.success", { count: taskIds.length }), {
      icon: ArchiveIcon,
    });
    onClose();
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isPending) onClose();
      }}
      title={t("tasks:archive.confirmTitle", { count: shownCount })}
      description={t("tasks:archive.confirmDescription")}
      confirmLabel={t("tasks:actions.archive")}
      destructive={false}
      pending={isPending}
      confirmDisabled={disabled || tasks.length === 0}
      onConfirm={handleConfirm}
    />
  );
}
