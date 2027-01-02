import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import { useImportIssues } from "./use-import-issues";

it.each(["success", "partial failure"])(
  "refreshes the workspace and project after %s",
  async (outcome) => {
    const run = vi.fn();
    const client = new QueryClient();
    const read = vi.fn(async () => ({}));
    for (const queryKey of [
      ["projects", "w"],
      ["projects", "w", "project"],
      ["labels", "w"],
    ]) {
      await client.fetchQuery({ queryKey, queryFn: read });
    }
    read.mockClear();
    const other = [
      ["tasks", "other"],
      ["projects", "other"],
      ["labels", "other"],
    ];
    for (const key of [["tasks", "project"], ...other])
      client.setQueryData(key, {});
    if (outcome === "success") run.mockResolvedValueOnce({ imported: 1 });
    else run.mockRejectedValueOnce(new Error("a later page failed"));

    const { result, unmount } = renderHook(() => useImportIssues(run, "w"), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await act(async () => {
      const importRequest = result.current.mutateAsync({
        projectId: "project",
        integrationId: "integration",
      });
      if (outcome === "success") await importRequest;
      else await expect(importRequest).rejects.toThrow("a later page failed");
    });
    expect(read).toHaveBeenCalledTimes(3);
    expect(client.getQueryState(["tasks", "project"])?.isInvalidated).toBe(
      true,
    );
    for (const key of other)
      expect(client.getQueryState(key)?.isInvalidated, key.join("/")).toBe(
        false,
      );
    unmount();
    client.clear();
  },
);
