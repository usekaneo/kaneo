import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import useCreateTask from "@/hooks/mutations/task/use-create-task";
import useCreateTaskRelation from "@/hooks/mutations/task-relation/use-create-task-relation";
import { isComposing } from "@/lib/is-composing";
import { toast } from "@/lib/toast";

type AddSubtaskProps = {
  taskId: string;
  projectId: string;
  status?: string;
  onClose: () => void;
};

export function AddSubtask({
  taskId,
  projectId,
  status,
  onClose,
}: AddSubtaskProps) {
  const { t } = useTranslation();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [unlinkedId, setUnlinkedId] = useState<string>();
  const createTask = useCreateTask();
  const createRelation = useCreateTaskRelation();
  const canSubmit = !saving && !!title.trim() && !!(status || unlinkedId);

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    let childId = unlinkedId;
    try {
      if (!childId) {
        if (!status) return;
        const child = await createTask.mutateAsync({
          title: title.trim(),
          description: "",
          projectId,
          status,
          priority: "no-priority",
        });
        childId = child.id;
      }
      await createRelation.mutateAsync({
        sourceTaskId: taskId,
        targetTaskId: childId,
        relationType: "subtask",
        confirmExisting: true,
      });
      onClose();
    } catch {
      // Creating and linking are separate requests. Retry only the failed step.
      setUnlinkedId(childId);
      toast.error(
        childId
          ? t("tasks:relations.linkError")
          : t("tasks:subtasks.createError"),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-2 px-1 pt-1">
      <Input
        size="sm"
        placeholder={t("tasks:subtasks.inputPlaceholder")}
        value={title}
        readOnly={saving || !!unlinkedId}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (isComposing(e.nativeEvent)) return;
          if (e.key === "Enter") {
            e.preventDefault();
            void submit();
          }
          if (e.key === "Escape") {
            e.stopPropagation();
            if (!saving) onClose();
          }
        }}
        autoFocus
      />
      <Button type="button" size="xs" onClick={submit} disabled={!canSubmit}>
        {unlinkedId
          ? t("common:error.tryAgain")
          : t("tasks:subtasks.addAction")}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={onClose}
        disabled={saving}
      >
        {t("common:actions.cancel")}
      </Button>
    </div>
  );
}
