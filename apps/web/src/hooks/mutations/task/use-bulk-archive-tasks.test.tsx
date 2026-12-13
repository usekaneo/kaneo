import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useBulkArchiveTasks } from "./use-bulk-archive-tasks";

const archive = vi.hoisted(() => vi.fn());
vi.mock("@/fetchers/task/bulk-operation", () => ({ default: archive }));

afterEach(cleanup);

const expectedColumn = {
  projectId: "p",
  workspaceId: "w",
  columnId: "c",
  name: "Done",
  slug: "done",
};

it.each(["success", "conflict", "partial"])(
  "waits for the confirmed board and refreshes the other relation endpoint on %s",
  async (outcome) => {
    const client = new QueryClient({
      defaultOptions: { queries: { refetchOnMount: false, retry: false } },
    });
    const key = ["tasks", "p"];
    client.setQueryData(key, "old");
    client.setQueryData(["tasks", "other"], "other");
    const related = ["task-relations", "parent"];
    const reload = vi.fn().mockResolvedValue([
      {
        sourceTaskId: "parent",
        targetTaskId: "a",
        targetTask: { status: "archived" },
      },
    ]);
    client.setQueryDefaults(related, { queryFn: reload });
    client.setQueryData(related, [
      {
        sourceTaskId: "parent",
        targetTaskId: "a",
        targetTask: { status: "done" },
      },
    ]);
    const untouched = [
      ["task-relations", "project", "p"],
      ["task-relations", "unrelated"],
      ["task", "unrelated"],
      ["activities", "unrelated"],
    ];
    for (const queryKey of untouched)
      client.setQueryData(queryKey, [
        { sourceTaskId: "other", targetTaskId: "different" },
      ]);
    let finish!: (board: string) => void;
    const fetchBoard = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    const { result, unmount } = renderHook(
      () => {
        useQuery({ queryKey: key, queryFn: fetchBoard, staleTime: Infinity });
        return useBulkArchiveTasks();
      },
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    if (outcome === "conflict")
      archive.mockRejectedValueOnce(new Error("Column changed"));
    else
      archive.mockResolvedValueOnce({
        success: true,
        updatedCount: outcome === "success" ? 2 : 1,
      });
    const onSettled = vi.fn();
    act(() =>
      result.current.mutate(
        { taskIds: ["a", "b"], expectedColumn },
        { onSettled },
      ),
    );
    try {
      await waitFor(() => expect(fetchBoard).toHaveBeenCalledOnce());
      expect(onSettled).not.toHaveBeenCalled();
      expect(reload).toHaveBeenCalledOnce();
      expect(client.getQueryState(["tasks", "other"])?.isInvalidated).toBe(
        false,
      );
      for (const queryKey of untouched)
        expect(client.getQueryState(queryKey)?.isInvalidated).toBe(false);
      act(() => finish("fresh"));
      await waitFor(() => expect(onSettled).toHaveBeenCalledOnce());
      expect(client.getQueryData(key)).toBe("fresh");
      expect(result.current.isError).toBe(outcome !== "success");
      if (outcome !== "success")
        expect(result.current.error?.message).toBe(
          outcome === "conflict"
            ? "Column changed"
            : "Not all requested tasks were archived",
        );
    } finally {
      finish?.("fresh");
      unmount();
      client.clear();
    }
  },
);

it("uses a fixed number of cache scans and preserves unscoped archive refreshes", async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const { result, unmount } = renderHook(useBulkArchiveTasks, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  const taskIds = Array.from({ length: 250 }, (_, i) => String(i));
  try {
    archive.mockResolvedValueOnce({ success: true, updatedCount: 1 });
    await act(async () => {
      await result.current.mutateAsync(["0"]);
    });
    const calls = invalidate.mock.calls.length;
    invalidate.mockClear();
    const board = ["tasks", "another-project"];
    const task = ["task", "249"];
    const activities = ["activities", "249", { limit: 5 }];
    const reload = vi.fn(async () => ["updated"]);
    client.setQueryData(board, "old");
    client.setQueryData(task, { status: "done" });
    client.setQueryDefaults(activities, { queryFn: reload });
    client.setQueryData(activities, ["old"]);
    archive.mockResolvedValueOnce({ success: true, updatedCount: 250 });
    await act(async () => {
      await result.current.mutateAsync(taskIds);
    });
    expect(invalidate.mock.calls).toHaveLength(calls);
    expect(client.getQueryState(board)?.isInvalidated).toBe(true);
    expect(client.getQueryState(task)?.isInvalidated).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  } finally {
    unmount();
    client.clear();
  }
});
