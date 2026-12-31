import { Link } from "@tanstack/react-router";
import { ArchiveRestore } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import icons from "@/constants/project-icons";
import useArchiveProject from "@/hooks/mutations/project/use-archive-project";
import useGetProjects from "@/hooks/queries/project/use-get-projects";
import { toast } from "@/lib/toast";

export function ArchivedProjects({
  workspaceId,
  canRestore,
}: {
  workspaceId: string;
  canRestore: boolean;
}) {
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useGetProjects(
    { workspaceId, includeArchived: true },
    true,
  );
  const restore = useArchiveProject();

  if (isLoading)
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        {t("common:empty.loading")}
      </p>
    );
  if (isError)
    return (
      <div role="alert" className="flex items-center gap-3 p-4 text-sm">
        {t("workspace:home.projects.loadError")}
        <Button size="sm" variant="outline" onClick={() => void refetch()}>
          {t("workspace:projects.retry")}
        </Button>
      </div>
    );

  const archived = data?.filter((project) => project.archivedAt);
  if (!archived?.length)
    return (
      <p
        role="status"
        className="p-8 text-center text-sm text-muted-foreground"
      >
        {t("workspace:projects.noArchived")}
      </p>
    );

  return (
    <ul className="divide-y">
      {archived.map(({ id, name, icon }) => {
        const Icon = icons[icon as keyof typeof icons] || icons.Layout;
        return (
          <li key={id} className="flex items-center gap-3 px-4 py-3">
            <Link
              to="/dashboard/workspace/$workspaceId/project/$projectId/board"
              params={{ workspaceId, projectId: id }}
              className="flex min-w-0 flex-1 items-center gap-3 text-sm font-medium hover:underline"
            >
              <Icon className="size-5 shrink-0 text-muted-foreground" />
              <span className="truncate">{name}</span>
            </Link>
            {canRestore && (
              <Button
                variant="outline"
                size="sm"
                disabled={restore.isPending}
                loading={restore.isPending && restore.variables?.id === id}
                onClick={() =>
                  restore.mutate(
                    { id, action: "unarchive" },
                    {
                      onSuccess: () =>
                        toast.success(t("workspace:projects.restored")),
                      onError: (error) => toast.error(error.message),
                    },
                  )
                }
              >
                <ArchiveRestore />
                {t("workspace:projects.restore")}
                <span className="sr-only"> {name}</span>
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
