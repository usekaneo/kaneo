import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BulkDeleteError } from "@/hooks/mutations/task/bulk-delete-error";
import useBulkSelectionStore from "@/store/bulk-selection";
import { BulkBar } from "./bulk-bar";
import { useBulkActions } from "./use-bulk-actions";
import { useBulkRequestStore } from "./bulk-request-store";

const {
  board,
  bulkArchive,
  bulkDelete,
  bulkRemoveLabel,
  canEdit,
  pickProject,
  success,
} = vi.hoisted(() => ({
  board: { project: undefined as unknown, labels: [] as unknown[] },
  bulkRemoveLabel: vi.fn(),
  pickProject: vi.fn(),
  bulkArchive: vi.fn(),
  bulkDelete: vi.fn().mockResolvedValue(undefined),
  canEdit: vi.fn(() => false),
  success: vi.fn(),
}));

vi.mock("react-i18next", async () => ({
  ...(await vi.importActual<typeof import("react-i18next")>("react-i18next")),
  useTranslation: () => ({
    t: (key: string, options?: { count: number }) =>
      options ? `${key} ${options.count}` : key,
  }),
}));

vi.mock("@/hooks/mutations/task/use-bulk-operations", () => ({
  useBulkOperations: () => ({
    bulkArchive,
    bulkDelete,
    bulkRemoveLabel,
    isDeleting: false,
  }),
}));

vi.mock("./use-bulk-move", () => ({
  useBulkMove: () => ({
    projectOptions: [{ value: "to", label: "Mobile app" }],
    pickProject,
    status: { open: false, onOpenChange: vi.fn(), options: [], pick: vi.fn() },
  }),
}));

vi.mock("@/hooks/queries/task/use-cached-project", () => ({
  useCachedProject: () => board.project,
}));

vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({}),
}));

vi.mock("@/hooks/queries/workspace-users/use-get-project-members", () => ({
  default: () => ({}),
}));

vi.mock("@/hooks/queries/label/use-get-labels-by-workspace", () => ({
  default: () => ({ data: board.labels }),
}));

vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canUpdateTasks: canEdit,
    canDeleteTasks: () => true,
    canAssignTasks: canEdit,
    canUpdateLabels: canEdit,
  }),
}));

vi.mock("@/lib/toast", () => ({ toast: { success, error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  canEdit.mockReset();
  board.project = undefined;
  board.labels = [];
  useBulkSelectionStore.setState(useBulkSelectionStore.getInitialState());
  useBulkRequestStore.setState(useBulkRequestStore.getInitialState());
});

function BoardBulkBar() {
  const { selectionTokens, clearSelection, removeFromSelection, selectAll } =
    useBulkSelectionStore();
  return (
    <BulkBar
      variant="board"
      selectionTokens={selectionTokens}
      clearSelection={clearSelection}
      removeFromSelection={removeFromSelection}
      selectAll={selectAll}
      getFocusedTaskId={() => null}
    />
  );
}

it("keeps actions and keyboard pickers available for large selections", async () => {
  canEdit.mockReturnValue(true);
  useBulkSelectionStore
    .getState()
    .selectTasks(Array.from({ length: 10_000 }, (_, i) => `task-${i}`));
  render(<BoardBulkBar />, { wrapper: TooltipProvider });
  const toolbar = screen.getByRole("toolbar");
  expect(within(toolbar).getByText("10000")).toBeInTheDocument();
  expect(
    within(toolbar).getByRole("button", { name: "tasks:bulk.moveToBacklog" }),
  ).toBeVisible();

  act(() => useBulkRequestStore.getState().send("status", null));
  const search = await screen.findByPlaceholderText(
    "tasks:bulk.statusPlaceholder",
  );
  expect(useBulkRequestStore.getState().request).toBeNull();
  expect(
    screen.queryByPlaceholderText("tasks:bulk.priorityPlaceholder"),
  ).toBeNull();
  fireEvent.keyDown(search, { key: "Escape", code: "Escape" });
  await waitFor(() => expect(search).not.toBeInTheDocument());
  expect(useBulkSelectionStore.getState().selectedTaskIds.size).toBe(10_000);
});

it("releases a temporary selection when Escape closes its picker", async () => {
  canEdit.mockReturnValue(true);
  render(<BoardBulkBar />, { wrapper: TooltipProvider });
  expect(screen.queryByRole("toolbar")).toBeNull();
  act(() => useBulkSelectionStore.getState().selectTask("a"));
  const toolbar = screen.getByRole("toolbar");
  act(() => useBulkRequestStore.getState().send("status", "a"));
  const search = await screen.findByPlaceholderText(
    "tasks:bulk.statusPlaceholder",
  );
  fireEvent.keyDown(search, { key: "Escape", code: "Escape" });

  await waitFor(() => expect(search).not.toBeInTheDocument());
  expect(useBulkRequestStore.getState().temporaryTaskId).toBeNull();
  expect(useBulkSelectionStore.getState().selectedTaskIds.size).toBe(0);
  expect(toolbar.closest("[inert]")).not.toBeNull();
  expect(within(toolbar).getByText("1")).toBeInTheDocument();
});

it("keeps new selections while an archive is refreshing the board", async () => {
  canEdit.mockReturnValue(true);
  let finishRefresh!: () => void;
  bulkArchive.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finishRefresh = resolve;
    }),
  );
  const { selectTasks, selectTask, deselectTask } =
    useBulkSelectionStore.getState();
  selectTasks(["task-1", "again"]);
  render(<BoardBulkBar />, { wrapper: TooltipProvider });
  fireEvent.click(
    screen.getByRole("button", { name: "tasks:bulk.moreActions" }),
  );
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "tasks:bulk.archive" }),
  );
  expect(bulkArchive).toHaveBeenCalledExactlyOnceWith(["task-1", "again"]);

  act(() => {
    deselectTask("again");
    selectTask("again");
    selectTask("task-2");
  });
  await act(async () => finishRefresh());

  expect(useBulkSelectionStore.getState()).toMatchObject({
    selectedTaskIds: new Set(["again", "task-2"]),
    selectionAnchorId: "task-2",
    isSelectMode: true,
  });
});

it("deletes only the tasks confirmed before selecting all with the keyboard", async () => {
  const { selectTask, setAvailableTasks } = useBulkSelectionStore.getState();
  setAvailableTasks(["task-1", "task-2", "task-3"]);
  selectTask("task-1");
  render(<BoardBulkBar />, { wrapper: TooltipProvider });

  act(() => useBulkRequestStore.getState().send("delete", null));
  const dialog = await screen.findByRole("alertdialog", {
    name: "tasks:bulk.deleteConfirmTitle 1",
  });
  const confirm = within(dialog).getByRole("button", {
    name: "common:actions.delete",
  });
  expect(bulkDelete).not.toHaveBeenCalled();

  fireEvent.keyDown(confirm, { key: "a", ctrlKey: true });
  expect(useBulkSelectionStore.getState().selectedTaskIds.size).toBe(3);
  expect(dialog).toHaveAccessibleName("tasks:bulk.deleteConfirmTitle 1");

  fireEvent.click(confirm);
  await waitFor(() => {
    expect(bulkDelete).toHaveBeenCalledExactlyOnceWith(["task-1"]);
    expect(success).toHaveBeenCalledWith("tasks:bulk.deleteSuccess 1", {
      icon: expect.anything(),
    });
    expect(useBulkSelectionStore.getState().selectedTaskIds).toEqual(
      new Set(["task-2", "task-3"]),
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

it("retries only the failed part of the confirmed delete selection", async () => {
  const { selectTasks, selectTask } = useBulkSelectionStore.getState();
  selectTasks(["a", "b"]);
  const { result } = renderHook(() => {
    const { selectionTokens, removeFromSelection } = useBulkSelectionStore();
    return useBulkActions(selectionTokens, removeFromSelection);
  });
  bulkDelete.mockRejectedValueOnce(
    new BulkDeleteError([{ id: "a", projectId: "p" }], new Error("failed")),
  );
  act(() => result.current.deleteConfirm.request());
  act(() => selectTask("c"));
  await act(() => result.current.deleteConfirm.confirm());
  expect(success).not.toHaveBeenCalled();
  expect(result.current.deleteConfirm.count).toBe(1);
  expect(useBulkSelectionStore.getState().selectedTaskIds).toEqual(
    new Set(["b", "c"]),
  );
  await act(() => result.current.deleteConfirm.confirm());
  expect(bulkDelete).toHaveBeenLastCalledWith(["b"]);
  expect(useBulkSelectionStore.getState().selectedTaskIds).toEqual(
    new Set(["c"]),
  );
});

it("keeps a task selected again while delete is pending", async () => {
  const { selectTask, deselectTask, selectTasks } =
    useBulkSelectionStore.getState();
  selectTasks(["a", "b"]);
  const { result } = renderHook(() => {
    const { selectionTokens, removeFromSelection } = useBulkSelectionStore();
    return useBulkActions(selectionTokens, removeFromSelection);
  });
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  bulkDelete.mockReturnValueOnce(pending);
  act(() => result.current.deleteConfirm.request());
  act(() => void result.current.deleteConfirm.confirm());

  act(() => {
    deselectTask("a");
    selectTask("a");
  });
  await act(async () => finish());

  expect(success).toHaveBeenCalledOnce();
  expect(useBulkSelectionStore.getState()).toMatchObject({
    selectedTaskIds: new Set(["a"]),
    selectionAnchorId: "a",
    isSelectMode: true,
  });
});

it("offers only labels on the selected tasks for removal", async () => {
  canEdit.mockReturnValue(true);
  const task = (id: string, ...names: string[]) => ({
    id,
    labels: names.map((name) => ({ id: `${id}-${name}`, name })),
  });
  board.project = {
    columns: [{ tasks: [task("a", "old"), task("c", "other")] }],
    plannedTasks: [task("b", "old")],
    archivedTasks: [task("d", "bug")],
  };
  board.labels = ["bug", "old", "other", "unused"].map((name) => ({
    id: `workspace-${name}`,
    name,
    color: "gray",
    taskId: null,
  }));
  useBulkSelectionStore.getState().selectTasks(["a", "b", "d"]);
  render(<BoardBulkBar />, { wrapper: TooltipProvider });
  fireEvent.click(
    screen.getByRole("button", { name: "tasks:bulk.moreActions" }),
  );
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "tasks:bulk.removeLabel" }),
  );

  const options = await screen.findAllByRole("option");
  expect(options.map((option) => option.textContent)).toEqual(["bug", "old"]);
  fireEvent.click(options[1]);
  await waitFor(() =>
    expect(useBulkSelectionStore.getState().selectedTaskIds.size).toBe(0),
  );
  expect(bulkRemoveLabel).toHaveBeenCalledExactlyOnceWith({
    taskIds: ["a", "b", "d"],
    labelId: "workspace-old",
  });
});

it("hides label removal when the selected tasks have no labels", async () => {
  canEdit.mockReturnValue(true);
  board.project = {
    columns: [{ tasks: [{ id: "a", labels: [] }] }],
    plannedTasks: [],
    archivedTasks: [],
  };
  useBulkSelectionStore.getState().selectTask("a");
  render(<BoardBulkBar />, { wrapper: TooltipProvider });
  fireEvent.click(
    screen.getByRole("button", { name: "tasks:bulk.moreActions" }),
  );
  await screen.findByRole("menuitem", { name: "tasks:bulk.archive" });
  expect(
    screen.queryByRole("menuitem", { name: "tasks:bulk.removeLabel" }),
  ).toBeNull();
});

it("offers other projects only to people who can edit tasks", async () => {
  canEdit.mockReturnValue(true);
  useBulkSelectionStore.getState().selectTask("a");
  const { unmount } = render(<BoardBulkBar />, { wrapper: TooltipProvider });
  const openMenu = () =>
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:bulk.moreActions" }),
    );
  openMenu();
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "tasks:bulk.moveToProject" }),
  );
  fireEvent.click(await screen.findByRole("option", { name: "Mobile app" }));
  expect(pickProject).toHaveBeenCalledExactlyOnceWith("to");
  unmount();

  canEdit.mockReturnValue(false);
  render(<BoardBulkBar />, { wrapper: TooltipProvider });
  openMenu();
  await screen.findByRole("menuitem", { name: "tasks:bulk.delete" });
  expect(
    screen.queryByRole("menuitem", { name: "tasks:bulk.moveToProject" }),
  ).toBeNull();
});
