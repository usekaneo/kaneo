import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import createTaskRelation from "@/fetchers/task-relation/create-task-relation";
import useCreateTaskRelation from "./use-create-task-relation";

vi.mock("@/fetchers/task-relation/create-task-relation", () => ({
  default: vi.fn(),
}));

afterEach(cleanup);

it("refreshes both subtask boards and the closed child while sparing search and unrelated boards", async () => {
  const client = new QueryClient();
  const searchKey = ["tasks", "project", "description-matches", "draft"];
  const boardKey = ["tasks", "project"];
  const childBoardKey = ["tasks", "child-project"];
  client.setQueryData(searchKey, ["parent"]);
  const other = ["tasks", "other"];
  client.setQueryData(boardKey, {
    columns: [],
    plannedTasks: [{ id: "parent" }],
  });
  client.setQueryData(childBoardKey, {
    columns: [],
    archivedTasks: [{ id: "child" }],
  });
  client.setQueryData(other, { columns: [{ tasks: [{ id: "other" }] }] });
  const saved = {
    id: "relation",
    sourceTaskId: "parent",
    targetTaskId: "child",
    relationType: "subtask",
    createdAt: "2026-01-01T00:00:00Z",
  } as const;
  vi.mocked(createTaskRelation).mockResolvedValueOnce(saved);
  const closed = ["task-relations", "child"];
  const reload = vi.fn(async () => [saved]);
  client.setQueryDefaults(closed, { queryFn: reload });
  client.setQueryData(closed, []);
  const { result } = renderHook(useCreateTaskRelation, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await act(async () => {
    await result.current.mutateAsync({
      sourceTaskId: "parent",
      targetTaskId: "child",
      relationType: "subtask",
      confirmExisting: true,
    });
  });
  expect(client.getQueryState(boardKey)?.isInvalidated).toBe(true);
  expect(client.getQueryState(childBoardKey)?.isInvalidated).toBe(true);
  expect(client.getQueryState(searchKey)?.isInvalidated).toBe(false);
  expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  await vi.waitFor(() => expect(client.getQueryData(closed)).toEqual([saved]));
  expect(reload).toHaveBeenCalledOnce();
  client.clear();
});
