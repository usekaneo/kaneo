import { useInfiniteQuery } from "@tanstack/react-query";

import type { AgentRunStatus } from "@/lib/api/agent-types";

import { agentKey, isAgentActive } from "./queries";

const pageSize = 20;

export function useAgentPages<T extends { id: string; status: AgentRunStatus }>(
  workspaceId: string,
  key: string,
  load: (offset: number) => Promise<T[]>,
  watch: boolean,
  enabled = true,
) {
  const query = useInfiniteQuery({
    queryKey: [...agentKey(workspaceId), "pages", key],
    queryFn: ({ pageParam }) => load(pageParam),
    initialPageParam: 0,
    getNextPageParam: (page, _, offset) =>
      page.length === pageSize && offset < 10000
        ? offset + pageSize
        : undefined,
    enabled,
    retry: false,
    refetchInterval: ({ state }) =>
      state.data?.pages[0]?.some((run) => isAgentActive(run.status))
        ? 2000
        : watch
          ? 15000
          : false,
  });
  const items = new Map<string, T>();
  for (const page of query.data?.pages ?? []) {
    for (const item of page) {
      if (!items.has(item.id)) items.set(item.id, item);
    }
  }
  return { ...query, items: [...items.values()] };
}
