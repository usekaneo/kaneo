import { FolderPlusIcon, PencilIcon } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import useCreateProjectGroup from "@/hooks/mutations/project-group/use-create-project-group";
import useUpdateProjectGroup from "@/hooks/mutations/project-group/use-update-project-group";
import { toast } from "@/lib/toast";
import type { ProjectGroup } from "@/types/project-group";

type ProjectGroupNameDialogProps = {
  open: boolean;
  workspaceId: string;
  // Omitted when creating a group.
  group?: ProjectGroup | null;
  onClose: () => void;
};

export function ProjectGroupNameDialog({
  open,
  workspaceId,
  group,
  onClose,
}: ProjectGroupNameDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(group?.name ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { mutateAsync: createGroup } = useCreateProjectGroup();
  const { mutateAsync: updateGroup } = useUpdateProjectGroup();

  useEffect(() => {
    if (open) setName(group?.name ?? "");
  }, [open, group]);

  const trimmed = name.trim();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed || isSubmitting) return;

    setIsSubmitting(true);
    try {
      if (group) {
        await updateGroup({ id: group.id, name: trimmed });
        toast.success(t("navigation:projectGroups.renamedToast"), {
          icon: PencilIcon,
        });
      } else {
        await createGroup({ workspaceId, name: trimmed });
        toast.success(t("navigation:projectGroups.createdToast"), {
          icon: FolderPlusIcon,
        });
      }
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t(
              group
                ? "navigation:projectGroups.renameError"
                : "navigation:projectGroups.createError",
            ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-w-sm">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {t(
                group
                  ? "navigation:projectGroups.renameTitle"
                  : "navigation:projectGroups.createTitle",
              )}
            </DialogTitle>
            <DialogDescription>
              {t(
                group
                  ? "navigation:projectGroups.renameDescription"
                  : "navigation:projectGroups.createDescription",
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="px-6 pb-4">
            <Input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("navigation:projectGroups.namePlaceholder")}
              aria-label={t("navigation:projectGroups.nameLabel")}
              maxLength={60}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              {t("common:actions.cancel")}
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={!trimmed}
              loading={isSubmitting}
            >
              {t(
                group
                  ? "navigation:projectGroups.renameAction"
                  : "navigation:projectGroups.createAction",
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
