import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { useBulkRequestStore } from "@/components/bulk-selection/bulk-request-store";
import { shortcutRegistry } from "@/lib/shortcuts/registry";
import { ShortcutTestWrapper } from "@/lib/shortcuts/shortcut-test-wrapper";
import useBulkSelectionStore from "@/store/bulk-selection";
import type { ProjectWithTasks } from "@/types/project";
import { useTaskActionShortcuts } from "./use-task-action-shortcuts";

const mocks = vi.hoisted(() => ({
  project: undefined as ProjectWithTasks | undefined,
  bulkAssign: vi.fn(),
  bulkDueDate: vi.fn(),
  writeText: vi.fn(),
  canUpdateTasks: true,
  canAssignTasks: true,
}));

vi.mock("@/hooks/queries/task/use-cached-project", () => ({
  useCachedProject: () => mocks.project,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ getQueryData: () => [] }),
}));
vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: { id: "workspace-1", slug: "acme" } }),
}));
vi.mock("@/hooks/mutations/task/use-bulk-operations", () => ({
  useBulkOperations: () => ({
    bulkAssign: mocks.bulkAssign,
    bulkDueDate: mocks.bulkDueDate,
  }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canUpdateTasks: () => mocks.canUpdateTasks,
    canAssignTasks: () => mocks.canAssignTasks,
    canDeleteTasks: () => true,
    canUpdateLabels: () => true,
  }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { message: vi.fn(), error: vi.fn() },
}));

const task = (id: string, number: number) => ({
  id,
  number,
  title: `Task ${number}`,
  projectId: "project-1",
});

const press = (init: KeyboardEventInit) =>
  fireEvent.keyDown(document.body, init);
const selection = () => useBulkSelectionStore.getState();

let rerender: () => void;
beforeEach(() => {
  mocks.canUpdateTasks = true;
  mocks.canAssignTasks = true;
  mocks.bulkAssign.mockResolvedValue(undefined);
  mocks.bulkDueDate.mockResolvedValue(undefined);
  mocks.writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: mocks.writeText },
  });
  mocks.project = {
    id: "project-1",
    slug: "KAN",
    workspaceId: "workspace-1",
    columns: [{ id: "todo", tasks: [task("a", 1), task("b", 2)] }],
    plannedTasks: [task("c", 3)],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  rerender = renderHook(() => useTaskActionShortcuts(useBulkSelectionStore), {
    wrapper: ShortcutTestWrapper,
  }).rerender;
});

afterEach(() => {
  cleanup();
  shortcutRegistry.reset();
  selection().clearSelection();
  selection().clearFocus();
  useBulkRequestStore.setState({ request: null, temporaryTaskId: null });
  vi.clearAllMocks();
});

describe("useTaskActionShortcuts", () => {
  it("only opens a temporary status picker once a task has focus", () => {
    press({ key: "s", code: "KeyS" });
    expect(useBulkRequestStore.getState().request).toBeNull();

    act(() => selection().setFocusedTask("a"));

    press({ key: "s", code: "KeyS" });

    expect(selection().selectedTaskIds).toEqual(new Set(["a"]));
    expect(useBulkRequestStore.getState()).toMatchObject({
      request: "status",
      temporaryTaskId: "a",
    });
  });

  it("keeps an existing selection as the target", () => {
    act(() => {
      selection().selectTasks(["a", "b"]);
      selection().setFocusedTask("c");
    });

    press({ key: "p", code: "KeyP" });

    expect(selection().selectedTaskIds).toEqual(new Set(["a", "b"]));
    expect(useBulkRequestStore.getState()).toMatchObject({
      request: "priority",
      temporaryTaskId: null,
    });
  });

  it("assigns the selection to the current user and clears it", async () => {
    act(() => selection().selectTasks(["a", "b"]));

    press({ key: "i", code: "KeyI" });
    await act(async () => {});

    expect(mocks.bulkAssign).toHaveBeenCalledWith({
      taskIds: ["a", "b"],
      userId: "user-1",
    });
    expect(selection().selectedTaskIds.size).toBe(0);
  });

  it("keeps later selections when a due date change finishes", async () => {
    act(() => selection().selectTasks(["a", "b"]));
    press({ key: "D", code: "KeyD", ctrlKey: true, shiftKey: true });
    act(() => selection().selectTask("c"));
    await act(async () => {});

    expect(mocks.bulkDueDate).toHaveBeenCalledOnce();
    expect(selection().selectedTaskIds).toEqual(new Set(["c"]));
  });

  it("preserves tasks selected again during a keyboard assignment", async () => {
    act(() => selection().selectTasks(["a", "b"]));
    press({ key: "i", code: "KeyI" });
    act(() => {
      selection().clearSelection();
      selection().selectTask("a");
    });
    await act(async () => {});

    expect(mocks.bulkAssign).toHaveBeenCalledOnce();
    expect(selection().selectedTaskIds).toEqual(new Set(["a"]));
    expect(selection().selectionAnchorId).toBe("a");
  });

  it("removes the due date of the focused task without selecting it", async () => {
    act(() => selection().setFocusedTask("c"));

    press({ key: "D", code: "KeyD", ctrlKey: true, shiftKey: true });
    await act(async () => {});

    expect(mocks.bulkDueDate).toHaveBeenCalledWith({
      taskIds: ["c"],
      dueDate: null,
    });
    expect(selection().selectedTaskIds.size).toBe(0);
  });

  it("respects edit and assign permissions", () => {
    mocks.canUpdateTasks = false;
    mocks.canAssignTasks = false;
    rerender();
    act(() => selection().setFocusedTask("a"));

    press({ key: "s", code: "KeyS" });
    press({ key: "i", code: "KeyI" });

    expect(useBulkRequestStore.getState().request).toBeNull();
    expect(mocks.bulkAssign).not.toHaveBeenCalled();
  });

  it("copies the focused task's ID and title", async () => {
    act(() => selection().setFocusedTask("b"));

    press({ key: ".", code: "Period", ctrlKey: true });
    press({ key: '"', code: "Quote", ctrlKey: true, shiftKey: true });
    await act(async () => {});

    expect(mocks.writeText.mock.calls).toEqual([["KAN-2"], ["Task 2"]]);
  });
});
