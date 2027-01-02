import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { useReorderTasks } from "@/hooks/mutations/task/use-reorder-tasks";
import { useUpdateTaskStatus } from "@/hooks/mutations/task/use-update-task-status";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import { SubtaskMoveDialog } from "./index";

const api = vi.hoisted(() => ({
  preview: vi.fn(),
  status: vi.fn(),
  bulk: vi.fn(),
  reorder: vi.fn(),
}));
vi.mock("@kaneo/libs", () => ({
  client: {
    task: {
      "subtask-moves": { $post: api.preview },
      status: { ":id": { $put: api.status } },
      bulk: { $patch: api.bulk },
      reorder: { $post: api.reorder },
    },
    column: { ":projectId": { $get: async () => Response.json([]) } },
  },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

const subtask = { id: "child", projectId: "p", title: "Child", number: 2 };
const parent = {
  id: "parent",
  projectId: "p",
  status: "done",
  subtaskCounts: { completed: 0, total: 1 },
} as Task;
const keep = "tasks:subtasks.moveKeep";
const confirm = "tasks:subtasks.moveConfirm";

const client = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>
    {children}
    <SubtaskMoveDialog />
  </QueryClientProvider>
);

beforeEach(() => {
  vi.clearAllMocks();
  api.preview.mockImplementation(async () =>
    Response.json({ subtasks: [subtask] }),
  );
  for (const method of [api.status, api.bulk, api.reorder])
    method.mockImplementation(async () =>
      Response.json({ success: true, updatedCount: 2 }),
    );
});
afterEach(() => {
  cleanup();
  client.clear();
});

it("moves only the parent when the subtasks are left alone", async () => {
  const { result } = renderHook(useUpdateTaskStatus, { wrapper });
  act(() => result.current.mutate(parent));
  fireEvent.click(await screen.findByText(keep));
  await waitFor(() => expect(api.status).toHaveBeenCalledOnce());
  expect(api.bulk).not.toHaveBeenCalled();
});

it("lists the subtasks and moves them with the parent once confirmed", async () => {
  const { result } = renderHook(useUpdateTaskStatus, { wrapper });
  act(() => result.current.mutate(parent));
  expect(await screen.findByText("Child")).toBeTruthy();
  expect(api.bulk).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(confirm));
  await waitFor(() =>
    expect(api.bulk).toHaveBeenCalledWith({
      json: {
        taskIds: ["parent"],
        operation: "updateStatus",
        value: "done",
        moveSubtasks: true,
      },
    }),
  );
  expect(api.status).not.toHaveBeenCalled();
});

it("does not ask for a task without subtasks or when nothing would move", async () => {
  const { result } = renderHook(useUpdateTaskStatus, { wrapper });
  const counts = { completed: 0, total: 0 };
  await act(() =>
    result.current.mutateAsync({ ...parent, subtaskCounts: counts }),
  );
  expect(api.preview).not.toHaveBeenCalled();
  api.preview.mockResolvedValueOnce(Response.json({ subtasks: [] }));
  await act(() => result.current.mutateAsync(parent));
  expect(api.status).toHaveBeenCalledTimes(2);
});

it("asks for board drops that change the status, not for reordering", async () => {
  render(<SubtaskMoveDialog />, { wrapper });
  const { result } = renderHook(useReorderTasks, { wrapper });
  const previousBoard = {
    id: "p",
    columns: [{ tasks: [parent] }],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  const move = { projectId: "p", previousBoard };
  await act(() =>
    result.current.mutateAsync({
      ...move,
      tasks: [{ id: "parent", position: 1 }],
    }),
  );
  expect(api.preview).not.toHaveBeenCalled();
  const tasks = [{ id: "parent", position: 1, status: "done" }];
  act(() => result.current.mutate({ ...move, tasks }));
  fireEvent.click((await screen.findAllByText(confirm))[0]);
  await waitFor(() =>
    expect(api.reorder).toHaveBeenLastCalledWith({
      json: { projectId: "p", tasks, moveSubtasks: true },
    }),
  );
});
