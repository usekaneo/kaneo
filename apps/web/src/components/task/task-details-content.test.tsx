import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import TaskDetailsContent from "./task-details-content";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  getProject: vi.fn(),
  getRelations: vi.fn(),
  deleteRelation: vi.fn(),
  canUpdateTasks: vi.fn(),
  toastError: vi.fn(),
  unlinkPending: false,
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/queries/project/use-get-project", () => ({
  default: (params: { id: string; workspaceId: string }) =>
    mocks.getProject(params),
}));
vi.mock("@/hooks/queries/task/use-get-task", () => ({
  default: () => ({ data: undefined }),
}));
vi.mock("@/hooks/queries/task-relation/use-get-task-relations", () => ({
  default: () => mocks.getRelations(),
}));
vi.mock("@/hooks/mutations/task-relation/use-delete-task-relation", () => ({
  default: () => ({
    mutateAsync: mocks.deleteRelation,
    isPending: mocks.unlinkPending,
  }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({ canUpdateTasks: mocks.canUpdateTasks }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { error: mocks.toastError },
}));
vi.mock("@/hooks/queries/external-link/use-external-links", () => ({
  default: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/components/external-links/external-links-accordion", () => ({
  ExternalLinksAccordion: () => null,
}));
vi.mock("./task-activity", () => ({ TaskActivity: () => null }));
vi.mock("./task-description", () => ({ default: () => null }));
vi.mock("./task-relations", () => ({ default: () => null }));
vi.mock("./task-subtasks", () => ({ default: () => null }));
vi.mock("./task-title", () => ({ default: () => null }));
vi.mock("./task-time-tracking", () => ({ TaskTimeTracking: () => null }));

beforeEach(() => {
  mocks.canUpdateTasks.mockReturnValue(true);
  mocks.unlinkPending = false;
  mocks.getRelations.mockReturnValue({
    data: [
      {
        id: "parent-relation",
        relationType: "subtask",
        sourceTaskId: "parent",
        targetTaskId: "child",
        sourceTask: {
          id: "parent",
          title: "Parent task",
          number: 5,
          projectId: "life",
        },
      },
    ],
  });
  mocks.getProject.mockImplementation(({ id }: { id: string }) => ({
    data: id ? { id, slug: id === "life" ? "LIF" : "HOM" } : undefined,
  }));
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function renderChild(projectId = "home") {
  return render(
    <TaskDetailsContent
      taskId="child"
      projectId={projectId}
      workspaceId="workspace"
    />,
  );
}

describe("parent task link", () => {
  it("shows all parents and unlinks the selected relation", async () => {
    mocks.getRelations.mockReturnValue({
      data: [
        {
          id: "first-relation",
          relationType: "subtask",
          targetTaskId: "child",
          sourceTask: {
            id: "first",
            title: "First parent",
            number: 1,
            projectId: "life",
          },
        },
        {
          id: "second-relation",
          relationType: "subtask",
          targetTaskId: "child",
          sourceTask: {
            id: "second",
            title: "Second parent",
            number: 2,
            projectId: "home",
          },
        },
      ],
    });
    mocks.deleteRelation.mockResolvedValue({});
    renderChild();
    expect(screen.getByText("First parent")).toBeInTheDocument();
    expect(screen.getByText("Second parent")).toBeInTheDocument();
    fireEvent.click(
      screen.getAllByRole("button", { name: "tasks:subtasks.removeParent" })[1],
    );
    await waitFor(() =>
      expect(mocks.deleteRelation).toHaveBeenCalledWith("second-relation"),
    );
  });

  it("unlinks the parent relation without navigating", async () => {
    mocks.deleteRelation.mockResolvedValue({});
    renderChild();
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:subtasks.removeParent" }),
    );
    await waitFor(() =>
      expect(mocks.deleteRelation).toHaveBeenCalledWith("parent-relation"),
    );
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("hides unlink without permission and disables it during a request", () => {
    mocks.canUpdateTasks.mockReturnValue(false);
    const view = renderChild();
    expect(
      screen.queryByRole("button", { name: "tasks:subtasks.removeParent" }),
    ).not.toBeInTheDocument();
    mocks.canUpdateTasks.mockReturnValue(true);
    mocks.unlinkPending = true;
    view.rerender(
      <TaskDetailsContent
        taskId="child"
        projectId="home"
        workspaceId="workspace"
      />,
    );
    expect(
      screen.getByRole("button", { name: "tasks:subtasks.removeParent" }),
    ).toBeDisabled();
  });

  it("reports a failed unlink and keeps the parent visible", async () => {
    mocks.deleteRelation.mockRejectedValue(new Error("offline"));
    renderChild();
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:subtasks.removeParent" }),
    );
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("offline"),
    );
    expect(screen.getByText("Parent task")).toBeInTheDocument();
  });
  it.each(["home", "life"])(
    "uses the parent's project when the child belongs to %s",
    (projectId) => {
      renderChild(projectId);
      const button = screen.getByRole("button", {
        name: /tasks:detail\.subtaskOf\s*LIF-5\s*Parent task/,
      });
      expect(screen.queryByText("HOM-5")).not.toBeInTheDocument();
      fireEvent.click(button);
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: "/dashboard/workspace/$workspaceId/project/$projectId/task/$taskId",
        params: {
          workspaceId: "workspace",
          projectId: "life",
          taskId: "parent",
        },
      });
    },
  );

  it("opens the parent even while its project is loading", () => {
    mocks.getProject.mockReturnValue({ data: undefined });
    renderChild();
    fireEvent.click(
      screen.getByRole("button", {
        name: /tasks:detail\.subtaskOf\s*Parent task/,
      }),
    );
    expect(mocks.navigate).toHaveBeenCalledWith(
      expect.objectContaining({
        params: {
          workspaceId: "workspace",
          projectId: "life",
          taskId: "parent",
        },
      }),
    );
  });
});
