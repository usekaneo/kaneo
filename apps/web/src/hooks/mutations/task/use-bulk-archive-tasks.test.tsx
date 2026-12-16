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
  "refreshes this workspace and waits only for the confirmed board on %s",
  async (outcome) => {
    const client = new QueryClient({
      defaultOptions: { queries: { refetchOnMount: false, retry: false } },
    });
    const key = ["tasks", "p"];
    client.setQueryData(key, "old");
    const peer = ["tasks", "peer"];
    const idle = ["tasks", "idle"];
    const other = ["tasks", "other"];
    const matches = ["tasks", "peer", "description-matches", "draft"];
    const current = { workspaceId: "w", columns: [] };
    client.setQueryData(peer, current);
    client.setQueryData(idle, current);
    client.setQueryData(other, { workspaceId: "another-workspace" });
    client.setQueryData(matches, current);
    const history = ["activities", "a", { limit: 5 }];
    const reloadHistory = vi.fn(async () => ["archived"]);
    client.setQueryDefaults(history, { queryFn: reloadHistory });
    client.setQueryData(history, ["done"]);
    let finishPeer!: (board: typeof current) => void;
    const fetchPeer = vi.fn(
      () =>
        new Promise<typeof current>((resolve) => {
          finishPeer = resolve;
        }),
    );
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
        useQuery({ queryKey: peer, queryFn: fetchPeer, staleTime: Infinity });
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
      expect(reloadHistory).toHaveBeenCalledOnce();
      expect(fetchPeer).toHaveBeenCalledOnce();
      expect(client.getQueryState(idle)?.isInvalidated).toBe(true);
      expect(client.getQueryState(other)?.isInvalidated).toBe(false);
      expect(client.getQueryState(matches)?.isInvalidated).toBe(false);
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
      finishPeer?.(current);
      finish?.("fresh");
      unmount();
      client.clear();
    }
  },
);

it("checks workspace membership after a peer’s first board load", async () => {
  const client = new QueryClient();
  const peer = ["tasks", "peer"];
  const other = ["tasks", "other"];
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const fetchBoard = async (workspaceId: string) => {
    await pending;
    return { workspaceId, columns: [] };
  };
  const inFlight = [
    client.fetchQuery({ queryKey: peer, queryFn: () => fetchBoard("w") }),
    client.fetchQuery({
      queryKey: other,
      queryFn: () => fetchBoard("foreign"),
    }),
  ];
  const { result, unmount } = renderHook(useBulkArchiveTasks, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  try {
    archive.mockResolvedValueOnce({ success: true, updatedCount: 1 });
    await act(async () => {
      await result.current.mutateAsync({ taskIds: ["a"], expectedColumn });
    });
    finish();
    await Promise.all(inFlight);
    await waitFor(() =>
      expect(client.getQueryState(peer)?.isInvalidated).toBe(true),
    );
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  } finally {
    finish();
    unmount();
    client.clear();
  }
});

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

it("refreshes an initial history response that arrives after the archive", async () => {
  const client = new QueryClient();
  const key = ["activities", "a", { limit: 5 }];
  let finish!: () => void;
  const oldHistory = new Promise<string[]>((resolve) => {
    finish = () => resolve(["done"]);
  });
  const load = vi
    .fn()
    .mockReturnValueOnce(oldHistory)
    .mockResolvedValue(["archived", "done"]);
  const pending = client.fetchQuery({ queryKey: key, queryFn: load });
  const { result, unmount } = renderHook(useBulkArchiveTasks, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  try {
    archive.mockResolvedValueOnce({ success: true, updatedCount: 1 });
    await act(async () => {
      await result.current.mutateAsync({ taskIds: ["a"], expectedColumn });
    });
    finish();
    await pending;
    await waitFor(() =>
      expect(client.getQueryData(key)).toEqual(["archived", "done"]),
    );
    expect(load).toHaveBeenCalledTimes(2);
  } finally {
    finish();
    unmount();
    client.clear();
  }
});

it("reports a partial selection archive and refreshes the board", async () => {
  const client = new QueryClient();
  const key = ["tasks", "p"];
  client.setQueryData(key, "old");
  const { result, unmount } = renderHook(useBulkArchiveTasks, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  try {
    archive.mockResolvedValueOnce({ success: true, updatedCount: 1 });
    await act(async () => {
      await expect(result.current.mutateAsync(["a", "b"])).rejects.toThrow(
        "Not all requested tasks were archived",
      );
    });
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  } finally {
    unmount();
    client.clear();
  }
});
