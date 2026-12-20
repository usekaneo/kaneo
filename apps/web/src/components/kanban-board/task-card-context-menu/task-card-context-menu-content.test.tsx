import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type Task from "@/types/task";
import TaskCardContextMenuContent from "./task-card-context-menu-content";

const duplicateTask = vi.fn();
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

vi.mock("@/components/ui/context-menu", () => ({
  ContextMenuContent: ({
    children,
  }: {
    children: React.ReactNode;
  }): React.JSX.Element => <div>{children}</div>,
  ContextMenuItem: ({
    children,
    onClick,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
  }): React.JSX.Element => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
  ContextMenuSeparator: (): React.JSX.Element => <div />,
  ContextMenuSub: ({
    children,
  }: {
    children: React.ReactNode;
  }): React.JSX.Element => <div>{children}</div>,
  ContextMenuSubContent: ({
    children,
  }: {
    children: React.ReactNode;
  }): React.JSX.Element => <div>{children}</div>,
  ContextMenuSubTrigger: ({
    children,
  }: {
    children: React.ReactNode;
  }): React.JSX.Element => <div>{children}</div>,
  ContextMenuCheckboxItem: ({
    children,
  }: {
    children: React.ReactNode;
  }): React.JSX.Element => <div>{children}</div>,
}));

vi.mock("@/hooks/queries/column/use-get-columns", () => ({
  useGetColumns: (projectId: string) =>
    getColumns(projectId) ?? {
      data:
        projectId === "project-2"
          ? [
              {
                slug: "child-only",
                name: "Child project status",
                isFinal: false,
              },
            ]
          : [
              {
                slug: "parent-only",
                name: "Parent project status",
                isFinal: false,
              },
            ],
    },
}));

vi.mock(
  "@/hooks/queries/workspace-users/use-get-active-workspace-users",
  () => ({
    useGetActiveWorkspaceUsers: () => ({
      data: { members: [] },
    }),
  }),
);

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

vi.mock("@/hooks/mutations/task/use-update-task-due-date", () => ({
  useUpdateTaskDueDate: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("@/hooks/mutations/task/use-update-task-status", () => ({
  useUpdateTaskStatus: () => ({ mutateAsync: vi.fn() }),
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

vi.mock("@/hooks/queries/task/use-cached-project", () => ({
  useCachedProject: () => ({ columns: [] }),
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

function renderTask(taskToRender: Task) {
  render(
    <TaskCardContextMenuContent
      task={taskToRender}
      taskCardContext={taskCardContext}
      onDeleteClick={vi.fn()}
    />,
  );
}

describe("TaskCardContextMenuContent", () => {
  it("opens the create dialog with this task as parent", () => {
    renderTask(task);
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:subtasks.create" }),
    );
    expect(screen.getByTestId("create-subtask-modal")).toHaveTextContent(
      "task-1:project-1:Test task",
    );
  });

  it("uses the subtask project's columns for its status options", () => {
    renderTask({ ...task, projectId: "project-2" });

    expect(screen.getByText("Child project status")).toBeInTheDocument();
    expect(screen.queryByText("Parent project status")).not.toBeInTheDocument();
  });

  it("uses the task project's cached board columns while its workflow is unavailable", () => {
    getColumns.mockReturnValue({ data: undefined, isError: true });
    getQueryData.mockImplementation((key: unknown[]) =>
      key[0] === "tasks" && key[1] === "project-2"
        ? {
            columns: [
              { slug: "cached", name: "Cached status", isFinal: false },
            ],
          }
        : [],
    );
    renderTask({ ...task, projectId: "project-2" });
    expect(screen.getByText("Cached status")).toBeInTheDocument();
    expect(getQueryData).toHaveBeenCalledWith(["tasks", "project-2"]);
  });

  it.each([
    [false, "common:empty.loading"],
    [true, "common:modals.createTask.statusLoadError"],
  ])(
    "shows workflow loading or failure when no board is cached",
    (isError, label) => {
      getColumns.mockReturnValue({ data: undefined, isError });
      getQueryData.mockReturnValue(undefined);
      renderTask(task);
      expect(screen.getByText(label)).toBeInTheDocument();
    },
  );

  it.each(["create", "update"])(
    "hides subtask creation without %s permission",
    (permission) => {
      if (permission === "create") canCreateTasks.mockReturnValue(false);
      else canUpdateTasks.mockReturnValue(false);
      renderTask(task);
      expect(
        screen.queryByText("tasks:subtasks.create"),
      ).not.toBeInTheDocument();
    },
  );

  it("hides Mark as planned for planned tasks", () => {
    renderTask({
      ...task,
      status: "planned",
    });

    expect(
      screen.queryByText("tasks:actions.markAsPlanned"),
    ).not.toBeInTheDocument();
  });

  it("shows Mark as planned for tasks that are not planned", () => {
    renderTask(task);

    expect(screen.getByText("tasks:actions.markAsPlanned")).toBeInTheDocument();
  });

  it("only offers labels when the user can update them", () => {
    canUpdateLabels.mockReturnValue(false);
    renderTask(task);
    expect(
      screen.queryByText("tasks:properties.labels"),
    ).not.toBeInTheDocument();
  });
});

it("duplicates using the localized title suffix", () => {
  renderTask(task);
  fireEvent.click(
    screen.getByRole("button", { name: "tasks:actions.duplicate" }),
  );
  expect(duplicateTask).toHaveBeenCalledWith({
    taskId: task.id,
    title: `tasks:duplicate.titleSuffix|${task.title}`,
  });
});
it("hides duplication without task-create permission", () => {
  canCreateTasks.mockReturnValue(false);
  renderTask(task);
  expect(screen.queryByText("tasks:actions.duplicate")).toBeNull();
});
