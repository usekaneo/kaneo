import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import archiveProject from "@/fetchers/project/archive-project";
import useArchiveProject from "./use-archive-project";

vi.mock("@/fetchers/project/archive-project", () => ({ default: vi.fn() }));

it.each(["archive", "unarchive"] as const)(
  "refreshes only affected workspace queries after %s",
  async (action) => {
    vi.mocked(archiveProject).mockImplementation(async () =>
      Object.assign({} as Awaited<ReturnType<typeof archiveProject>>, {
        workspaceId: "workspace",
      }),
    );
    const client = new QueryClient();
    const keys = [
      ["assigned-tasks", "workspace", { countOnly: false }],
      ["assigned-tasks", "workspace", { countOnly: true }],
      ["projects", "workspace"],
      ["projects", "workspace", "including-archived"],
      ["workspace-activity", "workspace"],
      ["workspace-board", "workspace"],
      ["workspace-board", "other-workspace", { scope: "all" }],
    ];
    const other = [
      ["projects", "other-workspace"],
      ["workspace-board", "other-workspace"],
      ["assigned-tasks", "other-workspace", { countOnly: true }],
    ];
    for (const key of [...keys, ...other]) client.setQueryData(key, []);
    const { result, unmount } = renderHook(useArchiveProject, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    await act(() => result.current.mutateAsync({ id: "project", action }));
    for (const key of keys)
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    for (const key of other)
      expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    unmount();
    client.clear();
  },
);
