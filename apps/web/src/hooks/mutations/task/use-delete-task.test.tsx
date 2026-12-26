import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useDeleteTask } from "./use-delete-task";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("keeps a failed delete visible until a successful retry removes it", async () => {
  const client = new QueryClient();
  const task = { id: "delete-me", projectId: "p" };
  const keep = { id: "keep-me", projectId: "p" };
  const board = {
    columns: [{ tasks: [keep] }],
    plannedTasks: [],
    archivedTasks: [task],
  };
  const key = ["tasks", "p"];
  const detail = ["task", task.id];
  const values = ["custom-field-values", "p"];
  const choices = ["custom-field-filter-values", "p"];
  const other = ["custom-field-filter-values", "other"];
  client.setQueryData(key, board);
  client.setQueryData(detail, task);
  for (const queryKey of [values, choices, other])
    client.setQueryData(queryKey, []);
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json({ message: "Delete failed" }, { status: 500 }),
    )
    .mockResolvedValueOnce(Response.json(task));
  const { result } = renderHook(useDeleteTask, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

  await act(async () => {
    await expect(result.current.mutateAsync(task.id)).rejects.toThrow(
      "Delete failed",
    );
  });
  expect(client.getQueryData(key)).toEqual(board);
  expect(client.getQueryData(detail)).toEqual(task);
  expect(client.getQueryState(key)?.isInvalidated).toBe(false);

  await act(async () => {
    await result.current.mutateAsync(task.id);
  });
  expect(client.getQueryData(key)).toEqual({ ...board, archivedTasks: [] });
  expect(client.getQueryData(detail)).toBeUndefined();
  for (const queryKey of [key, values, choices])
    expect(client.getQueryState(queryKey)?.isInvalidated).toBe(true);
  expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  client.clear();
});
