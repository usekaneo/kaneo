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
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import type { ProjectWithTasks } from "@/types/project";
import Column from "./index";

const mocks = vi.hoisted(() => ({
  canCreate: vi.fn(() => true),
  archive: vi.fn(),
}));

vi.mock("@dnd-kit/core", () => ({
  useDroppable: () => ({ setNodeRef: vi.fn(), isOver: false }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canCreateTasks: mocks.canCreate,
    canUpdateTasks: () => true,
  }),
}));
vi.mock("@/hooks/mutations/task/use-bulk-archive-tasks", () => ({
  useBulkArchiveTasks: () => ({ mutateAsync: mocks.archive, isPending: false }),
}));
vi.mock("@/store/background", () => ({
  useBackgroundStore: () => ({ background: null }),
}));
vi.mock("@/components/shared/modals/create-task-modal", () => ({
  default: ({
    open,
    projectId,
    status,
    onClose,
  }: {
    open: boolean;
    projectId: string;
    status: string;
    onClose: () => void;
  }) =>
    open ? (
      <div role="dialog" aria-label={`${projectId}:${status}`}>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    ) : null,
}));
vi.mock("./column-dropzone", () => ({
  default: () => (
    <ContextMenu>
      <ContextMenuTrigger>Task card</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem>Task action</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  ),
}));

const column = {
  id: "in-progress",
  columnId: "column-1",
  slug: "in-progress",
  name: "In progress",
  icon: null,
  isFinal: false,
  tasks: [],
} satisfies ProjectWithTasks["columns"][number];

beforeEach(() => mocks.canCreate.mockReturnValue(true));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const props = {
  projectId: "project-1",
  workspaceId: "workspace-1",
  column,
  archiveTasks: [],
  activeTaskId: null,
};

describe("column context menu", () => {
  it("opens the create dialog for the clicked column and preserves the plus button", async () => {
    render(<Column {...props} />);
    fireEvent.contextMenu(screen.getByRole("region", { name: "In progress" }));
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "tasks:kanban.addTask" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "project-1:in-progress" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByTitle("tasks:kanban.addTask"));
    expect(
      screen.getByRole("dialog", { name: "project-1:in-progress" }),
    ).toBeVisible();
  });

  it("keeps the task context menu when right-clicking a task", async () => {
    render(<Column {...props} />);
    fireEvent.contextMenu(screen.getByText("Task card"));
    expect(
      await screen.findByRole("menuitem", { name: "Task action" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("menuitem", { name: "tasks:kanban.addTask" }),
    ).not.toBeInTheDocument();
  });

  it("does not offer task creation without permission", () => {
    mocks.canCreate.mockReturnValue(false);
    render(<Column {...props} />);
    expect(screen.queryByTitle("tasks:kanban.addTask")).toBeNull();
    fireEvent.contextMenu(screen.getByRole("region", { name: "In progress" }));
    expect(
      screen.queryByRole("menuitem", { name: "tasks:kanban.addTask" }),
    ).not.toBeInTheDocument();
  });
});

it("blocks an open archive confirmation on a partial board and includes hidden tasks once complete", async () => {
  const tasks = [
    { id: "visible" },
    { id: "hidden" },
  ] as ProjectWithTasks["columns"][number]["tasks"];
  const complete = {
    ...props,
    column: { ...column, isFinal: true, tasks: tasks.slice(0, 1) },
    archiveTasks: tasks,
  };
  const { rerender } = render(<Column {...complete} />);
  const archive = screen.getByTitle("tasks:listView.archiveAllTooltip");
  fireEvent.click(archive);
  const confirm = screen.getByRole("button", { name: "tasks:actions.archive" });
  rerender(<Column {...complete} disableCollectionActions />);
  expect(archive).toBeDisabled();
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(mocks.archive).not.toHaveBeenCalled();

  rerender(<Column {...complete} />);
  mocks.archive.mockResolvedValueOnce({ success: true, updatedCount: 2 });
  fireEvent.click(confirm);
  await waitFor(() => expect(confirm).not.toBeInTheDocument());
  expect(mocks.archive).toHaveBeenCalledExactlyOnceWith({
    taskIds: ["visible", "hidden"],
    expectedColumn: {
      projectId: props.projectId,
      workspaceId: props.workspaceId,
      columnId: column.columnId,
      slug: column.slug,
      name: column.name,
    },
  });
});
