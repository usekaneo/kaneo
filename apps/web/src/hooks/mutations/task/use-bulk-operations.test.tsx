import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import { useBulkOperations } from "./use-bulk-operations";

const patch = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());
vi.mock("@/fetchers/task/delete-task", () => ({ default: remove }));
vi.mock("@kaneo/libs", () => ({
  client: { task: { bulk: { $patch: patch } } },
}));

it("reconciles successful deletions even when another deletion fails first", async () => {
  const client = new QueryClient();
  const task = { id: "removed", projectId: "p" };
  const keep = { id: "kept", projectId: "p" };
  const board = {
    columns: [{ tasks: [task, keep] }],
    plannedTasks: [],
    archivedTasks: [],
  };
  client.setQueryData(["tasks", "p"], board);
  client.setQueryData(["task", task.id], task);
  client.setQueryData(["task", keep.id], keep);
  client.setQueryData(["custom-field-values", task.id], ["deleted"]);
  client.setQueryData(["custom-field-values", keep.id], ["untouched"]);
  client.setQueryData(
    ["task-relations", "parent"],
    [
      { sourceTaskId: "parent", targetTaskId: task.id },
      { sourceTaskId: "parent", targetTaskId: keep.id },
    ],
  );
  client.setQueryData(["custom-field-filter-values", "p"], []);
  remove.mockRejectedValueOnce(new Error("failed")).mockResolvedValueOnce(task);
  const { result, unmount } = renderHook(useBulkOperations, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  try {
    await act(async () => {
      await expect(
        result.current.bulkDelete([keep.id, task.id]),
      ).rejects.toMatchObject({ deleted: [task] });
    });
    expect(client.getQueryData(["tasks", "p"])).toMatchObject({
      columns: [{ tasks: [keep] }],
    });
    expect(client.getQueryData(["task", task.id])).toBeUndefined();
    expect(client.getQueryData(["task", keep.id])).toEqual(keep);
    expect(
      client.getQueryData(["custom-field-values", task.id]),
    ).toBeUndefined();
    expect(client.getQueryData(["custom-field-values", keep.id])).toEqual([
      "untouched",
    ]);
    expect(client.getQueryData(["task-relations", "parent"])).toEqual([
      { sourceTaskId: "parent", targetTaskId: keep.id },
    ]);
    expect(
      client.getQueryState(["custom-field-filter-values", "p"])?.isInvalidated,
    ).toBe(true);
  } finally {
    unmount();
    client.clear();
  }
});

it("sends a backlog precondition only when requested and returns the server count", async () => {
  const client = new QueryClient();
  const { result, unmount } = renderHook(useBulkOperations, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  const selection = { status: "review", taskIds: ["a", "b"] };
  const expectedColumn = {
    projectId: "p",
    workspaceId: "w",
    columnId: "c",
    name: "Review",
    slug: "review",
  };
  const json = {
    operation: "updateStatus",
    value: "review",
    taskIds: selection.taskIds,
  };
  patch.mockImplementation(async () =>
    Response.json({ success: true, updatedCount: 1 }),
  );
  try {
    await act(async () => {
      await result.current.bulkChangeStatus(selection);
      expect(patch).toHaveBeenLastCalledWith({ json });
      const response = await result.current.bulkChangeStatus({
        ...selection,
        expectedColumn,
      });
      expect(response.updatedCount).toBe(1);
      expect(patch).toHaveBeenLastCalledWith({
        json: { ...json, expectedColumn },
      });
    });
  } finally {
    unmount();
    client.clear();
  }
});

it.each([
  "archive",
  "status",
  "backlog",
  "board",
  "assignee",
  "priority",
] as const)(
  "refreshes the related task after a bulk %s change",
  async (action) => {
    const client = new QueryClient();
    const related = ["task-relations", "parent"];
    const unrelated = ["task-relations", "other"];
    const reload = vi.fn(async () => []);
    client.setQueryDefaults(related, { queryFn: reload });
    client.setQueryData(related, [
      { sourceTaskId: "parent", targetTaskId: "a" },
    ]);
    client.setQueryData(unrelated, [
      { sourceTaskId: "b", targetTaskId: "other" },
    ]);
    const { result, unmount } = renderHook(useBulkOperations, {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    const taskIds = ["a"];
    patch.mockResolvedValueOnce(
      Response.json({ success: true, updatedCount: 1 }),
    );
    const operations = {
      archive: () => result.current.bulkArchive(taskIds),
      status: () =>
        result.current.bulkChangeStatus({ taskIds, status: "done" }),
      backlog: () => result.current.bulkMoveToBacklog(taskIds),
      board: () =>
        result.current.bulkMoveToBoard({ taskIds, status: "review" }),
      assignee: () => result.current.bulkAssign({ taskIds, userId: "member" }),
      priority: () =>
        result.current.bulkPriority({ taskIds, priority: "high" }),
    };
    try {
      await act(async () => {
        await operations[action]();
      });
      expect(reload).toHaveBeenCalledOnce();
      expect(client.getQueryState(unrelated)?.isInvalidated).toBe(false);
    } finally {
      unmount();
      client.clear();
    }
  },
);
