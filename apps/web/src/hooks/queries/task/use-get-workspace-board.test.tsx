import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useGetWorkspaceBoard } from "./use-get-workspace-board";

const { getWorkspaceBoard } = vi.hoisted(() => ({
  getWorkspaceBoard: vi.fn(),
}));
vi.mock("@/fetchers/task/get-workspace-board", () => ({
  default: getWorkspaceBoard,
}));

afterEach(() => getWorkspaceBoard.mockReset());

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

it("reports partial pages only on the first load", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  getWorkspaceBoard.mockResolvedValue({ id: "workspace-board:w", columns: [] });
  const { result } = renderHook(
    () => useGetWorkspaceBoard("w", { includeCompleted: "false" }),
    { wrapper: wrapper(client) },
  );
  await waitFor(() => expect(result.current.data).toBeDefined());
  expect(getWorkspaceBoard.mock.calls[0][3]).toBeTypeOf("function");

  await act(() => result.current.refetch());
  expect(getWorkspaceBoard).toHaveBeenCalledTimes(2);
  expect(getWorkspaceBoard.mock.calls[1][3]).toBeUndefined();
});

it("waits while disabled", async () => {
  const client = new QueryClient();
  renderHook(
    () =>
      useGetWorkspaceBoard(
        "w",
        { includeCompleted: "false" },
        { enabled: false },
      ),
    { wrapper: wrapper(client) },
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(getWorkspaceBoard).not.toHaveBeenCalled();
});

it("discards a field read that started before the workspace board poll", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  getWorkspaceBoard.mockResolvedValue({
    id: "workspace-board:w",
    projects: [{ id: "p" }],
    columns: [],
  });
  const { result } = renderHook(() => useGetWorkspaceBoard("w", {}), {
    wrapper: wrapper(client),
  });
  await waitFor(() => expect(result.current.data).toBeDefined());
  const queryKey = ["custom-field-values", "p"];
  let finishOld!: (value: string[]) => void;
  const old = new Promise<string[]>((resolve) => {
    finishOld = resolve;
  });
  const read = vi.fn().mockReturnValueOnce(old).mockResolvedValue(["current"]);
  renderHook(() => useQuery({ queryKey, queryFn: read }), {
    wrapper: wrapper(client),
  });
  expect(read).toHaveBeenCalledOnce();
  await act(() => result.current.refetch());
  await act(async () => finishOld(["stale"]));
  expect(read).toHaveBeenCalledTimes(2);
  expect(client.getQueryData(queryKey)).toEqual(["current"]);
});

it("refreshes visible project badges and open task details when the merged board polls", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  getWorkspaceBoard.mockResolvedValue({
    id: "workspace-board:w",
    projects: [{ id: "p" }, { id: "hidden" }],
    columns: [],
  });
  const { result, rerender } = renderHook(
    (status: string) => useGetWorkspaceBoard("w", { scope: "all", status }),
    {
      wrapper: wrapper(client),
      initialProps: "todo",
    },
  );
  await waitFor(() => expect(result.current.data).toBeDefined());
  client.setQueryData(["task", "t"], { projectId: "p" });
  const visible = [
    ["custom-field-values", "p"],
    ["custom-field-values", "t"],
    ["activities", "t"],
  ];
  const other = ["custom-field-values", "outside"];
  const keys = [...visible, other];
  const fetch = vi.fn().mockResolvedValue(["current"]);
  for (const queryKey of keys) {
    client.setQueryData(queryKey, ["old"]);
    renderHook(() => useQuery({ queryKey, queryFn: fetch }), {
      wrapper: wrapper(client),
    });
  }
  await act(() => result.current.refetch());
  await waitFor(() => {
    for (const key of visible)
      expect(client.getQueryData(key)).toEqual(["current"]);
  });
  expect(client.getQueryData(other)).toEqual(["old"]);
  expect(fetch).toHaveBeenCalledTimes(3);

  rerender("doing");
  await waitFor(() => {
    expect(getWorkspaceBoard).toHaveBeenCalledTimes(3);
    expect(result.current.isFetching).toBe(false);
  });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it.each([
  { workspaceId: "other", scope: "all" as const },
  { workspaceId: "w", scope: undefined },
])(
  "hides the previous workspace board when switching to $workspaceId/$scope",
  async (next) => {
    const client = new QueryClient();
    const old = { id: "workspace-board:w", columns: [] };
    getWorkspaceBoard
      .mockResolvedValueOnce(old)
      .mockReturnValue(new Promise(() => {}));
    const { result, rerender, unmount } = renderHook(
      ({
        workspaceId,
        scope,
        includeCompleted,
      }: {
        workspaceId: string;
        scope?: "all";
        includeCompleted: "true" | "false";
      }) => useGetWorkspaceBoard(workspaceId, { scope, includeCompleted }),
      {
        wrapper: wrapper(client),
        initialProps: {
          workspaceId: "w",
          scope: "all",
          includeCompleted: "false",
        },
      },
    );
    await waitFor(() => expect(result.current.data).toEqual(old));

    rerender({ workspaceId: "w", scope: "all", includeCompleted: "true" });
    expect(result.current.data).toEqual(old);
    rerender({ ...next, includeCompleted: "true" });
    expect(result.current.data).toBeUndefined();
    unmount();
    client.clear();
  },
);

it("ignores late pages and completion from a cancelled scope", async () => {
  const client = new QueryClient();
  let resolveFirst!: (board: unknown) => void;
  getWorkspaceBoard
    .mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve;
      }),
    )
    .mockReturnValue(new Promise(() => {}));
  const { result, rerender, unmount } = renderHook(
    (all: boolean) =>
      useGetWorkspaceBoard("w", {
        scope: all ? "all" : undefined,
        includeCompleted: "false",
      }),
    { wrapper: wrapper(client), initialProps: true },
  );
  const firstProgress = getWorkspaceBoard.mock.calls[0][3];
  const fieldKey = ["custom-field-values", "old-project"];
  client.setQueryData(fieldKey, ["previous"], {
    updatedAt: Date.now() - 60_000,
  });
  const old = { id: "old", columns: [], projects: [{ id: "old-project" }] };
  const current = { id: "current", columns: [] };
  act(() => firstProgress(old));
  expect(result.current.data).toEqual(old);

  rerender(false);
  expect(result.current.data).toBeUndefined();
  act(() => getWorkspaceBoard.mock.calls[1][3](current));
  act(() => firstProgress(old));
  expect(result.current.data).toEqual(current);
  await act(async () => resolveFirst(old));
  expect(result.current.data).toEqual(current);
  expect(client.getQueryState(fieldKey)?.isInvalidated).toBe(false);
  unmount();
  client.clear();
});
