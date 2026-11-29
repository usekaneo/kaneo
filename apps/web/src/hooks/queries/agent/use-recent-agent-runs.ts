import { isAgentCodeJobActive } from "@/lib/agent-code-job-status";
import { useQuery } from "@tanstack/react-query";
import getRecentAgentRuns from "@/fetchers/agent/get-recent-agent-runs";
import { isAgentRunActive } from "@/lib/agent-run-status";
import { agentQueryKeys } from "./agent-query-keys";

function useRecentAgentRuns(workspaceId: string) {
  return useQuery({
    queryKey: agentQueryKeys.recentRuns(workspaceId),
    // Sending a follow-up invalidates this list while its route is unmounted.
    refetchOnMount: true,
    refetchInterval: ({ state }) => {
      if (
        state.data?.some(
          (run) =>
            isAgentRunActive(run.status) ||
            run.jobs.some((job) => isAgentCodeJobActive(job.status)),
        )
      )
        return 5000;
      // Updates to other people's shared runs are not sent on the owner socket.
      return state.data?.some((run) => run.shared) ? 30000 : false;
    },
    queryFn: () => getRecentAgentRuns(workspaceId),
  });
}

export default useRecentAgentRuns;
