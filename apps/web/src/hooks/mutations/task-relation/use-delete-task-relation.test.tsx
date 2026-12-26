import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import deleteTaskRelation from "@/fetchers/task-relation/delete-task-relation";
import useDeleteTaskRelation from "./use-delete-task-relation";

vi.mock("@/fetchers/task-relation/delete-task-relation", () => ({
  default: vi.fn(),
}));

afterEach(cleanup);

it("refreshes both boards and the closed child after unlinking a cross-project subtask", async () => {
  const client = new QueryClient();
  const parentKey = ["tasks", "parent-project"];
  const childKey = ["tasks", "child-project"];
  client.setQueryData(parentKey, {
    columns: [{ tasks: [{ id: "parent" }] }],
  });
  client.setQueryData(childKey, { columns: [{ tasks: [{ id: "child" }] }] });
  vi.mocked(deleteTaskRelation).mockResolvedValueOnce({
    sourceTaskId: "parent",
    targetTaskId: "child",
    relationType: "subtask",
  } as Awaited<ReturnType<typeof deleteTaskRelation>>);
  const closed = ["task-relations", "child"];
  const reload = vi.fn(async () => []);
  client.setQueryDefaults(closed, { queryFn: reload });
  client.setQueryData(closed, [{ id: "relation" }]);
  const { result } = renderHook(() => useDeleteTaskRelation("parent"), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await act(async () => {
    await result.current.mutateAsync("relation");
  });
  expect(client.getQueryState(parentKey)?.isInvalidated).toBe(true);
  expect(client.getQueryState(childKey)?.isInvalidated).toBe(true);
  await vi.waitFor(() => expect(client.getQueryData(closed)).toEqual([]));
  expect(reload).toHaveBeenCalledOnce();
  client.clear();
});
