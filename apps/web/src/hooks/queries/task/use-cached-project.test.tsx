import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { BoardProjectContext } from "./board-project-context";
import { useCachedProject } from "./use-cached-project";

const m = vi.hoisted(() => ({ params: {} as { projectId?: string } }));
vi.mock("@tanstack/react-router", () => ({ useParams: () => m.params }));

const board = (id: string) =>
  ({ id, columns: [] }) as unknown as ProjectWithTasks;

function wrapper(shown?: ProjectWithTasks) {
  const client = new QueryClient();
  client.setQueryData(["tasks", "p"], board("p"));
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <BoardProjectContext.Provider value={shown}>
        {children}
      </BoardProjectContext.Provider>
    </QueryClientProvider>
  );
}

it("reads the route's project board", () => {
  m.params = { projectId: "p" };
  const { result } = renderHook(() => useCachedProject(({ id }) => id), {
    wrapper: wrapper(),
  });
  expect(result.current).toBe("p");
});

it("prefers the board a cross-project page provides", () => {
  m.params = {};
  const shown = board("workspace-board:w");
  const { result } = renderHook(
    () => [useCachedProject(), useCachedProject(({ id }) => id)],
    { wrapper: wrapper(shown) },
  );
  expect(result.current).toEqual([shown, "workspace-board:w"]);
});
