import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import type {
  WorkspaceBoard,
  WorkspaceBoardQuery,
} from "@/fetchers/task/get-workspace-board";
import { workspaceBoardQueryKey } from "@/hooks/queries/task/use-get-workspace-board";
import { useWorkspaceTaskMove } from "./use-workspace-task-move";

const m = vi.hoisted(() => ({
  mutate: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("@/hooks/mutations/task/use-update-task-status", () => ({
  useUpdateTaskStatus: () => ({ mutate: m.mutate }),
}));
vi.mock("@/lib/toast", () => ({ toast: { error: m.toastError } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const query: WorkspaceBoardQuery = { includeCompleted: "false" };
const key = workspaceBoardQueryKey("w", query);

function board() {
  return {
    id: "workspace-board:w",
    workspaceId: "w",
    total: 1,
    columns: [
      {
        id: "todo",
        slug: "todo",
        name: "To do",
        tasks: [{ id: "a", projectId: "p", status: "todo", title: "A" }],
      },
      { id: "doing", slug: "doing", name: "Doing", tasks: [] },
      { id: "qa", slug: "qa", name: "QA", tasks: [] },
    ],
    archivedTasks: [],
    plannedTasks: [],
    projects: [
      {
        id: "p",
        name: "Web",
        slug: "web",
        icon: null,
        columnSlugs: ["todo", "doing"],
        finalColumnSlugs: [],
      },
    ],
  } as unknown as WorkspaceBoard;
}

function setup(cached: boolean, serverQuery = query) {
  const client = new QueryClient();
  if (cached)
    client.setQueryData(workspaceBoardQueryKey("w", serverQuery), board());
  const shown = board();
  const { result } = renderHook(
    () => useWorkspaceTaskMove("w", serverQuery, shown),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  const task = shown.columns[0].tasks[0];
  const column = (slug: string) =>
    shown.columns.find(
      (item) => item.slug === slug,
    ) as WorkspaceBoard["columns"][number];
  return { client, move: result.current, task, column };
}

const idsIn = (client: QueryClient, slug: string) =>
  client
    .getQueryData<WorkspaceBoard>(key)
    ?.columns.find((column) => column.slug === slug)
    ?.tasks.map((task) => task.id);

beforeEach(() => {
  vi.clearAllMocks();
});

it("moves the card at once and rolls it back if the new status is rejected", () => {
  const { client, move, task, column } = setup(false);
  const initial = board();
  initial.columns[0].tasks = [{ ...task, dueDate: "2026-10-10" }];
  initial.columns[1].tasks = [
    { ...task, id: "b", status: "doing", dueDate: "2026-10-01" },
    { ...task, id: "c", status: "doing", dueDate: null },
  ];
  client.setQueryData(key, initial);
  // Synchronously, so the drop animation measures the card's new place.
  move(initial.columns[0].tasks[0], column("doing"));
  expect(idsIn(client, "todo")).toEqual([]);
  expect(idsIn(client, "doing")).toEqual(["b", "a", "c"]);
  const next = client.getQueryData<WorkspaceBoard>(key)!;
  expect(next.columns[1].tasks[1].status).toBe("doing");
  expect(initial.columns[0].tasks).toHaveLength(1);
  expect(m.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ id: "a", status: "doing" }),
    expect.anything(),
  );

  const { onError } = m.mutate.mock.calls[0][1] as { onError: () => void };
  act(() => onError());
  expect(idsIn(client, "todo")).toEqual(["a"]);
  expect(idsIn(client, "doing")).toEqual(["b", "c"]);
  expect(m.toastError).toHaveBeenCalledWith("workspace:tasks.moveFailed");
});

it("keeps the filtered board's due-day order while a move is pending", () => {
  const filtered = {
    ...query,
    dueAfter: "2026-10-05T07:00:00Z",
    dueDateFilterTimeZone: "America/Los_Angeles",
  };
  const filteredKey = workspaceBoardQueryKey("w", filtered);
  const { client, move, task, column } = setup(false, filtered);
  const initial = board();
  const moved = {
    ...task,
    dueDate: "2026-10-06T03:00:00Z",
    dueDateTimeZone: "America/Los_Angeles",
  };
  initial.columns[0].tasks = [moved];
  initial.columns[1].tasks = [
    { ...task, id: "b", status: "doing", dueDate: "2026-10-05T13:00:00Z" },
  ];
  client.setQueryData(filteredKey, initial);
  move(moved, column("doing"));
  expect(
    client
      .getQueryData<WorkspaceBoard>(filteredKey)
      ?.columns[1].tasks.map((t) => t.id),
  ).toEqual(["a", "b"]);
});

it("still sends the move while the board has no cached data", async () => {
  const { client, move, task, column } = setup(false);
  await act(() => move(task, column("doing")));
  expect(client.getQueryData(key)).toBeUndefined();
  expect(m.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ status: "doing" }),
    expect.anything(),
  );
});

it("refuses columns the task's project does not have", async () => {
  const { move, task, column } = setup(true);
  await act(() => move(task, column("qa")));
  expect(m.mutate).not.toHaveBeenCalled();
  expect(m.toastError).toHaveBeenCalledWith("workspace:tasks.moveNotAvailable");
});
