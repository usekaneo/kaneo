import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import useBulkSelectionStore from "@/store/bulk-selection";
import { useBulkMove } from "./use-bulk-move";

const mocks = vi.hoisted(() => ({
  moveTask: vi.fn(),
  getColumns: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, options?: { count: number }) =>
      options ? `${key} ${options.count}` : key,
  }),
}));
vi.mock("@/fetchers/task/move-task", () => ({ default: mocks.moveTask }));
vi.mock("@/fetchers/column/get-columns", () => ({ default: mocks.getColumns }));
vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: { id: "workspace" } }),
}));
vi.mock("@/hooks/queries/project/use-get-projects", () => ({
  default: () => ({
    data: [
      { id: "from", name: "Website", icon: null },
      { id: "to", name: "Mobile app", icon: null },
    ],
  }),
}));
vi.mock("@/hooks/queries/task/use-cached-project", () => ({
  useCachedProject: () => ({
    id: "from",
    columns: [
      { tasks: [{ id: "first", status: "to-do" }] },
      { tasks: [{ id: "second", status: "in-review" }] },
    ],
    plannedTasks: [{ id: "planned", status: "planned" }],
  }),
}));
vi.mock("@/lib/toast", () => ({
  toast: {
    success: mocks.success,
    error: mocks.error,
    dismiss: mocks.dismiss,
    loading: () => "progress",
  },
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  useBulkSelectionStore.setState(useBulkSelectionStore.getInitialState());
});

const column = (slug: string) => ({
  id: slug,
  slug,
  name: slug,
  isFinal: false,
});

function setup(selected: string[], columns: string[]) {
  mocks.getColumns.mockResolvedValue(columns.map(column));
  mocks.moveTask.mockResolvedValue({ sourceProjectId: "from" });
  useBulkSelectionStore.getState().selectTasks(selected);
  const client = new QueryClient();
  client.setQueryData(["tasks", "from"], {});
  client.setQueryData(["tasks", "to"], {});
  const { result } = renderHook(
    () => {
      const { selectionTokens, removeFromSelection } = useBulkSelectionStore();
      return useBulkMove(selectionTokens, removeFromSelection);
    },
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return { client, result };
}

const selection = () => useBulkSelectionStore.getState().selectedTaskIds;

it("moves tasks in board order and keeps statuses the project also has", async () => {
  const { client, result } = setup(["second", "first"], ["to-do", "in-review"]);
  expect(result.current.projectOptions.map(({ value }) => value)).toEqual([
    "to",
  ]);

  await act(() => result.current.pickProject("to"));

  expect(mocks.moveTask.mock.calls).toEqual([
    [
      {
        taskId: "first",
        destinationStatus: "to-do",
        destinationProjectId: "to",
      },
    ],
    [
      {
        taskId: "second",
        destinationStatus: "in-review",
        destinationProjectId: "to",
      },
    ],
  ]);
  expect(result.current.status.open).toBe(false);
  expect(selection().size).toBe(0);
  expect(mocks.success).toHaveBeenCalledWith(
    "tasks:bulk.moveToProjectSuccess 2",
    { icon: expect.anything() },
  );
  for (const id of ["from", "to"])
    expect(client.getQueryState(["tasks", id])?.isInvalidated).toBe(true);
});

it("asks for a status and uses it only for tasks without a match", async () => {
  const { result } = setup(["first", "planned"], ["to-do", "done"]);

  await act(() => result.current.pickProject("to"));
  expect(mocks.moveTask).not.toHaveBeenCalled();
  expect(result.current.status.open).toBe(true);
  expect(result.current.status.options.map(({ value }) => value)).toEqual([
    "to-do",
    "done",
  ]);

  await act(() => result.current.status.pick("done"));
  expect(
    mocks.moveTask.mock.calls.map(([move]) => [
      move.taskId,
      move.destinationStatus,
    ]),
  ).toEqual([
    ["first", "to-do"],
    ["planned", "done"],
  ]);
});

it("keeps only the tasks that failed to move selected", async () => {
  const { result } = setup(["first", "second"], ["to-do", "in-review"]);
  mocks.moveTask.mockRejectedValueOnce(new Error("conflict"));

  await act(() => result.current.pickProject("to"));

  expect(selection()).toEqual(new Set(["first"]));
  expect(mocks.success).not.toHaveBeenCalled();
  expect(mocks.error).toHaveBeenCalledExactlyOnceWith(
    "tasks:bulk.moveToProjectError 1",
  );
  expect(mocks.dismiss).toHaveBeenCalledWith("progress");
});

it("ignores a second pick while tasks are moving", async () => {
  const { result } = setup(["first"], ["to-do"]);
  let finish!: (value: unknown) => void;
  mocks.moveTask.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );

  await act(async () => {
    const first = result.current.pickProject("to");
    await result.current.pickProject("to");
    await vi.waitFor(() => expect(mocks.moveTask).toHaveBeenCalled());
    finish({ sourceProjectId: "from" });
    await first;
  });
  expect(mocks.moveTask).toHaveBeenCalledOnce();
});

it("keeps the selection when the destination workflow cannot be loaded", async () => {
  const { result } = setup(["first"], []);
  mocks.getColumns.mockRejectedValue(new Error("offline"));
  await act(() => result.current.pickProject("to"));
  expect(selection().size).toBe(1);
  expect(mocks.moveTask).not.toHaveBeenCalled();
  expect(mocks.error).toHaveBeenCalledOnce();
});
