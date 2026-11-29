import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import { useUpdateTask } from "./use-update-task";

const patch = vi.hoisted(() => vi.fn());
vi.mock("@kaneo/libs", () => ({
  client: { task: { ":id": { $patch: patch } } },
}));

it("sends only date fields and settles after the board cache refreshes", async () => {
  const queryClient = new QueryClient();
  const queryKey = ["tasks", "project-1"];
  const changes = {
    startDate: "2026-08-13T09:30:00.000Z",
    dueDate: "2026-08-15T16:45:00.000Z",
  };
  const task = { id: "task-1", projectId: "project-1", ...changes };
  const refreshed = { tasks: [task] };
  let resolveRefetch!: (board: typeof refreshed) => void;
  const refetch = new Promise<typeof refreshed>((resolve) => {
    resolveRefetch = resolve;
  });
  const queryFn = vi.fn(() => refetch);
  const settled = vi.fn();
  patch.mockResolvedValue(Response.json(task));
  queryClient.setQueryData(queryKey, { tasks: [] });

  const { result, unmount } = renderHook(
    () => {
      useQuery({ queryKey, queryFn, staleTime: Infinity });
      return useUpdateTask();
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    },
  );

  try {
    let mutation!: Promise<unknown>;
    act(() => {
      mutation = result.current.mutateAsync({ taskId: task.id, changes });
      void mutation.then(settled);
    });
    await waitFor(() => expect(queryFn).toHaveBeenCalledOnce());
    expect(settled).not.toHaveBeenCalled();
    const [request] = patch.mock.calls[0];
    expect(request.param).toEqual({ id: task.id });
    expect(JSON.parse(JSON.stringify(request.json))).toEqual(changes);

    await act(async () => {
      resolveRefetch(refreshed);
      await mutation;
    });
    expect(settled).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(queryKey)).toEqual(refreshed);
  } finally {
    unmount();
    queryClient.clear();
  }
});
