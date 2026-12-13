import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import { useBulkOperations } from "./use-bulk-operations";

const patch = vi.hoisted(() => vi.fn());
vi.mock("@kaneo/libs", () => ({
  client: { task: { bulk: { $patch: patch } } },
}));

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
