import { useMemo } from "react";
import useGetCustomFieldsByProject from "@/hooks/queries/custom-field/use-get-custom-fields-by-project";
import useGetLabelsByWorkspace from "@/hooks/queries/label/use-get-labels-by-workspace";
import { useGetActiveWorkspaceUsers } from "@/hooks/queries/workspace-users/use-get-active-workspace-users";
import type { KnownReferences } from "@/lib/saved-views/known-references";
import { getTaskAssigneeIds } from "@/lib/task-assignees";
import { UNASSIGNED_ASSIGNEE_FILTER } from "@/lib/task-filters/unassigned-assignee-filter";
import type { ProjectWithTasks } from "@/types/project";

export function useKnownReferences(
  projectId: string,
  workspaceId: string,
  /** The complete board; a partly loaded one would look like deletions. */
  project: ProjectWithTasks | undefined,
): { known: KnownReferences; ready: boolean } {
  const { data: users, isPending: usersPending } =
    useGetActiveWorkspaceUsers(workspaceId);
  const { data: labels, isPending: labelsPending } =
    useGetLabelsByWorkspace(workspaceId);
  const { data: fields, isPending: fieldsPending } =
    useGetCustomFieldsByProject(projectId);

  const known = useMemo(
    () => ({
      statuses: project && new Set(project.columns.map(({ id }) => id)),
      assignees:
        project &&
        users &&
        new Set([
          UNASSIGNED_ASSIGNEE_FILTER,
          ...users.members.map((member) => member.userId),
          // Former members can still be assigned to tasks.
          ...project.columns.flatMap(({ tasks }) =>
            tasks.flatMap(getTaskAssigneeIds),
          ),
        ]),
      labels,
      customFieldIds: fields && new Set(fields.map(({ id }) => id)),
    }),
    [project, users, labels, fields],
  );

  return {
    known,
    // A failed request counts as ready, so it cannot block every view.
    ready: !!project && !usersPending && !labelsPending && !fieldsPending,
  };
}
