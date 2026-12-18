import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import getRecentAgentRuns from "@/fetchers/agent/get-recent-agent-runs";
import type { RecentAgentRun } from "@/types/agent";
import { agentQueryKeys } from "./agent-query-keys";
import useRecentAgentRuns from "./use-recent-agent-runs";

vi.mock("@/fetchers/agent/get-recent-agent-runs", () => ({ default: vi.fn() }));

it("refreshes recent runs on return after sending a follow-up", async () => {
  const workspaceId = "workspace";
  const followUp = {
    id: "follow-up",
    conversationId: "conversation",
    projectId: null,
    prompt: "Continue the discussion",
    status: "completed",
    pendingProposals: 0,
    appliedProposals: 0,
    shared: false,
    owner: { id: "user", name: "Reviewer", image: null },
    createdAt: "2026-11-28T12:00:00.000Z",
    finishedAt: "2026-11-28T12:00:01.000Z",
    jobs: [],
  } satisfies RecentAgentRun;
  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnMount: false, staleTime: Infinity } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  vi.mocked(getRecentAgentRuns)
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([followUp]);

  const first = renderHook(() => useRecentAgentRuns(workspaceId), { wrapper });
  await waitFor(() => expect(first.result.current.data).toEqual([]));
  first.unmount();
  await client.invalidateQueries({
    queryKey: agentQueryKeys.recentRuns(workspaceId),
  });
  expect(getRecentAgentRuns).toHaveBeenCalledOnce();

  const returning = renderHook(() => useRecentAgentRuns(workspaceId), {
    wrapper,
  });
  await waitFor(() =>
    expect(returning.result.current.data).toEqual([followUp]),
  );
  returning.unmount();
  client.clear();
});
