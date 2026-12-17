import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { TaskProgressBadges } from "./task-progress-badges";
import TaskSubtasks from "./task-subtasks";

const mocks = vi.hoisted(() => ({
  canCreateTasks: vi.fn(),
  canUpdateTasks: vi.fn(),
  createTask: vi.fn(),
  createRelation: vi.fn(),
  deleteRelation: vi.fn(),
  deleteTask: vi.fn(),
  unlinkPending: false,
  getColumns: vi.fn(),
  getRelations: vi.fn(),
  fetchColumns: vi.fn(),
  updateStatus: vi.fn(),
  navigate: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));
vi.mock("motion/react", () => ({
  AnimatePresence: ({ children }: { children: unknown }) => children,
  motion: {
    div: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  },
  useReducedMotion: () => true,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/mutations/task/use-create-task", () => ({
  default: () => ({ mutateAsync: mocks.createTask, isPending: false }),
}));
vi.mock("@/hooks/mutations/task-relation/use-create-task-relation", () => ({
  default: () => ({ mutateAsync: mocks.createRelation }),
}));
vi.mock("@/hooks/mutations/task-relation/use-delete-task-relation", () => ({
  default: () => ({
    mutateAsync: mocks.deleteRelation,
    isPending: mocks.unlinkPending,
  }),
}));
vi.mock("@/hooks/mutations/task/use-delete-task", () => ({
  useDeleteTask: () => ({ mutateAsync: mocks.deleteTask }),
}));
vi.mock("@/hooks/mutations/task/use-update-task-status", () => ({
  useUpdateTaskStatus: () => ({ mutateAsync: mocks.updateStatus }),
}));
vi.mock("@/hooks/queries/column/use-get-columns", () => ({
  useGetColumns: () => mocks.getColumns(),
}));
vi.mock("@/hooks/queries/task-relation/use-get-task-relations", () => ({
  default: () => mocks.getRelations(),
}));
vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: { id: "workspace-1" } }),
}));
vi.mock(
  "@/hooks/queries/workspace-users/use-get-active-workspace-users",
  () => ({
    useGetActiveWorkspaceUsers: () => ({ data: { members: [] } }),
  }),
);
vi.mock("@/hooks/queries/project/use-get-projects", () => ({
  default: () => ({ data: [] }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canCreateTasks: mocks.canCreateTasks,
    canUpdateTasks: mocks.canUpdateTasks,
  }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { error: mocks.toastError, success: vi.fn() },
}));

beforeEach(() => {
  mocks.createTask.mockReset();
  mocks.createRelation.mockReset();
  mocks.deleteRelation.mockReset();
  mocks.deleteTask.mockReset();
  mocks.unlinkPending = false;
  mocks.getRelations.mockReturnValue({ data: [] });
  mocks.canCreateTasks.mockReturnValue(true);
  mocks.canUpdateTasks.mockReturnValue(true);
  mocks.getColumns.mockReturnValue({
    data: [
      { id: "todo", slug: "to-do", name: "To Do", isFinal: false },
      { id: "done", slug: "done", name: "Done", isFinal: true },
    ],
    isLoading: false,
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("TaskSubtasks", () => {
  function startSubtask() {
    render(
      <TaskSubtasks
        taskId="parent"
        projectId="project"
        workspaceId="workspace"
        parentStatus="in-progress"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "tasks:subtasks.addAction tasks:subtasks.title",
      }),
    );
    const input = screen.getByPlaceholderText(
      "tasks:subtasks.inputPlaceholder",
    );
    fireEvent.change(input, { target: { value: "設計" } });
    return input;
  }

  it("creates only once while the task and then its parent link are saving", async () => {
    let finishTask!: (task: { id: string }) => void;
    let finishLink!: () => void;
    mocks.createTask.mockReturnValue(
      new Promise((resolve) => {
        finishTask = resolve;
      }),
    );
    mocks.createRelation.mockReturnValue(
      new Promise<void>((resolve) => {
        finishLink = resolve;
      }),
    );
    const input = startSubtask();
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(input, { key: "Enter" });
    finishTask({ id: "child" });
    await waitFor(() => expect(mocks.createRelation).toHaveBeenCalled());
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:subtasks.addAction" }),
    );
    finishLink();
    await waitFor(() => expect(input).not.toBeInTheDocument());
    expect(mocks.createTask).toHaveBeenCalledOnce();
    expect(mocks.createRelation).toHaveBeenCalledOnce();
  });

  it("does not submit or discard while choosing an IME candidate", () => {
    const input = startSubtask();
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    fireEvent.keyDown(input, { key: "Escape", isComposing: true });
    expect(mocks.createTask).not.toHaveBeenCalled();
    expect(input).toBeInTheDocument();
  });

  it("keeps the draft editable if creating a subtask fails", async () => {
    mocks.createTask
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ id: "child" });
    mocks.createRelation.mockResolvedValue({});
    const input = startSubtask();
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(input).toHaveValue("設計");
    expect(input).not.toHaveAttribute("readonly");
    expect(mocks.createRelation).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "Updated" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(input).not.toBeInTheDocument());
    expect(mocks.createTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Updated" }),
    );
    expect(mocks.createRelation).toHaveBeenCalledOnce();
  });

  it("retries the link without making another task after a link failure", async () => {
    mocks.createTask.mockResolvedValue({ id: "child" });
    mocks.createRelation
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({});
    const input = startSubtask();
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(input).not.toBeInTheDocument());
    expect(mocks.createTask).toHaveBeenCalledOnce();
    expect(mocks.createRelation).toHaveBeenCalledTimes(2);
    expect(mocks.createRelation).toHaveBeenLastCalledWith({
      sourceTaskId: "parent",
      targetTaskId: "child",
      relationType: "subtask",
      confirmExisting: true,
    });
  });

  it("creates a subtask as planned when its parent is planned", async () => {
    mocks.createTask.mockResolvedValue({ id: "subtask-1" });
    mocks.createRelation.mockResolvedValue({});

    render(
      <TaskSubtasks
        taskId="parent-1"
        projectId="project-1"
        workspaceId="workspace-1"
        parentStatus="planned"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "tasks:subtasks.addAction tasks:subtasks.title",
      }),
    );
    fireEvent.change(
      screen.getByPlaceholderText("tasks:subtasks.inputPlaceholder"),
      {
        target: { value: "Design login form" },
      },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:subtasks.addAction" }),
    );

    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledTimes(1));
    expect(mocks.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ status: "planned" }),
    );
  });

  it("uses the project's first active column for an active parent", async () => {
    mocks.createTask.mockResolvedValue({ id: "subtask-2" });
    mocks.createRelation.mockResolvedValue({});

    render(
      <TaskSubtasks
        taskId="parent-2"
        projectId="project-1"
        workspaceId="workspace-1"
        parentStatus="in-progress"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "tasks:subtasks.addAction tasks:subtasks.title",
      }),
    );
    fireEvent.change(
      screen.getByPlaceholderText("tasks:subtasks.inputPlaceholder"),
      {
        target: { value: "Implement login form" },
      },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:subtasks.addAction" }),
    );

    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledTimes(1));
    expect(mocks.createTask).toHaveBeenCalledWith(
      expect.objectContaining({ status: "to-do" }),
    );
  });

  it("blocks active-parent creation until project columns are available", () => {
    mocks.getColumns.mockReturnValue({ data: [], isLoading: true });

    render(
      <TaskSubtasks
        taskId="parent-3"
        projectId="project-1"
        workspaceId="workspace-1"
        parentStatus="in-progress"
      />,
    );

    expect(
      screen.getByRole("button", {
        name: "tasks:subtasks.addAction tasks:subtasks.title",
      }),
    ).toBeDisabled();
  });

  it("hides subtask creation without task-create permission", () => {
    mocks.canCreateTasks.mockReturnValue(false);

    render(
      <TaskSubtasks
        taskId="parent-4"
        projectId="project-1"
        workspaceId="workspace-1"
        parentStatus="planned"
      />,
    );

    expect(
      screen.queryByRole("button", {
        name: "tasks:subtasks.addAction tasks:subtasks.title",
      }),
    ).not.toBeInTheDocument();
  });
});

vi.mock("@/fetchers/column/get-columns", () => ({
  default: (projectId: string) => mocks.fetchColumns(projectId),
}));
vi.mock(
  "@/components/kanban-board/task-card-context-menu/task-card-context-menu-content",
  () => ({
    default: () => null,
  }),
);
vi.mock("./sections/reference-assignee-button", () => ({
  ReferenceAssigneeButton: () => null,
}));
function renderCrossProjectChild(
  isCompleted: boolean,
  status = isCompleted ? "shipped" : "queued",
) {
  mocks.getRelations.mockReturnValue({
    data: [
      {
        id: "relation",
        relationType: "subtask",
        sourceTaskId: "parent",
        targetTaskId: "child",
        targetTask: {
          id: "child",
          projectId: "child-project",
          title: "Child",
          status,
          isCompleted,
        },
      },
    ],
  });
  return render(
    <>
      <TaskProgressBadges
        task={{
          description: null,
          subtaskCounts: { completed: isCompleted ? 1 : 0, total: 1 },
        }}
        asText
      />
      <TaskSubtasks
        taskId="parent"
        projectId="parent-project"
        workspaceId="workspace-1"
        parentStatus="to-do"
      />
    </>,
  );
}
describe("cross-project subtask progress", () => {
  it("unlinks the relation without deleting the child task", async () => {
    mocks.deleteRelation.mockResolvedValue({});
    renderCrossProjectChild(false);
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:subtasks.removeChild" }),
    );
    await waitFor(() =>
      expect(mocks.deleteRelation).toHaveBeenCalledWith("relation"),
    );
    expect(mocks.deleteTask).not.toHaveBeenCalled();
  });

  it("hides unlink without update permission and disables it while saving", () => {
    mocks.canUpdateTasks.mockReturnValue(false);
    const view = renderCrossProjectChild(false);
    expect(
      screen.queryByRole("button", { name: "tasks:subtasks.removeChild" }),
    ).not.toBeInTheDocument();
    mocks.canUpdateTasks.mockReturnValue(true);
    mocks.unlinkPending = true;
    view.rerender(
      <TaskSubtasks
        taskId="parent"
        projectId="parent-project"
        workspaceId="workspace-1"
        parentStatus="to-do"
      />,
    );
    expect(
      screen.getByRole("button", { name: "tasks:subtasks.removeChild" }),
    ).toBeDisabled();
  });

  it("reports an unlink failure without deleting the child", async () => {
    mocks.deleteRelation.mockRejectedValue(new Error("offline"));
    renderCrossProjectChild(false);
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:subtasks.removeChild" }),
    );
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("offline"),
    );
    expect(mocks.deleteTask).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Child" })).toBeInTheDocument();
  });

  it("does not intercept keyboard activation of the unlink button", () => {
    renderCrossProjectChild(false);
    const button = screen.getByRole("button", {
      name: "tasks:subtasks.removeChild",
    });
    fireEvent.mouseDown(button);
    button.focus();
    expect(fireEvent.keyDown(button, { key: "Enter" })).toBe(true);
    expect(fireEvent.keyDown(button, { key: " " })).toBe(true);
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
  it.each([true, false])(
    "displays archived completion=%s without restoring the child on toggle",
    (completed) => {
      renderCrossProjectChild(completed, "archived");
      const toggle = screen.getByRole("button", {
        name: "tasks:subtasks.completeAria",
      });
      expect(toggle).toHaveAttribute("aria-pressed", String(completed));
      expect(toggle).toBeDisabled();
      expect(screen.getByText("tasks:status.archived")).toBeInTheDocument();
      expect(screen.getAllByText(completed ? "1/1" : "0/1")).toHaveLength(2);
      fireEvent.click(toggle);
      expect(mocks.fetchColumns).not.toHaveBeenCalled();
      expect(mocks.updateStatus).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Child" }));
      expect(mocks.navigate).toHaveBeenCalled();
    },
  );
  it.each([true, false])(
    "agrees with the board for completion=%s in a different workflow",
    (completed) => {
      renderCrossProjectChild(completed);
      expect(screen.getAllByText(completed ? "1/1" : "0/1")).toHaveLength(2);
      expect(
        screen.getByRole("button", { name: "tasks:subtasks.completeAria" }),
      ).toHaveAttribute("aria-pressed", String(completed));
    },
  );
  it.each([true, false])(
    "toggles completion=%s using the child's columns",
    async (completed) => {
      mocks.fetchColumns.mockResolvedValue([
        { slug: "queued", isFinal: false },
        { slug: "shipped", isFinal: true },
      ]);
      renderCrossProjectChild(completed);
      fireEvent.click(
        screen.getByRole("button", { name: "tasks:subtasks.completeAria" }),
      );
      await waitFor(() =>
        expect(mocks.updateStatus).toHaveBeenCalledWith(
          expect.objectContaining({
            id: "child",
            projectId: "child-project",
            status: completed ? "queued" : "shipped",
          }),
        ),
      );
      expect(mocks.fetchColumns).toHaveBeenCalledWith("child-project");
    },
  );
  it.each([true, false])(
    "uses displayed completion=%s and skips a status shared by open and final columns",
    async (completed) => {
      mocks.fetchColumns.mockResolvedValue([
        { slug: "review", isFinal: false },
        { slug: "review", isFinal: true },
        { slug: "queued", isFinal: false },
        { slug: "shipped", isFinal: true },
      ]);
      renderCrossProjectChild(completed, "review");
      const toggle = screen.getByRole("button", {
        name: "tasks:subtasks.completeAria",
      });
      expect(toggle).toHaveAttribute("aria-pressed", String(completed));
      fireEvent.click(toggle);
      await waitFor(() => expect(mocks.updateStatus).toHaveBeenCalledOnce());
      expect(mocks.updateStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "child",
          status: completed ? "queued" : "shipped",
        }),
      );
    },
  );
  it.each([true, false])(
    "declines ambiguous or reserved destinations from completion=%s",
    async (completed) => {
      mocks.fetchColumns.mockResolvedValue([
        { slug: "review", isFinal: false },
        { slug: "review", isFinal: true },
        { slug: "planned", isFinal: !completed },
        { slug: "archived", isFinal: !completed },
      ]);
      renderCrossProjectChild(completed, "review");
      fireEvent.click(
        screen.getByRole("button", { name: "tasks:subtasks.completeAria" }),
      );
      await waitFor(() =>
        expect(mocks.toastError).toHaveBeenCalledWith(
          "tasks:subtasks.noCompletionColumn",
        ),
      );
      expect(mocks.updateStatus).not.toHaveBeenCalled();
    },
  );
  it("does not invent a status when the workflow has no final column", async () => {
    mocks.fetchColumns.mockResolvedValue([{ slug: "queued", isFinal: false }]);
    renderCrossProjectChild(false);
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:subtasks.completeAria" }),
    );
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        "tasks:subtasks.noCompletionColumn",
      ),
    );
    expect(mocks.updateStatus).not.toHaveBeenCalled();
  });
  it("opens the child in its own project", () => {
    renderCrossProjectChild(true);
    fireEvent.click(screen.getByRole("button", { name: "Child" }));
    expect(mocks.navigate).toHaveBeenCalledWith(
      expect.objectContaining({
        params: {
          workspaceId: "workspace-1",
          projectId: "child-project",
          taskId: "child",
        },
      }),
    );
  });
});
