import enUS from "@i18n/en-US.json";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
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

import CreateTaskModal from "./create-task-modal";
import { toast } from "@/lib/toast";
import { HttpError } from "@/lib/http-error";

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
}

function createWrapper(queryClient = createTestQueryClient()) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

const useLocation = vi.fn();
const deleteTask = vi.fn(async () => {});
const updateTask = vi.fn(async (input: Record<string, unknown>) => input);
let workspaceId = "workspace-1";
let canUpdateTasks = true;
let projects: { id: string; name: string; slug: string }[] | undefined;
let columnsError = false;
let columnsFetching = false;
const refetchColumns = vi.fn();
let projectColumns:
  | { id: string; slug: string; name: string; isFinal: boolean }[]
  | undefined;
let uploadAsset: ((file: File) => Promise<unknown>) | undefined;
const stageUpload = vi.fn();
const renderDescription = vi.fn();
let customFieldDefs: unknown[] | undefined;
let workspaceLabels: unknown[] = [];
const assignLabel = vi.fn(async (input: Record<string, unknown>) => ({
  ...input,
  id: "assignment",
}));
let projectMembers:
  | { id: string; name: string; image: string | null }[]
  | undefined;
vi.mock("@/lib/upload-draft-asset", () => ({
  uploadDraftAsset: (...args: unknown[]) => stageUpload(...args),
}));

beforeEach(() => {
  workspaceId = "workspace-1";
  canUpdateTasks = true;
  projects = [
    { id: "project-1", name: "Alpha", slug: "alp" },
    { id: "project-2", name: "Beta", slug: "bet" },
  ];
  customFieldDefs = undefined;
  workspaceLabels = [];
  projectMembers = undefined;
  columnsError = false;
  columnsFetching = false;
  refetchColumns.mockImplementation(async () => ({
    data: projectColumns,
    isError: columnsError,
  }));
  projectColumns = [
    { id: "todo", slug: "to-do", name: "To Do", isFinal: false },
  ];
  useLocation.mockReturnValue({ pathname: "/dashboard/workspace/workspace-1" });
});
const createTask = vi.fn(async (input: Record<string, unknown>) => ({
  id: "task-1",
  title: input.title,
  status: input.status,
  projectId: input.projectId,
  createdAt: "2026-08-05T00:00:00.000Z",
}));

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

vi.mock("@tanstack/react-router", () => ({
  useLocation: () => useLocation(),
  useParams: ({
    select,
  }: {
    select: (params: { workspaceId?: string }) => unknown;
  }) =>
    select({
      workspaceId: useLocation().pathname.match(/\/workspace\/([^/]+)/)?.[1],
    }),
}));

vi.mock("@/components/task/task-description-editor", () => ({
  default: (props: {
    taskId?: string;
    uploadAsset: (file: File, signal: AbortSignal) => Promise<unknown>;
    onChange: (value: string) => void;
  }) => {
    uploadAsset = (file) =>
      props.uploadAsset(file, new AbortController().signal);
    renderDescription();
    return (
      <textarea
        data-testid="description-editor"
        data-task-id={props.taskId}
        onChange={(event) => props.onChange(event.target.value)}
      />
    );
  },
}));

vi.mock("@/fetchers/label/create-label", () => ({
  default: (input: Record<string, unknown>) => assignLabel(input),
}));

vi.mock("@/hooks/mutations/task/use-create-task", () => ({
  default: () => ({ mutateAsync: createTask }),
}));

vi.mock("@/hooks/mutations/task/use-delete-task", () => ({
  useDeleteTask: () => ({ mutateAsync: deleteTask }),
}));

vi.mock("@/hooks/mutations/task/use-update-task", () => ({
  useUpdateTask: () => ({ mutateAsync: updateTask }),
}));

vi.mock("@/hooks/queries/label/use-get-labels-by-workspace", () => ({
  default: () => ({ data: workspaceLabels }),
}));

vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: { id: workspaceId, name: "WS" } }),
}));

vi.mock(
  "@/hooks/queries/workspace-users/use-get-active-workspace-users",
  () => ({
    useGetActiveWorkspaceUsers: () => ({ data: { members: [] } }),
  }),
);

vi.mock("@/hooks/queries/workspace-users/use-get-project-members", () => ({
  default: () => ({ data: projectMembers }),
}));

vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canCreateTasks: () => true,
    canUpdateTasks: () => canUpdateTasks,
    canCreateLabels: () => true,
  }),
}));

vi.mock("@/hooks/queries/column/use-get-columns", () => ({
  useGetColumns: () => ({
    data: projectColumns,
    isError: columnsError,
    isFetching: columnsFetching,
    refetch: refetchColumns,
  }),
}));

vi.mock(
  "@/hooks/queries/custom-field/use-get-custom-fields-by-project",
  () => ({
    default: () => ({ data: customFieldDefs }),
  }),
);

vi.mock("@/hooks/queries/project/use-get-projects", () => ({
  default: () => ({ data: projects }),
}));

vi.mock("@/lib/toast", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { title?: string }) => {
      if (key === "tasks:subtasks.parentIndicator" && options?.title)
        return `${key}|${options.title}`;
      if (key === "tasks:popover.dueDate.clear")
        return enUS.tasks.popover.dueDate.clear;
      // Keep the real source bundle involved so a deleted clear label fails.
      if (key === "common:modals.createTask.clearDueDate") {
        const source: Record<string, unknown> = enUS.common.modals.createTask;
        return typeof source.clearDueDate === "string"
          ? source.clearDueDate
          : key;
      }
      return key;
    },
    i18n: { language: "en-US" },
  }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

describe("CreateTaskModal", () => {
  it("creates each subtask with its parent and planned status", async () => {
    render(
      <CreateTaskModal
        open
        projectId="project-1"
        parentTaskId="parent-1"
        parentTaskTitle="Parent task"
        status="planned"
        onClose={vi.fn()}
      />,
      { wrapper: createWrapper(createTestQueryClient()) },
    );
    expect(
      screen.getByText("tasks:subtasks.parentIndicator|Parent task"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("common:modals.createTask.createMore"));
    enterTitle();
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
    enterTitle("Second");
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledTimes(2));
    expect(createTask).toHaveBeenLastCalledWith(
      expect.objectContaining({
        projectId: "project-1",
        parentTaskId: "parent-1",
        status: "planned",
      }),
    );
  });

  it("reuses the subtask creation ID only for the unchanged failed submission", async () => {
    createTask.mockRejectedValueOnce(new Error("offline"));
    render(
      <CreateTaskModal
        open
        projectId="project-1"
        parentTaskId="parent-1"
        status="planned"
        onClose={vi.fn()}
      />,
      { wrapper: createWrapper() },
    );
    enterTitle();
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
    const first = createTask.mock.calls[0][0];
    expect(first.creationId).toMatch(/^[a-f0-9]{32}$/);

    enterTitle("Changed");
    submit();
    expect(
      await screen.findByText("common:modals.createTask.retryChangeTitle"),
    ).toBeInTheDocument();
    expect(createTask).toHaveBeenCalledOnce();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByText(
        "common:actions.cancel",
      ),
    );

    enterTitle();
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledTimes(2));
    expect(createTask.mock.calls[1][0].creationId).toBe(first.creationId);
  });

  it("requires confirmation before replacing an uncertain subtask attempt", async () => {
    createTask
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new HttpError(400, "Invalid task"));
    render(
      <CreateTaskModal
        open
        projectId="project-1"
        parentTaskId="parent-1"
        status="planned"
        onClose={vi.fn()}
      />,
      { wrapper: createWrapper() },
    );
    enterTitle();
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledTimes(2));
    expect(createTask.mock.calls[1][0].creationId).toBe(
      createTask.mock.calls[0][0].creationId,
    );
    enterTitle("Changed");
    submit();
    expect(
      await screen.findByText(
        "common:modals.createTask.retryChangeDescription",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByText("common:modals.createTask.retryChangeConfirm"),
    );
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledTimes(3));
    expect(createTask.mock.calls[2][0]).toMatchObject({ title: "Changed" });
    expect(createTask.mock.calls[2][0].creationId).not.toBe(
      createTask.mock.calls[0][0].creationId,
    );
  });

  it("allows edits after a definite first-attempt validation error", async () => {
    createTask.mockRejectedValueOnce(new HttpError(400, "Invalid task"));
    render(
      <CreateTaskModal
        open
        projectId="project-1"
        parentTaskId="parent-1"
        status="planned"
        onClose={vi.fn()}
      />,
      { wrapper: createWrapper() },
    );
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Invalid task"),
    );
    enterTitle("Changed");
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledTimes(2));
    expect(createTask.mock.calls[1][0]).toMatchObject({ title: "Changed" });
    expect(createTask.mock.calls[1][0].creationId).not.toBe(
      createTask.mock.calls[0][0].creationId,
    );
  });

  it("adds a planned task to the cached backlog when chosen from the status menu", async () => {
    const client = createTestQueryClient();
    const key = ["tasks", "project-1"];
    client.setQueryData(key, {
      id: "project-1",
      columns: [],
      plannedTasks: [],
      archivedTasks: [],
    });
    const onClose = vi.fn();
    projectColumns = [
      { id: "a", slug: "ready", name: "Ready", isFinal: false },
    ];
    render(<CreateTaskModal open projectId="project-1" onClose={onClose} />, {
      wrapper: createWrapper(client),
    });
    fireEvent.click(screen.getByText("Ready"));
    fireEvent.click(await screen.findByText("tasks:status.planned"));
    enterTitle();
    submit();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(client.getQueryData(key)).toMatchObject({
      plannedTasks: [
        { id: "task-1", title: "Private task", status: "planned" },
      ],
    });
  });

  it("keeps the newer task if a board refresh won the race with creation", async () => {
    const client = createTestQueryClient();
    const key = ["tasks", "project-1"];
    const updated = {
      id: "task-1",
      title: "Already edited",
      status: "to-do",
      labels: [{ id: "label", name: "Bug", color: "red" }],
    };
    client.setQueryData(key, {
      id: "project-1",
      columns: [{ id: "to-do", slug: "to-do", tasks: [updated] }],
      plannedTasks: [],
      archivedTasks: [],
    });
    const onClose = vi.fn();
    render(<CreateTaskModal open projectId="project-1" onClose={onClose} />, {
      wrapper: createWrapper(client),
    });
    enterTitle();
    submit();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(client.getQueryData(key)).toMatchObject({
      columns: [{ tasks: [updated] }],
    });
  });

  it("shows assigned labels on the new card and sends the displayed definition color", async () => {
    workspaceLabels = [
      { id: "old", name: "Bug", color: "blue", taskId: "older-task" },
      { id: "current", name: "Bug", color: "red", taskId: null },
    ];
    const client = createTestQueryClient();
    const key = ["tasks", "project-1"];
    client.setQueryData(key, {
      id: "project-1",
      columns: [{ id: "to-do", slug: "to-do", tasks: [] }],
      plannedTasks: [],
      archivedTasks: [],
    });
    const onClose = vi.fn();
    render(<CreateTaskModal open projectId="project-1" onClose={onClose} />, {
      wrapper: createWrapper(client),
    });
    enterTitle();
    fireEvent.click(screen.getByText("common:modals.createTask.labels"));
    fireEvent.click(await screen.findByText("Bug"));
    submit();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(assignLabel).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Bug", color: "red", taskId: "task-1" }),
    );
    expect(client.getQueryData(key)).toMatchObject({
      columns: [
        { tasks: [{ id: "task-1", labels: [{ name: "Bug", color: "red" }] }] },
      ],
    });
  });

  it("does not submit into a new column reusing a selected slug on a live update", async () => {
    projectColumns = [
      { id: "a", slug: "ready", name: "Ready", isFinal: false },
      { id: "b", slug: "testing", name: "Testing", isFinal: false },
    ];
    const onClose = vi.fn();
    const view = render(
      <CreateTaskModal open projectId="project-1" onClose={onClose} />,
      { wrapper: createWrapper() },
    );
    fireEvent.click(screen.getByText("Ready"));
    fireEvent.click(await screen.findByText("Testing"));
    projectColumns = [
      projectColumns[0],
      { ...projectColumns[1], id: "replacement" },
    ];
    view.rerender(
      <CreateTaskModal open projectId="project-1" onClose={onClose} />,
    );
    enterTitle();
    submit();
    await vi.waitFor(() => expect(refetchColumns).toHaveBeenCalledOnce());
    expect(createTask).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("allows creating a task without offering labels when task updates are denied", async () => {
    canUpdateTasks = false;
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    expect(
      screen.getByRole("button", {
        name: "common:modals.createTask.labels",
      }),
    ).toBeDisabled();
    await chooseBeta();
    enterTitle();
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
  });

  it("stops offering recurrence when the target changes to a final column", async () => {
    projectColumns = [
      { id: "todo", slug: "to-do", name: "To Do", isFinal: false },
      { id: "done", slug: "done", name: "Done", isFinal: true },
    ];
    const onClose = vi.fn();
    const { rerender } = render(<CreateTaskModal open onClose={onClose} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    fireEvent.click(screen.getByText("common:modals.createTask.dueDate"));
    fireEvent.click(await screen.findByText("tasks:popover.recurrence.toggle"));
    rerender(<CreateTaskModal open status="done" onClose={onClose} />);
    expect(
      screen.queryByText("tasks:popover.recurrence.toggle"),
    ).not.toBeInTheDocument();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "done", recurrence: undefined }),
      ),
    );
  });

  it("shows a translated clear-date action and clears the selected due date", async () => {
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    const trigger = screen
      .getByText("common:modals.createTask.dueDate")
      .closest("button")!;
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByText("tasks:due.today"));
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByText("Clear date"));
    expect(trigger).toHaveTextContent("common:modals.createTask.dueDate");
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ dueDate: undefined }),
      ),
    );
  });

  it.each([
    { isComposing: true, keyCode: 13 },
    { isComposing: false, keyCode: 229 },
  ])(
    "lets the IME confirm a title before Enter submits it (%o)",
    async (ime) => {
      render(<CreateTaskModal open projectId="project-1" onClose={vi.fn()} />, {
        wrapper: createWrapper(),
      });
      const title = screen.getByPlaceholderText(
        "common:modals.createTask.taskTitlePlaceholder",
      );
      enterTitle("漢字");

      expect(fireEvent.keyDown(title, { key: "Enter", ...ime })).toBe(true);
      expect(
        fireEvent.keyDown(screen.getByTestId("description-editor"), {
          key: "Enter",
          ctrlKey: true,
          ...ime,
        }),
      ).toBe(true);
      expect(refetchColumns).not.toHaveBeenCalled();
      expect(createTask).not.toHaveBeenCalled();

      fireEvent.keyDown(title, { key: "Enter", keyCode: 13 });
      await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ title: "漢字" }),
      );
    },
  );

  it("submits the latest draft without rerendering on each keystroke", async () => {
    document.body.appendChild(document.createElement("form"));
    render(<CreateTaskModal open projectId="project-1" onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    enterTitle();
    const input = screen.getByTestId("description-editor");
    fireEvent.change(input, { target: { value: "выдача" } });
    renderDescription.mockClear();
    for (const value of ["выдач", "выда", "выд", "выдача выдача"]) {
      fireEvent.change(input, { target: { value } });
    }
    expect(renderDescription).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
    expect(createTask).toHaveBeenCalledWith(
      expect.objectContaining({ description: "выдача выдача" }),
    );
  });

  it("confirms discarding a description even without a title", async () => {
    const onClose = vi.fn();
    render(<CreateTaskModal open projectId="project-1" onClose={onClose} />, {
      wrapper: createWrapper(),
    });
    fireEvent.change(screen.getByTestId("description-editor"), {
      target: { value: "Draft" },
    });
    fireEvent.click(screen.getByText("common:actions.cancel"));
    await screen.findByText("common:modals.createTask.discardTitle");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("resets the description between consecutive tasks", async () => {
    render(<CreateTaskModal open projectId="project-1" onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    const createMore = screen.getByRole("switch", {
      name: "common:modals.createTask.createMore",
    });
    expect(createMore).not.toBeChecked();
    fireEvent.click(screen.getByText("common:modals.createTask.createMore"));
    expect(createMore).toBeChecked();
    enterTitle("First");
    fireEvent.change(screen.getByTestId("description-editor"), {
      target: { value: "First description" },
    });
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
    expect(screen.getByTestId("description-editor")).toHaveValue("");
    enterTitle("Second");
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledTimes(2));
    expect(createTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Second", description: "" }),
    );
    fireEvent.click(createMore);
    expect(createMore).not.toBeChecked();
  });

  it("keeps unsaved input while discard confirmation is open", async () => {
    useLocation.mockReturnValue({
      pathname: "/dashboard/workspace/workspace-1/project/project-1/board",
    });
    const onClose = vi.fn();

    render(<CreateTaskModal open onClose={onClose} />, {
      wrapper: createWrapper(),
    });

    const titleInput = screen.getByPlaceholderText(
      "common:modals.createTask.taskTitlePlaceholder",
    );
    fireEvent.change(titleInput, { target: { value: "Unsaved task" } });

    const backdrop = document.querySelector('[data-slot="dialog-backdrop"]');
    expect(backdrop).not.toBeNull();
    fireEvent.pointerDown(backdrop as Element);
    fireEvent.pointerUp(backdrop as Element);
    fireEvent.click(backdrop as Element);

    expect(onClose).not.toHaveBeenCalled();
    expect(
      await screen.findByText("common:modals.createTask.discardTitle"),
    ).toBeTruthy();
    expect(titleInput).toHaveValue("Unsaved task");

    fireEvent.keyDown(document, { key: "Enter", ctrlKey: true });

    expect(createTask).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes after the user confirms discarding unsaved input", async () => {
    useLocation.mockReturnValue({
      pathname: "/dashboard/workspace/workspace-1/project/project-1/board",
    });
    const onClose = vi.fn();

    render(<CreateTaskModal open onClose={onClose} />, {
      wrapper: createWrapper(),
    });

    fireEvent.change(
      screen.getByPlaceholderText(
        "common:modals.createTask.taskTitlePlaceholder",
      ),
      {
        target: { value: "Unsaved task" },
      },
    );
    const backdrop = document.querySelector('[data-slot="dialog-backdrop"]');
    fireEvent.pointerDown(backdrop as Element);
    fireEvent.pointerUp(backdrop as Element);
    fireEvent.click(backdrop as Element);

    await screen.findByText("common:modals.createTask.discardTitle");

    fireEvent.click(screen.getByText("common:modals.createTask.discardButton"));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("treats a selected project as unsaved input", async () => {
    useLocation.mockReturnValue({
      pathname: "/dashboard/workspace/workspace-1",
    });

    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });

    fireEvent.click(screen.getByText("common:modals.createTask.selectProject"));
    fireEvent.click(await screen.findByText("Beta"));
    const backdrop = document.querySelector('[data-slot="dialog-backdrop"]');
    fireEvent.pointerDown(backdrop as Element);
    fireEvent.pointerUp(backdrop as Element);
    fireEvent.click(backdrop as Element);

    expect(
      await screen.findByText("common:modals.createTask.discardTitle"),
    ).toBeTruthy();
  });

  it("closes single-choice pickers after a selection", async () => {
    projectMembers = [{ id: "user-1", name: "Ada", image: null }];

    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });

    fireEvent.click(screen.getByText("common:modals.createTask.selectProject"));
    fireEvent.click(await screen.findByText("Beta"));
    await vi.waitFor(() => {
      expect(screen.getAllByText("Beta")).toHaveLength(1);
    });

    fireEvent.click(screen.getByText("tasks:priority.no-priority"));
    fireEvent.click(await screen.findByText("tasks:priority.high"));
    await vi.waitFor(() => {
      expect(screen.getAllByText("tasks:priority.high")).toHaveLength(1);
    });

    fireEvent.click(screen.getByText("common:modals.createTask.assign"));
    fireEvent.click(await screen.findByText("Ada"));
    await vi.waitFor(() => {
      expect(screen.getAllByText("Ada")).toHaveLength(1);
    });

    fireEvent.click(screen.getByText("Ada"));
    fireEvent.click(
      await screen.findByText("common:modals.createTask.assignUnassigned"),
    );
    await vi.waitFor(() => {
      expect(
        screen.queryByText("common:modals.createTask.assignUnassigned"),
      ).toBeNull();
    });
    expect(screen.queryByText("Ada")).toBeNull();
    expect(
      screen.getByText("common:modals.createTask.assign"),
    ).toBeInTheDocument();
  });

  it("shows a project picker and creates the task in the chosen project", async () => {
    useLocation.mockReturnValue({
      pathname: "/dashboard/workspace/workspace-1",
    });

    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });

    const pickerTrigger = screen.getByText(
      "common:modals.createTask.selectProject",
    );
    fireEvent.click(pickerTrigger);
    fireEvent.click(await screen.findByText("Beta"));

    fireEvent.change(
      screen.getByPlaceholderText(
        "common:modals.createTask.taskTitlePlaceholder",
      ),
      {
        target: { value: "Picked project task" },
      },
    );
    fireEvent.submit(document.querySelector("form") as HTMLFormElement);

    await vi.waitFor(() => {
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Picked project task",
          projectId: "project-2",
        }),
      );
    });
  });

  it("creates Home tasks in the first open custom column and shows its name", async () => {
    projectColumns = [
      { id: "done", slug: "done", name: "Finished", isFinal: true },
      {
        id: "ready",
        slug: "ready-for-work",
        name: "Ready for work",
        isFinal: false,
      },
    ];
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    expect(screen.getByText("Ready for work")).toBeInTheDocument();
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "ready-for-work" }),
      ),
    );
  });

  it("creates a task in the selected column from the project shortcut", async () => {
    useLocation.mockReturnValue({
      pathname: "/dashboard/workspace/workspace-1/project/project-1/board",
    });
    projectColumns = [
      { id: "a", slug: "ready", name: "Ready", isFinal: false },
      { id: "b", slug: "in-review", name: "In review", isFinal: false },
    ];
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    fireEvent.click(screen.getByText("Ready"));
    fireEvent.click(await screen.findByText("In review"));
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: "project-1",
          status: "in-review",
        }),
      ),
    );
  });

  it("resets a chosen status when switching projects and omits ambiguous columns", async () => {
    projectColumns = [
      { id: "a", slug: "ready", name: "Ready", isFinal: false },
      { id: "b", slug: "testing", name: "Testing", isFinal: false },
      { id: "c", slug: "duplicate", name: "Ambiguous", isFinal: false },
      { id: "d", slug: "duplicate", name: "Also ambiguous", isFinal: true },
    ];
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    fireEvent.click(screen.getByText("Ready"));
    const testing = await screen.findByText("Testing");
    expect(screen.queryByText("Ambiguous")).toBeNull();
    fireEvent.click(testing);
    fireEvent.click(screen.getByText("Beta"));
    fireEvent.click(await screen.findByText("Alpha"));
    expect(screen.getByText("Ready")).toBeInTheDocument();
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: "project-1", status: "ready" }),
      ),
    );
  });

  it("does not silently move a task to another column if its chosen one disappeared", async () => {
    projectColumns = [
      { id: "a", slug: "ready", name: "Ready", isFinal: false },
      { id: "b", slug: "testing", name: "Testing", isFinal: false },
    ];
    refetchColumns.mockResolvedValue({
      data: projectColumns.slice(0, 1),
      isError: false,
    });
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    fireEvent.click(screen.getByText("Ready"));
    fireEvent.click(await screen.findByText("Testing"));
    enterTitle();
    submit();
    await vi.waitFor(() => expect(refetchColumns).toHaveBeenCalledOnce());
    expect(createTask).not.toHaveBeenCalled();
  });

  it("creates a repeating task from the due date picker", async () => {
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    fireEvent.click(screen.getByText("common:modals.createTask.dueDate"));
    fireEvent.click(await screen.findByText("tasks:popover.recurrence.toggle"));
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          recurrence: expect.objectContaining({
            frequency: "weekly",
            interval: 1,
          }),
        }),
      ),
    );
    // The rule follows the due date's weekday until the user picks days.
    expect(createTask.mock.calls.at(-1)?.[0].recurrence).not.toHaveProperty(
      "weekdays",
    );
  });

  it("waits for the chosen project's columns before submitting", async () => {
    projectColumns = undefined;
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    expect(
      screen.getByText("common:modals.createTask.createButton"),
    ).toBeDisabled();
    submit();
    expect(createTask).not.toHaveBeenCalled();
  });

  it("uses fresh workflow columns when a cached open column became final", async () => {
    refetchColumns.mockResolvedValue({
      data: [
        { id: "todo", slug: "to-do", name: "Completed", isFinal: true },
        { id: "ready", slug: "ready", name: "Ready", isFinal: false },
      ],
      isError: false,
    });
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "ready" }),
      ),
    );
  });

  it("does not create from cached columns when the submission refresh fails", async () => {
    refetchColumns.mockResolvedValue({ data: projectColumns, isError: true });
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    submit();
    await vi.waitFor(() => expect(refetchColumns).toHaveBeenCalledOnce());
    expect(createTask).not.toHaveBeenCalled();
  });

  it("waits for refreshing cached workflow columns", async () => {
    columnsFetching = true;
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    expect(
      screen.getByText("common:modals.createTask.createButton"),
    ).toBeDisabled();
    submit();
    expect(createTask).not.toHaveBeenCalled();
  });

  it("does not publish after closing during workflow verification", async () => {
    let finish!: (value: unknown) => void;
    refetchColumns.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const view = render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    submit();
    view.rerender(<CreateTaskModal open={false} onClose={vi.fn()} />);
    await act(async () => {
      finish({ data: projectColumns, isError: false });
    });
    expect(createTask).not.toHaveBeenCalled();
  });

  it("offers a retry when project statuses could not be loaded", async () => {
    projectColumns = undefined;
    columnsError = true;
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "common:modals.createTask.statusLoadError",
    );
    fireEvent.click(screen.getByText("common:error.tryAgain"));
    expect(refetchColumns).toHaveBeenCalledOnce();
    submit();
    expect(createTask).not.toHaveBeenCalled();
  });

  it("uses planned instead of an ambiguous open/final status slug", async () => {
    projectColumns = [
      { id: "done", slug: "shared", name: "Finished", isFinal: true },
      { id: "open", slug: "shared", name: "Open", isFinal: false },
    ];
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "planned" }),
      ),
    );
  });

  it("uses planned when every column is final", async () => {
    projectColumns = [
      { id: "done", slug: "done", name: "Finished", isFinal: true },
    ];
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "planned" }),
      ),
    );
  });

  it("keeps an explicit planned status even when the project has custom columns", async () => {
    projectColumns = [
      { id: "ready", slug: "ready", name: "Ready", isFinal: false },
    ];
    render(<CreateTaskModal open status="planned" onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "planned" }),
      ),
    );
  });

  it("creates in the requested board column after confirming its identity", async () => {
    render(
      <CreateTaskModal
        open
        projectId="project-1"
        status="to-do"
        initialColumnId="todo"
        onClose={vi.fn()}
      />,
      { wrapper: createWrapper() },
    );
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: "project-1", status: "to-do" }),
      ),
    );
  });

  it.each([null, undefined])(
    "keeps the supplied status when the board column has no ID (%s)",
    async (initialColumnId) => {
      projectColumns = undefined;
      columnsFetching = true;
      render(
        <CreateTaskModal
          open
          projectId="project-1"
          status="to-do"
          initialColumnId={initialColumnId}
          onClose={vi.fn()}
        />,
        { wrapper: createWrapper() },
      );
      enterTitle();
      submit();
      await vi.waitFor(() =>
        expect(createTask).toHaveBeenCalledWith(
          expect.objectContaining({ status: "to-do" }),
        ),
      );
      expect(refetchColumns).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      name: "ambiguous",
      status: "to-do",
      columnId: "todo",
      columns: [
        { id: "todo", slug: "to-do", name: "To Do", isFinal: false },
        { id: "other", slug: "to-do", name: "Other", isFinal: false },
      ],
    },
    {
      name: "replaced",
      status: "to-do",
      columnId: "todo",
      columns: [
        { id: "replacement", slug: "to-do", name: "To Do", isFinal: false },
      ],
    },
    {
      name: "reserved planned",
      status: "planned",
      columnId: "planned-column",
      columns: [
        {
          id: "planned-column",
          slug: "planned",
          name: "Planned column",
          isFinal: false,
        },
      ],
    },
  ])("lets the user recover from an $name board column", async (scenario) => {
    projectColumns = [
      ...scenario.columns,
      { id: "ready", slug: "ready", name: "Ready", isFinal: false },
    ];
    render(
      <CreateTaskModal
        open
        projectId="project-1"
        status={scenario.status}
        initialColumnId={scenario.columnId}
        onClose={vi.fn()}
      />,
      { wrapper: createWrapper() },
    );
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "common:modals.createTask.statusChangedError",
      ),
    );
    expect(createTask).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "common:modals.createTask.statusChangedError",
    );
    expect(
      screen.getByText("common:modals.createTask.createButton"),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /tasks:status.label/ }));
    fireEvent.click(await screen.findByText("Ready"));
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "ready" }),
      ),
    );
  });

  it("allows explicitly selecting a replacement column with the same status", async () => {
    projectColumns = [
      { id: "replacement", slug: "to-do", name: "To Do", isFinal: false },
    ];
    render(
      <CreateTaskModal
        open
        projectId="project-1"
        status="to-do"
        initialColumnId="todo"
        onClose={vi.fn()}
      />,
      { wrapper: createWrapper() },
    );
    enterTitle();
    submit();
    await screen.findByRole("alert");
    expect(createTask).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /tasks:status.label/ }));
    fireEvent.click((await screen.findAllByText("To Do")).at(-1)!);
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "to-do" }),
      ),
    );
  });

  it("allows selecting the planned backlog after rejecting a planned column", async () => {
    projectColumns = [
      {
        id: "planned-column",
        slug: "planned",
        name: "Planned",
        isFinal: false,
      },
    ];
    render(
      <CreateTaskModal
        open
        projectId="project-1"
        status="planned"
        initialColumnId="planned-column"
        onClose={vi.fn()}
      />,
      { wrapper: createWrapper() },
    );
    enterTitle();
    submit();
    await screen.findByRole("alert");
    expect(createTask).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /tasks:status.label/ }));
    fireEvent.click(await screen.findByText("tasks:status.planned"));
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "planned" }),
      ),
    );
  });

  it("hides the picker when a project is in scope from the route", () => {
    useLocation.mockReturnValue({
      pathname: "/dashboard/workspace/workspace-1/project/project-1/board",
    });

    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });

    expect(
      screen.queryByText("common:modals.createTask.selectProject"),
    ).toBeNull();
  });
});

function enterTitle(title = "Private task") {
  fireEvent.change(
    screen.getByPlaceholderText(
      "common:modals.createTask.taskTitlePlaceholder",
    ),
    {
      target: { value: title },
    },
  );
}

async function chooseBeta() {
  fireEvent.click(screen.getByText("common:modals.createTask.selectProject"));
  fireEvent.click(await screen.findByText("Beta"));
}

function submit() {
  fireEvent.submit(document.querySelector("form") as HTMLFormElement);
}

describe("CreateTaskModal context isolation", () => {
  it("never falls back to the last globally visited project", () => {
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    enterTitle();
    expect(
      screen.getByText("common:modals.createTask.createButton"),
    ).toBeDisabled();
    submit();
    expect(createTask).not.toHaveBeenCalled();
  });

  it("clears selected project and private fields after close and reopen", async () => {
    const props = { open: true, onClose: vi.fn() };
    const view = render(<CreateTaskModal {...props} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    fireEvent.change(screen.getByTestId("description-editor"), {
      target: { value: "Only in the previous session" },
    });
    view.rerender(<CreateTaskModal {...props} open={false} />);
    view.rerender(<CreateTaskModal {...props} />);
    expect(
      screen.getByPlaceholderText(
        "common:modals.createTask.taskTitlePlaceholder",
      ),
    ).toHaveValue("");
    enterTitle("New task");
    submit();
    expect(createTask).not.toHaveBeenCalled();
    await chooseBeta();
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
    expect(createTask).toHaveBeenCalledWith(
      expect.objectContaining({ description: "" }),
    );
  });

  it("clears workspace A's selection when workspace B becomes active", async () => {
    const view = render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    workspaceId = "workspace-2";
    projects = [{ id: "project-3", name: "Gamma", slug: "gam" }];
    useLocation.mockReturnValue({
      pathname: "/dashboard/workspace/workspace-2",
    });
    view.rerender(<CreateTaskModal open onClose={vi.fn()} />);
    enterTitle("Workspace B secret");
    submit();
    expect(createTask).not.toHaveBeenCalled();
    expect(
      screen.getByText("common:modals.createTask.selectProject"),
    ).toBeInTheDocument();
  });

  it("does not expose the previous workspace while the route's workspace is loading", async () => {
    const view = render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    useLocation.mockReturnValue({
      pathname: "/dashboard/workspace/workspace-2",
    });
    view.rerender(<CreateTaskModal open onClose={vi.fn()} />);
    expect(screen.queryByTestId("description-editor")).toBeNull();
    expect(createTask).not.toHaveBeenCalled();
  });

  it.each([undefined, []])(
    "rejects explicit project IDs until current workspace query proves membership (%s)",
    async (data) => {
      projects = data;
      render(<CreateTaskModal open projectId="project-2" onClose={vi.fn()} />, {
        wrapper: createWrapper(),
      });
      enterTitle();
      submit();
      await expect(uploadAsset?.(new File(["x"], "x.png"))).rejects.toThrow();
      expect(createTask).not.toHaveBeenCalled();
    },
  );

  it("stages attachments without creating a task and claims them only on submit", async () => {
    stageUpload.mockResolvedValue({
      id: "staged-1",
      url: "/asset/staged-1",
      kind: "image",
    });
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    await act(async () => {
      await uploadAsset?.(new File(["x"], "x.png"));
    });
    expect(createTask).not.toHaveBeenCalled();
    expect(updateTask).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("description-editor"), {
      target: { value: "![image](/asset/staged-1)" },
    });
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
    expect(createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        draftAssetIds: ["staged-1"],
        projectId: "project-2",
      }),
    );
  });

  it("does not submit while attachments are uploading", async () => {
    let finish!: (value: unknown) => void;
    stageUpload.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    enterTitle();
    let pending!: Promise<unknown>;
    act(() => {
      pending = uploadAsset!(new File(["x"], "x.png"));
    });
    expect(
      screen.getByText("activity:comment.editor.uploadingFile"),
    ).toBeDisabled();
    submit();
    expect(createTask).not.toHaveBeenCalled();
    await act(async () => {
      finish({ id: "staged-2" });
      await pending;
    });
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
  });

  it("uses the current draft and attachment selection on retry", async () => {
    stageUpload.mockResolvedValueOnce({ id: "image-1" });
    createTask.mockRejectedValueOnce(new Error("offline"));
    render(<CreateTaskModal open projectId="project-1" onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    enterTitle();
    await act(async () => {
      await uploadAsset!(new File(["image"], "image.png"));
    });
    const input = screen.getByTestId("description-editor");
    const original = "Draft ![image](/asset/image-1)";
    fireEvent.change(input, { target: { value: original } });
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
    expect(input).toHaveValue(original);
    expect(createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        description: original,
        draftAssetIds: ["image-1"],
      }),
    );

    fireEvent.change(input, { target: { value: "Updated without the image" } });
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledTimes(2));
    expect(createTask).toHaveBeenLastCalledWith(
      expect.objectContaining({
        description: "Updated without the image",
        draftAssetIds: [],
      }),
    );
  });

  it("closing after an upload creates no published task or deletion side effect", async () => {
    stageUpload.mockResolvedValue({ id: "staged-1" });
    const view = render(<CreateTaskModal open onClose={vi.fn()} />, {
      wrapper: createWrapper(),
    });
    await chooseBeta();
    await act(async () => {
      await uploadAsset?.(new File(["x"], "x.png"));
    });
    view.rerender(<CreateTaskModal open={false} onClose={vi.fn()} />);
    expect(createTask).not.toHaveBeenCalled();
    expect(deleteTask).not.toHaveBeenCalled();
  });
});

const customField = (
  id: string,
  type: string,
  required: boolean,
  defaultValue: string | null = null,
) => ({
  id,
  projectId: "project-2",
  name: id,
  type,
  required,
  defaultValue,
  options: null,
  position: 0,
  createdAt: "",
  updatedAt: "",
});

describe("CreateTaskModal custom fields", () => {
  it("flags empty required fields instead of creating, then sends the filled values", async () => {
    customFieldDefs = [
      customField("customer", "text", true),
      customField("billable", "boolean", true, "false"),
      customField("points", "number", false),
    ];
    render(<CreateTaskModal open onClose={vi.fn()} projectId="project-2" />, {
      wrapper: createWrapper(),
    });
    enterTitle();
    submit();

    expect(
      await screen.findByText("tasks:customFields.missingRequired"),
    ).toBeInTheDocument();
    expect(createTask).not.toHaveBeenCalled();
    const customerChip = document.querySelector(
      '[data-custom-field="customer"]',
    ) as HTMLElement;
    expect(document.activeElement).toBe(customerChip);

    fireEvent.click(customerChip);
    const input = await screen.findByLabelText("customer");
    fireEvent.change(input, { target: { value: "Acme Corp" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await vi.waitFor(() =>
      expect(
        screen.queryByText("tasks:customFields.missingRequired"),
      ).not.toBeInTheDocument(),
    );
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          customFields: [
            { fieldId: "customer", value: "Acme Corp" },
            { fieldId: "billable", value: "false" },
          ],
        }),
      ),
    );
  });
});
