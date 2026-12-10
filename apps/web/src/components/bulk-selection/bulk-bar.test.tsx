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

const { bulkDelete, success } = vi.hoisted(() => ({
  bulkDelete: vi.fn().mockResolvedValue(undefined),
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
    canUpdateTasks: () => false,
    canDeleteTasks: () => true,
    canAssignTasks: () => false,
    canUpdateLabels: () => false,
  }),
}));

vi.mock("@/lib/toast", () => ({ toast: { success } }));

afterEach(() => {
  cleanup();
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
