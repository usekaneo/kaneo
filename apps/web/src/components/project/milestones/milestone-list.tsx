import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "@/components/project/error-message";
import { ConfirmDialog } from "@/components/settings/confirm-dialog";
import { SettingsCard } from "@/components/settings/settings-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCreateMilestone } from "@/hooks/mutations/milestone/use-create-milestone";
import { useDeleteMilestone } from "@/hooks/mutations/milestone/use-delete-milestone";
import { useUpdateMilestone } from "@/hooks/mutations/milestone/use-update-milestone";
import { useGetMilestones } from "@/hooks/queries/milestone/use-get-milestones";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { toast } from "@/lib/toast";
import type { Milestone, MilestoneInput } from "@/types/milestone";
import { AddMilestoneRow } from "./add-milestone-row";
import { MilestoneRow } from "./milestone-row";

type MilestoneListProps = {
  projectId: string;
};

export function MilestoneList({ projectId }: MilestoneListProps) {
  const { t } = useTranslation();
  const { data: milestones = [], isLoading } = useGetMilestones(projectId);
  const { mutateAsync: createMilestone } = useCreateMilestone();
  const { mutateAsync: updateMilestone } = useUpdateMilestone();
  const { mutateAsync: deleteMilestone, isPending: deleting } =
    useDeleteMilestone();
  const { canUpdateProjects } = useWorkspacePermission();
  const canEdit = canUpdateProjects();
  const [pendingDelete, setPendingDelete] = useState<Milestone | null>(null);

  const create = async (title: string) => {
    try {
      await createMilestone({ projectId, data: { title } });
      return true;
    } catch (error) {
      toast.error(
        errorMessage(error, t("settings:projectMilestones.createError")),
      );
      return false;
    }
  };

  const update = async (id: string, data: MilestoneInput) => {
    try {
      await updateMilestone({ id, data });
      return true;
    } catch (error) {
      toast.error(
        errorMessage(error, t("settings:projectMilestones.updateError")),
      );
      return false;
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      await deleteMilestone(pendingDelete.id);
      setPendingDelete(null);
    } catch (error) {
      toast.error(
        errorMessage(error, t("settings:projectMilestones.deleteError")),
      );
    }
  };

  if (isLoading) {
    return (
      <SettingsCard aria-busy="true">
        <div className="flex h-12 items-center px-4">
          <Skeleton className="h-4 w-40" />
        </div>
      </SettingsCard>
    );
  }

  return (
    <>
      <SettingsCard>
        <div
          aria-hidden="true"
          className="flex h-8 items-center gap-2.5 px-4 text-xs text-muted-foreground"
        >
          <span className="flex-1">
            {t("settings:projectMilestones.titleHeader")}
          </span>
          <span className="w-34 shrink-0">
            {t("settings:projectMilestones.dueDateHeader")}
          </span>
          <span className="w-13 shrink-0 text-center">
            {t("settings:projectMilestones.closedHeader")}
          </span>
          <span className="w-7 shrink-0" />
        </div>
        {milestones.length === 0 && !canEdit ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            {t("settings:projectMilestones.empty")}
          </p>
        ) : null}
        {milestones.map((milestone) => (
          <MilestoneRow
            key={milestone.id}
            milestone={milestone}
            canEdit={canEdit}
            onUpdate={(data) => update(milestone.id, data)}
            onDelete={() => setPendingDelete(milestone)}
          />
        ))}
        {canEdit ? <AddMilestoneRow onCreate={create} /> : null}
      </SettingsCard>
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={t("settings:projectMilestones.deleteTitle", {
          name: pendingDelete?.title ?? "",
        })}
        description={t("settings:projectMilestones.deleteDescription")}
        confirmLabel={t("settings:projectMilestones.deleteConfirm")}
        pendingLabel={t("common:actions.deleting")}
        pending={deleting}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}
