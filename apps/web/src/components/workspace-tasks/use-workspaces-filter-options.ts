import { type UseQueryResult, useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import getLabelsByWorkspace from "@/fetchers/label/get-label-by-workspace";
import getActiveWorkspaceUsers from "@/fetchers/workspace-user/get-active-workspace-users";
import { localeCompareSort } from "@/lib/format";

type Members = Awaited<ReturnType<typeof getActiveWorkspaceUsers>>;
type Labels = Awaited<ReturnType<typeof getLabelsByWorkspace>>;

// Module-level so useQueries keeps the combined result stable between renders.
const combineMembers = (results: UseQueryResult<Members>[]) =>
  results.map((result) => result.data);
const combineLabels = (results: UseQueryResult<Labels>[]) => ({
  data: results.map((result) => result.data),
  isPending: results.some((result) => result.isPending),
});

/**
 * Members and labels of several workspaces, for filters on a board that spans
 * them. Shares the cache keys of the single-workspace hooks. A workspace whose
 * members or labels fail to load is left out rather than failing the board.
 */
export function useWorkspacesFilterOptions(workspaceIds: string[]) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language;
  const memberData = useQueries({
    queries: workspaceIds.map((workspaceId) => ({
      queryKey: ["active-workspace-users", workspaceId],
      queryFn: () => getActiveWorkspaceUsers({ workspaceId }),
    })),
    combine: combineMembers,
  });
  const labelResult = useQueries({
    queries: workspaceIds.map((workspaceId) => ({
      queryKey: ["labels", workspaceId],
      queryFn: () => getLabelsByWorkspace({ workspaceId }),
    })),
    combine: combineLabels,
  });

  const members = useMemo(() => {
    const byUser = new Map<string, Members["members"][number]>();
    for (const data of memberData) {
      for (const member of data?.members ?? []) {
        if (!byUser.has(member.userId)) byUser.set(member.userId, member);
      }
    }
    return [...byUser.values()];
  }, [memberData]);

  // The current workspace's labels come first and the sort is stable, so a
  // label group keeps its id from a workspace that is on the board.
  const labels = useMemo(
    () =>
      labelResult.data
        .flatMap((data) => data ?? [])
        .sort((a, b) => localeCompareSort(a.name, b.name, locale)),
    [labelResult.data, locale],
  );

  return { members, labels, labelsPending: labelResult.isPending };
}
