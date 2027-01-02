import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import { useUpdateTaskAssignee } from "./use-update-task-assignee";

const updated = {
  id: "task-1",
  projectId: "project-1",
  title: "Write copy",
  status: "to-do",
  userId: "ada",
  assignees: [{ id: "ada", name: "Ada", image: null }],
};
vi.mock("@/fetchers/task/update-task-assignee", () => ({
  default: async () => updated,
}));
vi.mock("@/fetchers/task/get-task", () => ({ default: async () => updated }));
vi.mock("@/fetchers/label/get-labels-by-task", () => ({
  default: async () => [],
}));

it("adds the task to an open board whose assignee filter it now matches", async () => {
  const client = new QueryClient();
  const queryKey = ["workspace-board", "w", { assigneeIds: "ada" }];
  const board = {
    projects: [{ id: "project-1" }],
    columns: [{ id: "to-do", slug: "to-do", isFinal: false, tasks: [] }],
  };
  client.setQueryData(queryKey, board);
  const { result } = renderHook(
    () => {
      useQuery({ queryKey, enabled: false });
      return useUpdateTaskAssignee();
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );

  await act(() =>
    result.current.mutateAsync({ task: updated, change: { add: "ada" } }),
  );

  await waitFor(() =>
    expect(
      client.getQueryData<typeof board>(queryKey)?.columns[0].tasks,
    ).toMatchObject([{ id: "task-1" }]),
  );
  client.clear();
});
