import { useTranslation } from "react-i18next";
import useCreateTaskRelation from "@/hooks/mutations/task-relation/use-create-task-relation";
import useGetTaskRelations from "@/hooks/queries/task-relation/use-get-task-relations";
import { toast } from "@/lib/toast";
import { TaskLinkPicker } from "./task-link-picker";

type SubtaskLinkPickerProps = {
  taskId: string;
  workspaceId: string;
  direction: "parent" | "child";
  onClose: () => void;
};

export function SubtaskLinkPicker({
  taskId,
  workspaceId,
  direction,
  onClose,
}: SubtaskLinkPickerProps) {
  const { t } = useTranslation();
  const relations = useGetTaskRelations(taskId);
  const createRelation = useCreateTaskRelation();
  const excludedIds = new Set(
    (relations.data ?? [])
      .filter((relation) => relation.relationType === "subtask")
      .flatMap((relation) => [relation.sourceTaskId, relation.targetTaskId]),
  );
  excludedIds.add(taskId);

  const handleSelect = async (selectedId: string) => {
    if (createRelation.isPending) return;
    try {
      await createRelation.mutateAsync({
        sourceTaskId: direction === "parent" ? selectedId : taskId,
        targetTaskId: direction === "parent" ? taskId : selectedId,
        relationType: "subtask",
        confirmExisting: true,
      });
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("tasks:subtasks.linkError"),
      );
    }
  };

  return (
    <TaskLinkPicker
      workspaceId={workspaceId}
      label={t(
        direction === "parent"
          ? "tasks:subtasks.chooseParent"
          : "tasks:subtasks.addExisting",
      )}
      placeholder={t("tasks:subtasks.searchPlaceholder")}
      excludedIds={excludedIds}
      isPending={relations.isPending}
      isError={relations.isError}
      isLinking={createRelation.isPending}
      onSelect={(selectedId) => void handleSelect(selectedId)}
      onClose={onClose}
    />
  );
}
