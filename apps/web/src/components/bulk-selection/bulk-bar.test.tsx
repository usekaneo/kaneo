import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import useBulkSelectionStore from "@/store/bulk-selection";
import { BulkBar } from "./bulk-bar";
import { useBulkRequestStore } from "./bulk-request-store";

const { bulkDelete, canEdit, success } = vi.hoisted(() => ({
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
  useBulkOperations: () => ({ bulkDelete, isDeleting: false }),
}));

vi.mock("@/hooks/queries/task/use-cached-project", () => ({
  useCachedProject: () => undefined,
}));

vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({}),
}));

vi.mock("@/hooks/queries/workspace-users/use-get-project-members", () => ({
  default: () => ({}),
}));

vi.mock("@/hooks/queries/label/use-get-labels-by-workspace", () => ({
  default: () => ({}),
}));

vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canUpdateTasks: canEdit,
    canDeleteTasks: () => true,
    canAssignTasks: canEdit,
    canUpdateLabels: canEdit,
  }),
}));

vi.mock("@/lib/toast", () => ({ toast: { success } }));

afterEach(() => {
  cleanup();
  canEdit.mockReset();
  useBulkSelectionStore.setState(useBulkSelectionStore.getInitialState());
  useBulkRequestStore.setState(useBulkRequestStore.getInitialState());
});

function BoardBulkBar() {
  const { selectedTaskIds, clearSelection, selectAll } =
    useBulkSelectionStore();
  return (
    <BulkBar
      variant="board"
      selectedTaskIds={selectedTaskIds}
      clearSelection={clearSelection}
      selectAll={selectAll}
      getFocusedTaskId={() => null}
    />
  );
}

it("keeps all actions and keyboard pickers available when the count wraps", async () => {
  canEdit.mockReturnValue(true);
  const selectedTaskIds = new Set(
    Array.from({ length: 10_000 }, (_, i) => `task-${i}`),
  );
  useBulkSelectionStore.setState({ selectedTaskIds });
  render(<BoardBulkBar />, { wrapper: TooltipProvider });
  const toolbar = screen.getByRole("toolbar");
  expect(toolbar).toHaveClass("flex-wrap", "max-sm:min-h-12");
  expect(toolbar.parentElement).toHaveClass(
    "sm:w-max",
    "max-w-[calc(100vw-2rem)]",
  );
  expect(within(toolbar).getByText("10000")).toBeInTheDocument();
  expect(within(toolbar).getAllByRole("button")).toHaveLength(8);
  const move = within(toolbar).getByRole("button", {
    name: "tasks:bulk.moveToBacklog",
  });
  expect(move.parentElement).toHaveClass("flex-wrap");
  expect(move).toHaveClass("max-sm:size-9");

  act(() => useBulkRequestStore.getState().send("status", null));
  const search = await screen.findByPlaceholderText(
    "tasks:bulk.statusPlaceholder",
  );
  fireEvent.keyDown(search, { key: "Escape", code: "Escape" });
  await waitFor(() => expect(search).not.toBeInTheDocument());
  expect(useBulkSelectionStore.getState().selectedTaskIds.size).toBe(10_000);

  fireEvent.click(
    within(toolbar).getByRole("button", { name: "tasks:bulk.moreActions" }),
  );
  expect(
    await screen.findByRole("menuitem", { name: "tasks:bulk.archive" }),
  ).toBeVisible();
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
    expect(useBulkSelectionStore.getState().selectedTaskIds.size).toBe(0);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

it("keeps toolbar actions constrained within borders without wrapping button text", () => {
  canEdit.mockReturnValue(true);
  useBulkSelectionStore.getState().toggleSelection("task-1");
  render(
    <TooltipProvider>
      <BoardBulkBar />
    </TooltipProvider>,
  );
  const toolbar = document.querySelector('[data-slot="toolbar"]');
  expect(toolbar?.className).toContain("max-w-full");
  const moveBtn = screen.getByRole("button", {
    name: "tasks:bulk.moveToBacklog",
  });
  expect(moveBtn.className).toContain("whitespace-nowrap");
});
