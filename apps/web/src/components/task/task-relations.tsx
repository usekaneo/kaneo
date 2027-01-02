import { useQueryClient } from "@tanstack/react-query";
import { Ban, Link2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CommandFooter } from "@/components/ui/command";
import useCreateTaskRelation from "@/hooks/mutations/task-relation/use-create-task-relation";
import useDeleteTaskRelation from "@/hooks/mutations/task-relation/use-delete-task-relation";
import useGetTaskRelations from "@/hooks/queries/task-relation/use-get-task-relations";
import useWorkspaceById from "@/hooks/queries/workspace/use-workspace-by-id";
import { useGetActiveWorkspaceUsers } from "@/hooks/queries/workspace-users/use-get-active-workspace-users";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { toast } from "@/lib/toast";
import type { RelationKind } from "./sections/relation-tag";
import { SectionAddButton } from "./sections/section-add-button";
import { SectionHeader } from "./sections/section-header";
import { boardLinkSuggestions } from "./board-link-suggestions";
import { TaskLinkPicker } from "./task-link-picker";
import {
  buildRelationLink,
  findParentRelation,
  unpickableTaskIds,
} from "./task-relation-link";
import {
  type RelationPickerMode,
  useRelationPickerStore,
} from "./task-relation-picker-store";
import { TaskRelationRow } from "./task-relation-row";

const relationOrder: Record<RelationKind, number> = {
  blocked_by: 0,
  blocks: 1,
  related: 2,
};

type TaskRelationsProps = {
  taskId: string;
  projectId: string;
  workspaceId: string;
};

export default function TaskRelations({
  taskId,
  projectId,
  workspaceId,
}: TaskRelationsProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [commandOpen, setCommandOpen] = useState(false);
  const [selectedRelationType, setSelectedRelationType] =
    useState<RelationPickerMode>("related");
  const relationRequest = useRelationPickerStore((state) => state.request);
  const clearRelationRequest = useRelationPickerStore((state) => state.clear);

  const {
    data: relations = [],
    isPending: relationsPending,
    isError: relationsFailed,
  } = useGetTaskRelations(taskId);
  const workspace = useWorkspaceById(workspaceId);
  const { data: workspaceUsers } = useGetActiveWorkspaceUsers(
    workspace?.id ?? "",
  );
  const createRelation = useCreateTaskRelation();
  const deleteRelation = useDeleteTaskRelation(taskId);
  const { canUpdateTasks } = useWorkspacePermission();
  const canEdit = canUpdateTasks();

  useEffect(() => {
    if (!relationRequest || relationRequest.taskId !== taskId) return;
    clearRelationRequest();
    if (!canEdit) return;
    setSelectedRelationType(relationRequest.mode);
    setCommandOpen(true);
  }, [relationRequest, taskId, canEdit, clearRelationRequest]);

  const nonSubtaskRelations = relations.filter(
    (rel) => rel.relationType !== "subtask",
  );

  const linkedRelations = nonSubtaskRelations
    .flatMap((rel) => {
      const isSource = rel.sourceTaskId === taskId;
      const linkedTask = isSource ? rel.targetTask : rel.sourceTask;
      if (!linkedTask) return [];
      const kind: RelationKind =
        rel.relationType === "blocks"
          ? isSource
            ? "blocks"
            : "blocked_by"
          : "related";
      return [{ id: rel.id, kind, task: linkedTask }];
    })
    .sort((a, b) => relationOrder[a.kind] - relationOrder[b.kind]);

  const handleLinkTask = async (pickedTaskId: string) => {
    if (createRelation.isPending) return;
    const previousParent =
      selectedRelationType === "parent"
        ? findParentRelation(taskId, relations)
        : undefined;
    try {
      await createRelation.mutateAsync(
        buildRelationLink(selectedRelationType, taskId, pickedTaskId),
      );
      if (previousParent) {
        await deleteRelation.mutateAsync(previousParent.id);
      }
      setCommandOpen(false);
    } catch {
      toast.error(t("tasks:relations.linkError"));
    }
  };

  const handleRemoveRelation = (relationId: string) => {
    deleteRelation.mutate(relationId);
  };

  const getAssignee = (userId: string | null) => {
    if (!userId || !workspaceUsers?.members) return null;
    return workspaceUsers.members.find((member) => member.userId === userId);
  };

  const excludedIds = unpickableTaskIds(
    selectedRelationType,
    taskId,
    relations,
  );
  const totalCount = nonSubtaskRelations.length;

  return (
    <>
      <section className="flex flex-col gap-1">
        <SectionHeader
          title={t("tasks:relations.title")}
          meta={
            totalCount > 0 && (
              <span className="text-muted-foreground text-xs tabular-nums">
                {totalCount}
              </span>
            )
          }
          action={
            canEdit && (
              <SectionAddButton
                aria-label={`${t("tasks:subtasks.addAction")} ${t("tasks:relations.title")}`}
                onClick={() => setCommandOpen(true)}
              />
            )
          }
        />

        <div className="flex flex-col">
          {linkedRelations.map((item) => (
            <TaskRelationRow
              key={item.id}
              linkedTask={item.task}
              kind={item.kind}
              projectId={projectId}
              workspaceId={workspaceId}
              assignee={getAssignee(item.task.userId)?.user}
              canEdit={canEdit}
              onRemove={() => handleRemoveRelation(item.id)}
            />
          ))}

          {totalCount === 0 && (
            <p className="px-2 py-1 text-muted-foreground text-xs">
              {t("tasks:relations.empty")}
            </p>
          )}
        </div>
      </section>

      {commandOpen && (
        <TaskLinkPicker
          workspaceId={workspaceId}
          label={t("tasks:relations.selectTask")}
          placeholder={
            selectedRelationType === "parent"
              ? t("tasks:relations.parentPlaceholder")
              : t("tasks:relations.searchPlaceholder")
          }
          excludedIds={excludedIds}
          getSuggestions={() =>
            boardLinkSuggestions(queryClient, projectId, excludedIds)
          }
          isPending={relationsPending}
          isError={relationsFailed}
          isLinking={createRelation.isPending}
          onSelect={(pickedTaskId) => void handleLinkTask(pickedTaskId)}
          onClose={() => setCommandOpen(false)}
          footer={
            <CommandFooter>
              <div
                className={`flex items-center gap-3 ${selectedRelationType === "parent" ? "hidden" : ""}`}
              >
                <button
                  type="button"
                  className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-md transition-colors ${selectedRelationType === "related" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                  onClick={() => setSelectedRelationType("related")}
                >
                  <Link2 className="size-3" />
                  {t("tasks:relations.related")}
                </button>
                <button
                  type="button"
                  className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-md transition-colors ${selectedRelationType === "blocks" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                  onClick={() => setSelectedRelationType("blocks")}
                >
                  <X className="size-3" />
                  {t("tasks:relations.blocks")}
                </button>
                <button
                  type="button"
                  className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-md transition-colors ${selectedRelationType === "blockedBy" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                  onClick={() => setSelectedRelationType("blockedBy")}
                >
                  <Ban className="size-3" />
                  {t("tasks:relations.blockedBy")}
                </button>
              </div>
              <span className="text-muted-foreground/60">
                {t("tasks:relations.selectTask")}
              </span>
            </CommandFooter>
          }
        />
      )}
    </>
  );
}
