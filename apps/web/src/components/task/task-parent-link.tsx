import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Unlink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import useGetProject from "@/hooks/queries/project/use-get-project";

type TaskParentLinkProps = {
  parent: {
    id: string;
    projectId: string;
    number: number | null;
    title: string;
  };
  projectId: string;
  workspaceId: string;
  canEdit: boolean;
  unlinkPending: boolean;
  onUnlink: () => void;
};

export function TaskParentLink({
  parent,
  projectId,
  workspaceId,
  canEdit,
  unlinkPending,
  onUnlink,
}: TaskParentLinkProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: project } = useGetProject({
    id: parent.projectId,
    workspaceId,
  });

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        className="flex w-fit min-w-0 items-center gap-1.5 rounded-sm text-muted-foreground text-xs outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() =>
          navigate({
            to: "/dashboard/workspace/$workspaceId/project/$projectId/task/$taskId",
            params: {
              workspaceId,
              projectId: parent.projectId,
              taskId: parent.id,
            },
          })
        }
      >
        <ArrowUpRight className="size-3 shrink-0" />
        <span className="shrink-0">{t("tasks:detail.subtaskOf")}</span>
        {project?.slug && parent.number != null && (
          <span className="shrink-0 font-mono">
            {project.slug}-{parent.number}
          </span>
        )}
        <span className="truncate font-medium text-foreground/80">
          {parent.title}
        </span>
        {project?.name && parent.projectId !== projectId && (
          <span className="max-w-2/5 shrink-0 truncate">{project.name}</span>
        )}
      </button>
      {canEdit && (
        <Button
          variant="ghost"
          size="icon-xs"
          title={t("tasks:subtasks.unlink")}
          aria-label={t("tasks:subtasks.removeParent", { title: parent.title })}
          disabled={unlinkPending}
          onClick={onUnlink}
        >
          <Unlink className="size-3" />
        </Button>
      )}
    </div>
  );
}
