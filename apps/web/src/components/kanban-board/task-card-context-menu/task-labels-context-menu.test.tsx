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
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { TaskLabelsContextMenu } from "./task-labels-context-menu";

const mocks = vi.hoisted(() => ({
  attach: vi.fn(),
  detach: vi.fn(),
  toastError: vi.fn(),
  getTaskLabels: vi.fn(),
  getWorkspaceLabels: vi.fn(),
  refetchTask: vi.fn(),
  refetchWorkspace: vi.fn(),
  attachPending: false,
  detachPending: false,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/lib/toast", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/hooks/queries/label/use-get-labels-by-task", () => ({
  default: mocks.getTaskLabels,
}));
vi.mock("@/hooks/queries/label/use-get-labels-by-workspace", () => ({
  default: mocks.getWorkspaceLabels,
}));
vi.mock("@/hooks/mutations/label/use-attach-label-to-task", () => ({
  default: () => ({
    mutateAsync: mocks.attach,
    isPending: mocks.attachPending,
  }),
}));
vi.mock("@/hooks/mutations/label/use-detach-label-from-task", () => ({
  default: () => ({
    mutateAsync: mocks.detach,
    isPending: mocks.detachPending,
  }),
}));

const template = {
  id: "label-template",
  name: "Bug",
  color: "red",
  taskId: null,
};
const assignment = { ...template, id: "label-assignment", taskId: "task-1" };

beforeEach(() => {
  mocks.attach.mockResolvedValue(undefined);
  mocks.detach.mockResolvedValue(undefined);
  mocks.attachPending = false;
  mocks.detachPending = false;
  mocks.getTaskLabels.mockReturnValue({
    data: [],
    isLoading: false,
    isError: false,
    refetch: mocks.refetchTask,
  });
  mocks.getWorkspaceLabels.mockReturnValue({
    data: [
      template,
      assignment,
      { ...assignment, id: "other", name: "Other", taskId: "other-task" },
    ],
    isLoading: false,
    isError: false,
    refetch: mocks.refetchWorkspace,
  });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

async function openLabels() {
  fireEvent.contextMenu(screen.getByText("Task"));
  const trigger = await screen.findByRole("menuitem", {
    name: "tasks:properties.labels",
  });
  expect(mocks.getTaskLabels).not.toHaveBeenCalled();
  expect(mocks.getWorkspaceLabels).not.toHaveBeenCalled();
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowRight" });
}

function renderMenu() {
  render(
    <ContextMenu>
      <ContextMenuTrigger>Task</ContextMenuTrigger>
      <ContextMenuContent>
        <TaskLabelsContextMenu taskId="task-1" workspaceId="workspace-1" />
      </ContextMenuContent>
    </ContextMenu>,
  );
}

describe("TaskLabelsContextMenu", () => {
  it("loads labels only after opening the submenu and attaches the workspace label", async () => {
    renderMenu();
    expect(mocks.getTaskLabels).not.toHaveBeenCalled();
    await openLabels();
    const option = await screen.findByRole("menuitemcheckbox", { name: "Bug" });
    expect(screen.queryByText("Other")).not.toBeInTheDocument();
    expect(option).toHaveAttribute("aria-checked", "false");
    fireEvent.click(option);
    await waitFor(() =>
      expect(mocks.attach).toHaveBeenCalledWith({
        labelId: "label-template",
        taskId: "task-1",
      }),
    );
    expect(screen.getByRole("menuitemcheckbox", { name: "Bug" })).toBeVisible();
  });

  it("detaches the task assignment rather than its workspace template", async () => {
    mocks.getTaskLabels.mockReturnValue({
      data: [assignment],
      isLoading: false,
      isError: false,
      refetch: mocks.refetchTask,
    });
    renderMenu();
    await openLabels();
    const option = await screen.findByRole("menuitemcheckbox", { name: "Bug" });
    expect(option).toHaveAttribute("aria-checked", "true");
    fireEvent.click(option);
    await waitFor(() =>
      expect(mocks.detach).toHaveBeenCalledWith({
        labelId: "label-assignment",
      }),
    );
  });

  it("disables changes while a mutation is pending and reports mutation errors", async () => {
    mocks.attachPending = true;
    const { rerender } = render(
      <ContextMenu defaultOpen>
        <ContextMenuTrigger>Task</ContextMenuTrigger>
        <ContextMenuContent>
          <TaskLabelsContextMenu taskId="task-1" workspaceId="workspace-1" />
        </ContextMenuContent>
      </ContextMenu>,
    );
    const trigger = await screen.findByRole("menuitem", {
      name: "tasks:properties.labels",
    });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowRight" });
    expect(
      await screen.findByRole("menuitemcheckbox", { name: "Bug" }),
    ).toHaveAttribute("aria-disabled", "true");

    mocks.attachPending = false;
    mocks.attach.mockRejectedValue(new Error("Could not save"));
    rerender(
      <ContextMenu defaultOpen>
        <ContextMenuTrigger>Task</ContextMenuTrigger>
        <ContextMenuContent>
          <TaskLabelsContextMenu taskId="task-1" workspaceId="workspace-1" />
        </ContextMenuContent>
      </ContextMenu>,
    );
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Bug" }));
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("Could not save"),
    );
  });

  it("shows loading failures and retries both label queries", async () => {
    mocks.getTaskLabels.mockReturnValue({
      isLoading: false,
      isError: true,
      refetch: mocks.refetchTask,
    });
    renderMenu();
    await openLabels();
    fireEvent.click(
      await screen.findByRole("menuitem", {
        name: "settings:workspaceLabels.loadError",
      }),
    );
    expect(mocks.refetchTask).toHaveBeenCalled();
    expect(mocks.refetchWorkspace).toHaveBeenCalled();
  });
});
