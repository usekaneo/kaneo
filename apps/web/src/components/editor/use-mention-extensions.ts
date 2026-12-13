import { KaneoMention } from "@kaneo/editor";
import { useLayoutEffect, useMemo, useRef } from "react";
import type { MentionMember } from "@/components/task/extensions/mention-list";
import { MentionSuggestion } from "@/components/task/extensions/mention-suggestion";
import useActiveWorkspace from "@/hooks/queries/workspace/use-active-workspace";
import { useGetActiveWorkspaceUsers } from "@/hooks/queries/workspace-users/use-get-active-workspace-users";
import useGetProjectMembers from "@/hooks/queries/workspace-users/use-get-project-members";

export function useMentionExtensions(
  projectId: string | undefined,
  enabled: boolean,
  taskWorkspaceId?: string,
) {
  const { data: workspace, isLoading } = useActiveWorkspace();
  const activeWorkspaceId = isLoading ? "" : (workspace?.id ?? "");
  const workspaceId = enabled ? (taskWorkspaceId ?? activeWorkspaceId) : "";
  const { data: workspaceUsers } = useGetActiveWorkspaceUsers(
    projectId ? "" : workspaceId,
  );
  const { data: projectMembers } = useGetProjectMembers({
    workspaceId,
    projectId: projectId ?? "",
  });

  // The editor survives project changes and member refetches.
  const members = useRef<MentionMember[]>([]);
  useLayoutEffect(() => {
    if (!workspaceId) {
      members.current = [];
      return;
    }
    members.current = projectId
      ? (projectMembers ?? []).map((member) => ({
          id: member.id,
          label: member.name || member.email,
          image: member.image,
        }))
      : (workspaceUsers?.members ?? []).map((member) => ({
          id: member.userId,
          label: member.user?.name ?? member.user?.email ?? "",
          image: member.user?.image ?? null,
        }));
  }, [workspaceId, projectId, projectMembers, workspaceUsers]);

  return useMemo(
    () => [
      KaneoMention,
      MentionSuggestion.configure({ getMembers: () => members.current }),
    ],
    [],
  );
}
