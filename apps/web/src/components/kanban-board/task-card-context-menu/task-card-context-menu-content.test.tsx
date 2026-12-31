import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type Task from "@/types/task";
import TaskCardContextMenuContent from "./task-card-context-menu-content";

const duplicateTask = vi.fn();
const updateStatus = vi.fn();
const canCreateTasks = vi.fn(() => true);
const canUpdateTasks = vi.fn(() => true);
const canUpdateLabels = vi.fn(() => true);
const getColumns = vi.fn();
const getQueryData = vi.fn();
vi.mock("@/components/shared/modals/create-task-modal", () => ({
  default: ({
    parentTaskId,
    parentTaskTitle,
    projectId,
  }: {
    parentTaskId?: string;
    parentTaskTitle?: string;
    projectId?: string;
  }) => (
    <div data-testid="create-subtask-modal">
      {parentTaskId}:{projectId}:{parentTaskTitle}
    </div>
  ),
}));
vi.mock("@/hooks/mutations/task/use-duplicate-task", () => ({
  useDuplicateTask: () => ({ mutate: duplicateTask }),
}));

afterEach(() => {
  canCreateTasks.mockReturnValue(true);
  canUpdateTasks.mockReturnValue(true);
  canUpdateLabels.mockReturnValue(true);
  getColumns.mockReset();
  getQueryData.mockReset();
  cleanup();
  vi.clearAllMocks();
});

vi.mock("@/components/ui/context-menu", () => {
  const group = ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  );
  return {
    ContextMenuContent: group,
    ContextMenuSub: group,
    ContextMenuSubContent: group,
    ContextMenuSubTrigger: group,
    ContextMenuCheckboxItem: group,
    ContextMenuSeparator: () => null,
    ContextMenuItem: ({
      children,
      onClick,
    }: {
      children: React.ReactNode;
      onClick?: () => void;
    }) => (
      <button type="button" onClick={onClick}>
        {children}
      </button>
    ),
  };
});

vi.mock("@/hooks/queries/column/use-get-columns", () => ({
  useGetColumns: (projectId: string) => getColumns(projectId) ?? {},
}));

vi.mock("@/hooks/queries/workspace-users/use-get-project-members", () => ({
  default: () => ({ data: [] }),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ getQueryData }),
}));

vi.mock("@/hooks/mutations/task/use-update-task", () => ({
  useUpdateTask: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("@/hooks/mutations/task/use-update-task-assignee", () => ({
  useUpdateTaskAssignee: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("@/hooks/mutations/task/use-update-task-description", () => ({
  useUpdateTaskDescription: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("./due-date-submenu", () => ({ DueDateSubmenu: () => null }));

vi.mock("@/hooks/mutations/task/use-update-task-status", () => ({
  useUpdateTaskStatus: () => ({ mutateAsync: updateStatus }),
}));

vi.mock("@/hooks/mutations/task/use-update-task-status-priority", () => ({
  useUpdateTaskPriority: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("@/hooks/mutations/task/use-update-task-title", () => ({
  useUpdateTaskTitle: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canCreateTasks,
    canUpdateTasks,
    canDeleteTasks: () => true,
    canAssignTasks: () => true,
    canUpdateLabels,
  }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { title?: string }) =>
      options?.title ? `${key}|${options.title}` : key,
  }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

const task = {
  id: "task-1",
  title: "Test task",
  number: 1,
  description: null,
  status: "to-do",
  priority: null,
  startDate: null,
  dueDate: null,
  position: 1,
  createdAt: "2026-08-05T00:00:00.000Z",
  userId: null,
  assigneeId: null,
  assigneeName: null,
  projectId: "project-1",
} as const satisfies Task;

const taskCardContext = {
  projectId: "project-1",
  worskpaceId: "workspace-1",
};

function menu(taskToRender: Task = task) {
  return (
    <TaskCardContextMenuContent
      task={taskToRender}
      taskCardContext={taskCardContext}
      onDeleteClick={vi.fn()}
    />
  );
}

describe("TaskCardContextMenuContent", () => {
  it("opens the create dialog in the selected subtask's own project", () => {
    render(menu({ ...task, projectId: "project-2" }));
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:subtasks.create" }),
    );
    expect(screen.getByTestId("create-subtask-modal")).toHaveTextContent(
      "task-1:project-2:Test task",
    );
  });

  it("uses the child's cached workflow until its own project columns load", () => {
    const child = { ...task, projectId: "project-2" };
    getColumns.mockReturnValue({ isError: true });
    getQueryData.mockImplementation((key: unknown[]) =>
      key[0] === "tasks" && key[1] === child.projectId
        ? { columns: [{ slug: "cached", name: "Cached status" }] }
        : undefined,
    );
    const { rerender } = render(menu(child));
    expect(screen.getByText("Cached status")).toBeInTheDocument();

    getColumns.mockImplementation((id: string) => ({
      data: id === child.projectId ? [{ slug: "new", name: "New status" }] : [],
    }));
    rerender(menu(child));
    expect(screen.getByText("New status")).toBeInTheDocument();
    expect(screen.queryByText("Cached status")).toBeNull();
  });

  it("reports loading and failure when no workflow is cached", () => {
    const { rerender } = render(menu());
    expect(screen.getByText("common:empty.loading")).toBeInTheDocument();
    getColumns.mockReturnValue({ isError: true });
    rerender(menu());
    expect(
      screen.getByText("common:modals.createTask.statusLoadError"),
    ).toBeInTheDocument();
    expect(screen.queryByText("common:empty.loading")).toBeNull();
  });

  it("hides creation and duplication without create permission", () => {
    canCreateTasks.mockReturnValue(false);
    render(menu());
    expect(screen.queryByText("tasks:subtasks.create")).toBeNull();
    expect(screen.queryByText("tasks:actions.duplicate")).toBeNull();
  });

  it("allows duplication but not subtask creation without update permission", () => {
    canUpdateTasks.mockReturnValue(false);
    render(menu());
    expect(screen.queryByText("tasks:subtasks.create")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:actions.duplicate" }),
    );
    expect(duplicateTask).toHaveBeenCalledWith({
      taskId: task.id,
      title: "tasks:duplicate.titleSuffix|Test task",
    });
  });

  it("marks the task as planned and removes the action after the update", () => {
    const { rerender } = render(menu());
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:actions.markAsPlanned" }),
    );
    expect(updateStatus).toHaveBeenCalledExactlyOnceWith({
      ...task,
      status: "planned",
    });
    rerender(menu({ ...task, status: "planned" }));
    expect(screen.queryByText("tasks:actions.markAsPlanned")).toBeNull();
  });

  it("only offers labels when the user can update them", () => {
    canUpdateLabels.mockReturnValue(false);
    render(menu());
    expect(
      screen.queryByText("tasks:properties.labels"),
    ).not.toBeInTheDocument();
  });
});
