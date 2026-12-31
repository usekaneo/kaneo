import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import useDeleteLabel from "./use-delete-label";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const root = {
  id: "label",
  workspaceId: "workspace",
  taskId: null,
  name: "bug",
};
const progress = () =>
  Response.json({ ...root, pendingDeletion: true }, { status: 202 });

function setup() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  client.setQueryData(["labels", "workspace"], [root]);
  client.setQueryData(["tasks", "project"], { id: "project" });
  const { result } = renderHook(useDeleteLabel, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { client, result };
}
describe("label deletion cache state", () => {
  it("retains the root while batches are running and removes it only on completion", async () => {
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(progress())
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(Response.json(root));
    const { client, result } = setup();
    act(() => result.current.mutate({ id: root.id }));
    await waitFor(() => {
      expect(request).toHaveBeenCalledTimes(2);
      expect(result.current.isPending).toBe(true);
    });
    expect(client.getQueryData(["labels", "workspace"])).toEqual([root]);
    await act(async () => {
      finish(progress());
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(request).toHaveBeenCalledTimes(3);
    expect(client.getQueryData(["labels", "workspace"])).toEqual([]);
    expect(client.getQueryState(["tasks", "project"])?.isInvalidated).toBe(
      true,
    );
    client.clear();
  });
  it("refreshes both labels and tasks after a partial operation fails", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(progress())
      .mockRejectedValueOnce(new TypeError("Network unavailable"));
    const { client, result } = setup();
    await act(async () => {
      await expect(result.current.mutateAsync({ id: root.id })).rejects.toThrow(
        "Network unavailable",
      );
    });
    expect(client.getQueryData(["labels", "workspace"])).toEqual([root]);
    expect(client.getQueryState(["labels", "workspace"])?.isInvalidated).toBe(
      true,
    );
    expect(client.getQueryState(["tasks", "project"])?.isInvalidated).toBe(
      true,
    );
    client.clear();
  });
});
