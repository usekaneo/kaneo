import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { BoardProjectContext } from "./board-project-context";
import { useCachedProject } from "./use-cached-project";

vi.mock("@tanstack/react-router", () => ({ useParams: () => ({}) }));

it("reads the provided board without a route project ID", () => {
  const client = new QueryClient();
  const shown = {
    id: "workspace-board:w",
    columns: [],
  } as unknown as ProjectWithTasks;
  const { result } = renderHook(
    () => [useCachedProject(), useCachedProject(({ id }) => id)],
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <BoardProjectContext.Provider value={shown}>
            {children}
          </BoardProjectContext.Provider>
        </QueryClientProvider>
      ),
    },
  );
  expect(result.current).toEqual([shown, "workspace-board:w"]);
});
