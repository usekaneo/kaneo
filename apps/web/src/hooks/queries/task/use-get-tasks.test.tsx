import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import queryClient from "@/query-client";
import useGetPublicProject from "../project/use-get-public-project";
import { useCachedProject } from "./use-cached-project";
import { useGetTasks } from "./use-get-tasks";
import { refreshParentIndicators } from "@/lib/refresh-parent-indicators";

const getTasks = vi.hoisted(() => vi.fn());
const getPublicProject = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ projectId: "active" }),
}));
vi.mock("@/fetchers/task/get-tasks", () => ({ default: getTasks }));
vi.mock("@/fetchers/project/get-public-project", () => ({
  default: getPublicProject,
}));

function Wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  queryClient.clear();
  getTasks.mockReset();
  getPublicProject.mockReset();
});

describe("useGetTasks", () => {
  it("reloads cleared parent indicators when an inactive board is revisited", async () => {
    const board = {
      id: "inactive",
      workspaceId: "workspace",
      columns: [
        {
          tasks: [
            {
              id: "child",
              subtaskParents: [
                { id: "parent", title: "Before", projectId: "p" },
              ],
            },
          ],
        },
      ],
      plannedTasks: [],
      archivedTasks: [],
    };
    const updated = {
      ...board,
      columns: [
        {
          tasks: [
            {
              id: "child",
              subtaskParents: [
                { id: "parent", title: "After", projectId: "p" },
              ],
            },
          ],
        },
      ],
    };
    queryClient.setQueryData(["tasks", "inactive"], board);
    getTasks.mockResolvedValue(updated);
    await refreshParentIndicators(queryClient, "workspace");
    expect(queryClient.getQueryData(["tasks", "inactive"])).toMatchObject({
      columns: [{ tasks: [{ subtaskParents: [] }] }],
    });
    expect(getTasks).not.toHaveBeenCalled();
    const { result } = renderHook(() => useGetTasks("inactive"), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data).toEqual(updated));
    expect(getTasks).toHaveBeenCalledOnce();
  });

  it("refreshes a cached public board when revisited", async () => {
    queryClient.setQueryData(["public-project", "public-parent"], {
      columns: [{ tasks: [{ subtaskCounts: { completed: 0, total: 1 } }] }],
    });
    const updated = {
      columns: [{ tasks: [{ subtaskCounts: { completed: 1, total: 1 } }] }],
    };
    getPublicProject.mockResolvedValue(updated);
    const { result } = renderHook(() => useGetPublicProject("public-parent"), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data).toEqual(updated));
    expect(getPublicProject).toHaveBeenCalledWith(
      { id: "public-parent" },
      expect.any(AbortSignal),
      expect.any(Function),
    );
  });

  it("refreshes cached parent progress on return without a parent socket", async () => {
    const parent = {
      id: "parent-project",
      columns: [
        {
          tasks: [{ id: "parent", subtaskCounts: { completed: 0, total: 1 } }],
        },
      ],
    };
    getTasks.mockResolvedValue(parent);
    const firstVisit = renderHook(() => useGetTasks("parent-project"), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(firstVisit.result.current.data).toEqual(parent));
    firstVisit.unmount();

    // Deleting the child project changes the server while the parent is inactive.
    // No socket event or local invalidation reaches this cached board.
    const updatedParent = {
      ...parent,
      columns: [
        {
          tasks: [{ id: "parent", subtaskCounts: { completed: 0, total: 0 } }],
        },
      ],
    };
    getTasks.mockResolvedValue(updatedParent);
    expect(queryClient.getQueryData(["tasks", "parent-project"])).toEqual(
      parent,
    );
    const returnVisit = renderHook(() => useGetTasks("parent-project"), {
      wrapper: Wrapper,
    });
    await waitFor(() =>
      expect(returnVisit.result.current.data).toEqual(updatedParent),
    );
    expect(getTasks).toHaveBeenCalledTimes(2);
  });
});

it.each(["private", "public"])(
  "does not cache incomplete %s pagination after failure and supports retry",
  async (kind) => {
    const key =
      kind === "private" ? ["tasks", "failed"] : ["public-project", "failed"];
    queryClient.setQueryDefaults(key, { retry: false });
    const fetcher = kind === "private" ? getTasks : getPublicProject;
    fetcher.mockImplementationOnce(async (...args) => {
      args[2]({ id: "failed", columns: [{ tasks: [{ id: "partial" }] }] });
      throw new Error("second page failed");
    });
    const { result } = renderHook(
      () =>
        kind === "private"
          ? useGetTasks("failed")
          : useGetPublicProject("failed"),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(queryClient.getQueryData(key)).toBeUndefined();
    const completed = {
      id: "failed",
      columns: [{ tasks: [{ id: "partial" }, { id: "page-two" }] }],
    };
    fetcher.mockResolvedValue(completed);
    await result.current.refetch();
    await waitFor(() => expect(result.current.data).toEqual(completed));
  },
);

it.each(["create", "delete", "move", "edit"])(
  "replays a local %s invalidation after initial pagination",
  async (operation) => {
    let finish!: (value: unknown) => void;
    const stale = {
      id: "initial",
      columns: [{ tasks: [{ id: "old", title: "Before" }] }],
    };
    const current = {
      id: "initial",
      columns: [
        {
          tasks:
            operation === "delete" || operation === "move"
              ? []
              : [
                  {
                    id: operation === "create" ? "new" : "old",
                    title: "After",
                  },
                ],
        },
      ],
    };
    getTasks
      .mockImplementationOnce((_id, _signal, onProgress) => {
        onProgress(stale);
        return new Promise((resolve) => {
          finish = resolve;
        });
      })
      .mockResolvedValue(current);
    const { result } = renderHook(() => useGetTasks("initial"), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data).toEqual(stale));
    expect(queryClient.getQueryData(["tasks", "initial"])).toBeUndefined();
    act(() => {
      for (let count = 0; count < 20; count++)
        void queryClient.invalidateQueries({ queryKey: ["tasks", "initial"] });
    });
    act(() => finish(stale));
    await waitFor(() => expect(result.current.data).toEqual(current));
    expect(getTasks).toHaveBeenCalledTimes(2);
  },
);
it("does not restart a cancelled initial board after a queued local invalidation", async () => {
  let finish!: (value: unknown) => void;
  getTasks.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  renderHook(() => useGetTasks("cancelled"), { wrapper: Wrapper });
  await waitFor(() => expect(getTasks).toHaveBeenCalledOnce());
  void queryClient.invalidateQueries({ queryKey: ["tasks", "cancelled"] });
  await queryClient.cancelQueries({ queryKey: ["tasks", "cancelled"] });
  act(() => finish({ id: "cancelled", columns: [] }));
  await Promise.resolve();
  expect(getTasks).toHaveBeenCalledOnce();
  expect(queryClient.getQueryData(["tasks", "cancelled"])).toBeUndefined();
});

it("keeps board refetches working after a passive cache reader mounts", async () => {
  const previous = { id: "active", slug: "OLD", columns: [] };
  const updated = { ...previous, slug: "NEW" };
  getTasks.mockResolvedValueOnce(previous).mockResolvedValueOnce(updated);

  renderHook(() => useGetTasks("active"), { wrapper: Wrapper });
  await waitFor(() =>
    expect(queryClient.getQueryData(["tasks", "active"])).toEqual(previous),
  );

  const reader = renderHook(() => useCachedProject((project) => project.slug), {
    wrapper: Wrapper,
  });
  expect(reader.result.current).toBe("OLD");
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["tasks", "active"] });
  });
  await waitFor(() => expect(reader.result.current).toBe("NEW"));
  expect(getTasks).toHaveBeenCalledTimes(2);
});

it("lets passive readers select a first page without caching a partial board", async () => {
  let complete!: (board: unknown) => void;
  const firstPage = { id: "active", slug: "FIRST", columns: [] };
  const final = { ...firstPage, slug: "FINAL" };
  getTasks.mockImplementationOnce((_id, _signal, onProgress) => {
    onProgress(firstPage);
    return new Promise((resolve) => {
      complete = resolve;
    });
  });

  renderHook(() => useGetTasks("active"), { wrapper: Wrapper });
  const reader = renderHook(() => useCachedProject((project) => project.slug), {
    wrapper: Wrapper,
  });

  await waitFor(() => expect(reader.result.current).toBe("FIRST"));
  expect(queryClient.getQueryData(["tasks", "active"])).toBeUndefined();
  act(() => complete(final));
  await waitFor(() => expect(reader.result.current).toBe("FINAL"));
});
