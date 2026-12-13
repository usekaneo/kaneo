import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { useReorderTasks } from "./use-reorder-tasks";

vi.mock("@/fetchers/task/reorder-tasks", () => ({
  default: async () => [],
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

afterEach(cleanup);

it("keeps the move pending until the refreshed board is available", async () => {
  const key = ["tasks", "project"];
  const board: ProjectWithTasks = {
    id: "project",
    workspaceId: "workspace",
    name: "Project",
    slug: "PROJ",
    description: null,
    icon: null,
    isPublic: false,
    columns: [],
    plannedTasks: [],
    archivedTasks: [],
  };
  const client = new QueryClient();
  client.setQueryData(key, board);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  let finish!: (board: ProjectWithTasks) => void;
  const fetchBoard = vi.fn(
    () =>
      new Promise<ProjectWithTasks>((resolve) => {
        finish = resolve;
      }),
  );

  const { result } = renderHook(
    () => {
      useQuery({ queryKey: key, queryFn: fetchBoard, staleTime: Infinity });
      return useReorderTasks();
    },
    { wrapper },
  );

  const onSettled = vi.fn();
  act(() => {
    result.current.mutate(
      {
        projectId: "project",
        previousBoard: board,
        tasks: [{ id: "task", position: 2 }],
      },
      { onSettled },
    );
  });

  await waitFor(() => expect(fetchBoard).toHaveBeenCalledOnce());
  await waitFor(() => expect(result.current.isPending).toBe(true));
  expect(onSettled).not.toHaveBeenCalled();
  act(() => finish(board));
  await waitFor(() => expect(onSettled).toHaveBeenCalledOnce());
});
