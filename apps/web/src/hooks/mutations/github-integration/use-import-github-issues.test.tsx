import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import queryClient from "@/query-client";
import useImportGithubIssues from "./use-import-github-issues";

afterEach(() => {
  vi.restoreAllMocks();
});

it("refreshes tasks, labels and saved progress after a partial GitHub import", async () => {
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json(
        { runId: "run-1", pending: true, imported: 4 },
        { status: 202 },
      ),
    )
    .mockRejectedValueOnce(
      new TypeError("Connection lost after persisted page"),
    );
  const client = new QueryClient();
  const keys = [
    ["tasks", "project"],
    ["labels", "workspace"],
    ["projects", "workspace"],
    ["assigned-tasks", "workspace"],
    ["workspace-activity", "workspace"],
    ["github-integration", "project"],
  ];
  for (const key of keys) queryClient.setQueryData(key, {});
  const { result, unmount } = renderHook(useImportGithubIssues, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  try {
    await act(async () => {
      await expect(
        result.current.mutateAsync({ projectId: "project" }),
      ).rejects.toThrow("Connection lost after persisted page");
    });
    expect(request).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({
      projectId: "project",
      runId: "run-1",
    });
    for (const key of keys)
      expect(queryClient.getQueryState(key)?.isInvalidated, key.join("/")).toBe(
        true,
      );
  } finally {
    unmount();
    client.clear();
    queryClient.clear();
  }
});
