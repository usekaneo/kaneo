import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import type { ComponentProps } from "react";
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

function showModal(
  props: Partial<ComponentProps<typeof CreateTaskModal>> = {},
  client = createTestQueryClient(),
) {
  return render(<CreateTaskModal open onClose={vi.fn()} {...props} />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

const subtask = {
  projectId: "project-1",
  parentTaskId: "parent-1",
  status: "planned",
};

const useLocation = vi.fn();
const deleteTask = vi.fn(async () => {});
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
    uploadAsset: (file: File, signal: AbortSignal) => Promise<unknown>;
    onChange: (value: string) => void;
  }) => {
    uploadAsset = (file) =>
      props.uploadAsset(file, new AbortController().signal);
    renderDescription();
    return (
      <textarea
        data-testid="description-editor"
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
    t: (key: string) => key,
    i18n: { language: "en-US" },
  }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

describe("CreateTaskModal", () => {
  it("keeps the parent and planned status but resets the draft for the next subtask", async () => {
    projectColumns = [
      { id: "ready", slug: "ready", name: "Ready", isFinal: false },
    ];
    showModal(subtask);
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
    await vi.waitFor(() =>
      expect(screen.getByTestId("description-editor")).toHaveValue(""),
    );
    expect(createTask.mock.calls[0][0]).toMatchObject({
      ...subtask,
      description: "First description",
    });
    const title = enterTitle("Second");
    submit();
    await vi.waitFor(() => expect(title).toHaveValue(""));
    expect(createTask).toHaveBeenCalledTimes(2);
    expect(createTask.mock.calls[1][0]).toMatchObject({
      ...subtask,
      title: "Second",
      description: "",
    });
    expect(createTask.mock.calls[1][0].creationId).not.toBe(
      createTask.mock.calls[0][0].creationId,
    );
    fireEvent.click(createMore);
    expect(createMore).not.toBeChecked();
  });

  it("requires confirmation to replace an uncertain subtask after a rejected retry", async () => {
    createTask
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new HttpError(400, "Invalid task"));
    showModal(subtask);
    enterTitle();
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
    const first = createTask.mock.calls[0][0];
    expect(first.creationId).toMatch(/^[a-f0-9]{32}$/);

    enterTitle("Changed");
    submit();
    const confirmation = await screen.findByRole("alertdialog");
    expect(createTask).toHaveBeenCalledOnce();
    fireEvent.click(within(confirmation).getByText("common:actions.cancel"));

    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenLastCalledWith("Invalid task"),
    );
    expect(createTask.mock.calls[1][0].creationId).toBe(first.creationId);

    enterTitle("Changed");
    submit();
    const confirm = await screen.findByText(
      "common:modals.createTask.retryChangeConfirm",
    );
    expect(createTask).toHaveBeenCalledTimes(2);
    fireEvent.click(confirm);
    submit();
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledTimes(3));
    expect(createTask.mock.calls[2][0]).toMatchObject({ title: "Changed" });
    expect(createTask.mock.calls[2][0].creationId).not.toBe(first.creationId);
  });

  it("allows edits after a definite first-attempt validation error", async () => {
    createTask.mockRejectedValueOnce(new HttpError(400, "Invalid task"));
    showModal(subtask);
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
    showModal({ projectId: "project-1", onClose }, client);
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
    showModal({ projectId: "project-1", onClose }, client);
    enterTitle();
    submit();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(client.getQueryData(key)).toMatchObject({
      columns: [{ tasks: [updated] }],
    });
  });

  it("checks the board column and assigns the label definition color to the new card", async () => {
    projectColumns = [
      { id: "a", slug: "ready", name: "Ready", isFinal: false },
      { id: "todo", slug: "to-do", name: "To Do", isFinal: false },
    ];
    workspaceLabels = [
      { id: "old", name: "Bug", color: "blue", taskId: "older-task" },
      { id: "current", name: "Bug", color: "red", taskId: null },
    ];
    const client = createTestQueryClient();
    const key = ["tasks", "project-1"];
    client.setQueryData(key, {
      id: "project-1",
      columns: [{ id: "todo", slug: "to-do", tasks: [] }],
      plannedTasks: [],
      archivedTasks: [],
    });
    const onClose = vi.fn();
    showModal(
      {
        projectId: "project-1",
        status: "to-do",
        initialColumnId: "todo",
        onClose,
      },
      client,
    );
    enterTitle();
    fireEvent.click(screen.getByText("common:modals.createTask.labels"));
    fireEvent.click(await screen.findByText("Bug"));
    submit();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(refetchColumns).toHaveBeenCalledOnce();
    expect(createTask).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "project-1", status: "to-do" }),
    );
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
    const view = showModal({ projectId: "project-1", onClose });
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

  it("creates a label with a custom color without submitting the task", async () => {
    showModal({ projectId: "project-1", status: "to-do" });
    enterTitle();
    fireEvent.click(screen.getByText("common:modals.createTask.labels"));
    fireEvent.change(
      await screen.findByPlaceholderText(
        "common:modals.createTask.searchLabels",
      ),
      { target: { value: "design" } },
    );
    fireEvent.click(screen.getByText("common:modals.createTask.createLabel"));
    fireEvent.change(
      screen.getByLabelText("settings:workspaceLabels.customColor"),
      { target: { value: "#1d4ed8" } },
    );
    fireEvent.click(screen.getByText("settings:workspaceLabels.useColor"));

    await vi.waitFor(() =>
      expect(assignLabel).toHaveBeenCalledWith({
        name: "design",
        color: "#1d4ed8",
        workspaceId: "workspace-1",
      }),
    );
    expect(createTask).not.toHaveBeenCalled();
  });

  it("allows creating a task without offering labels when task updates are denied", async () => {
    canUpdateTasks = false;
    showModal();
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
    const { rerender } = showModal({ onClose });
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

  it("clears the selected date before submitting", async () => {
    showModal();
    await chooseBeta();
    const trigger = screen
      .getByText("common:modals.createTask.dueDate")
      .closest("button")!;
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByText("tasks:due.today"));
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByText("tasks:popover.dueDate.clear"));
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
      showModal({ projectId: "project-1" });
      const title = enterTitle("漢字");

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
    showModal({ projectId: "project-1" });
    enterTitle();
    const input = screen.getByTestId("description-editor");
    fireEvent.change(input, { target: { value: "выдача" } });
    renderDescription.mockClear();
    fireEvent.change(input, { target: { value: "выдача выдача" } });
    expect(renderDescription).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    await vi.waitFor(() => expect(createTask).toHaveBeenCalledOnce());
    expect(createTask).toHaveBeenCalledWith(
      expect.objectContaining({ description: "выдача выдача" }),
    );
  });

  it("confirms discarding a description even without a title", async () => {
    const onClose = vi.fn();
    showModal({ projectId: "project-1", onClose });
    fireEvent.change(screen.getByTestId("description-editor"), {
      target: { value: "Draft" },
    });
    fireEvent.click(screen.getByText("common:actions.cancel"));
    await screen.findByText("common:modals.createTask.discardTitle");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("protects the draft until the user confirms discarding it", async () => {
    useLocation.mockReturnValue({
      pathname: "/dashboard/workspace/workspace-1/project/project-1/board",
    });
    const onClose = vi.fn();

    showModal({ onClose });

    const titleInput = enterTitle("Unsaved task");

    clickBackdrop();
    await screen.findByRole("alertdialog");
    expect(titleInput).toHaveValue("Unsaved task");

    fireEvent.keyDown(document, { key: "Enter", ctrlKey: true });

    expect(createTask).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("common:modals.createTask.discardButton"));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("treats a selected project as unsaved input", async () => {
    showModal();

    await chooseBeta();
    clickBackdrop();
    await screen.findByRole("alertdialog");
  });

  it("closes single-choice pickers after a selection", async () => {
    projectMembers = [{ id: "user-1", name: "Ada", image: null }];

    showModal();

    await chooseBeta();
    await vi.waitFor(() => {
      expect(screen.getAllByText("Beta")).toHaveLength(1);
    });

    fireEvent.click(screen.getByText("tasks:priority.no-priority"));
    fireEvent.click(await screen.findByText("tasks:priority.high"));
    await vi.waitFor(() => {
      expect(screen.getAllByText("tasks:priority.high")).toHaveLength(1);
    });
  });

  it("creates a task with several assignees", async () => {
    projectMembers = ["Ada", "Ben", "Cleo"].map((name) => ({
      id: name.toLowerCase(),
      name,
      image: null,
    }));
    showModal();
    await chooseBeta();

    fireEvent.click(screen.getByText("common:modals.createTask.assign"));
    const option = (name: string) =>
      screen.findByRole("button", {
        name: new RegExp(`${name}$`),
        pressed: false,
      });
    fireEvent.click(await option("Ben"));
    fireEvent.click(await option("Ada"));
    fireEvent.click(await option("Cleo"));
    fireEvent.click(
      screen.getByRole("button", { name: /Ada$/, pressed: true }),
    );
    fireEvent.click(screen.getByText("Ben, Cleo"));

    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ assigneeIds: ["ben", "cleo"] }),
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
    showModal();
    expect(
      screen.queryByText("common:modals.createTask.selectProject"),
    ).toBeNull();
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

  it("returns to the first open column after switching projects and omits ambiguous columns", async () => {
    projectColumns = [
      { id: "done", slug: "done", name: "Finished", isFinal: true },
      { id: "a", slug: "ready", name: "Ready", isFinal: false },
      { id: "b", slug: "testing", name: "Testing", isFinal: false },
      { id: "c", slug: "duplicate", name: "Ambiguous", isFinal: false },
      { id: "d", slug: "duplicate", name: "Also ambiguous", isFinal: true },
    ];
    showModal();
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
    showModal();
    await chooseBeta();
    fireEvent.click(screen.getByText("Ready"));
    fireEvent.click(await screen.findByText("Testing"));
    enterTitle();
    submit();
    await vi.waitFor(() => expect(refetchColumns).toHaveBeenCalledOnce());
    expect(createTask).not.toHaveBeenCalled();
  });

  it("creates a repeating task from the due date picker", async () => {
    showModal();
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

  it("blocks submission while loading statuses and offers a retry on failure", async () => {
    projectColumns = undefined;
    const { rerender } = showModal();
    await chooseBeta();
    enterTitle();
    expect(
      screen.getByText("common:modals.createTask.createButton"),
    ).toBeDisabled();
    submit();
    expect(createTask).not.toHaveBeenCalled();

    columnsError = true;
    rerender(<CreateTaskModal open onClose={vi.fn()} />);
    fireEvent.click(
      within(screen.getByRole("alert")).getByText("common:error.tryAgain"),
    );
    expect(refetchColumns).toHaveBeenCalledOnce();
    submit();
    expect(createTask).not.toHaveBeenCalled();
  });

  it("waits for a refresh and rechecks that the cached default is still open", async () => {
    columnsFetching = true;
    const { rerender } = showModal();
    await chooseBeta();
    enterTitle();
    expect(
      screen.getByText("common:modals.createTask.createButton"),
    ).toBeDisabled();
    submit();
    expect(createTask).not.toHaveBeenCalled();

    columnsFetching = false;
    rerender(<CreateTaskModal open onClose={vi.fn()} />);
    refetchColumns.mockResolvedValue({
      data: [
        { id: "todo", slug: "to-do", name: "Completed", isFinal: true },
        { id: "ready", slug: "ready", name: "Ready", isFinal: false },
      ],
      isError: false,
    });
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "ready" }),
      ),
    );
  });

  it("does not create from cached columns when the submission refresh fails", async () => {
    refetchColumns.mockResolvedValue({ data: projectColumns, isError: true });
    showModal();
    await chooseBeta();
    enterTitle();
    submit();
    await vi.waitFor(() => expect(refetchColumns).toHaveBeenCalledOnce());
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
    const view = showModal();
    await chooseBeta();
    enterTitle();
    submit();
    view.rerender(<CreateTaskModal open={false} onClose={vi.fn()} />);
    await act(async () => {
      finish({ data: projectColumns, isError: false });
    });
    expect(createTask).not.toHaveBeenCalled();
  });

  it("falls back to planned when only final and ambiguous columns remain", async () => {
    projectColumns = [
      { id: "done", slug: "done", name: "Finished", isFinal: true },
      { id: "legacy", slug: "shared", name: "Legacy", isFinal: true },
      { id: "open", slug: "shared", name: "Open", isFinal: false },
    ];
    showModal();
    await chooseBeta();
    enterTitle();
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: "planned" }),
      ),
    );
  });

  it.each([null, undefined])(
    "keeps the supplied status when the board column has no ID (%s)",
    async (initialColumnId) => {
      projectColumns = undefined;
      columnsFetching = true;
      showModal({ projectId: "project-1", status: "to-do", initialColumnId });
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
        { id: "ready", slug: "ready", name: "Ready", isFinal: false },
      ],
      option: "Ready",
      expectedStatus: "ready",
    },
    {
      name: "replaced",
      status: "to-do",
      columnId: "todo",
      columns: [
        { id: "replacement", slug: "to-do", name: "To Do", isFinal: false },
      ],
      option: "To Do",
      expectedStatus: "to-do",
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
      option: "tasks:status.planned",
      expectedStatus: "planned",
    },
  ])("recovers from a stale board column ($name)", async (scenario) => {
    projectColumns = scenario.columns;
    showModal({
      projectId: "project-1",
      status: scenario.status,
      initialColumnId: scenario.columnId,
    });
    enterTitle();
    submit();
    await screen.findByRole("alert");
    expect(createTask).not.toHaveBeenCalled();
    expect(
      screen.getByText("common:modals.createTask.createButton"),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /tasks:status.label/ }));
    fireEvent.click(
      await screen.findByRole("option", { name: scenario.option }),
    );
    submit();
    await vi.waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ status: scenario.expectedStatus }),
      ),
    );
  });
});

function enterTitle(title = "Private task") {
  const input = screen.getByPlaceholderText(
    "common:modals.createTask.taskTitlePlaceholder",
  );
  fireEvent.change(input, { target: { value: title } });
  return input;
}

function clickBackdrop() {
  const backdrop = document.querySelector('[data-slot="dialog-backdrop"]')!;
  fireEvent.pointerDown(backdrop);
  fireEvent.pointerUp(backdrop);
  fireEvent.click(backdrop);
}

async function chooseBeta() {
  fireEvent.click(screen.getByText("common:modals.createTask.selectProject"));
  fireEvent.click(await screen.findByText("Beta"));
}

function submit() {
  fireEvent.submit(document.querySelector("form") as HTMLFormElement);
}

describe("CreateTaskModal context isolation", () => {
  it("clears the selected project, private fields and staged files on close", async () => {
    const props = { open: true, onClose: vi.fn() };
    const view = showModal(props);
    enterTitle();
    expect(
      screen.getByText("common:modals.createTask.createButton"),
    ).toBeDisabled();
    submit();
    expect(createTask).not.toHaveBeenCalled();

    await chooseBeta();
    stageUpload.mockResolvedValueOnce({ id: "staged-1" });
    await act(async () => {
      await uploadAsset!(new File(["x"], "x.png"));
    });
    fireEvent.change(screen.getByTestId("description-editor"), {
      target: { value: "Private ![image](/asset/staged-1)" },
    });
    view.rerender(<CreateTaskModal {...props} open={false} />);
    expect(createTask).not.toHaveBeenCalled();
    expect(deleteTask).not.toHaveBeenCalled();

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
      expect.objectContaining({ description: "", draftAssetIds: [] }),
    );
  });

  it("clears workspace A's selection when workspace B becomes active", async () => {
    const view = showModal();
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
    const view = showModal();
    await chooseBeta();
    enterTitle();
    useLocation.mockReturnValue({
      pathname: "/dashboard/workspace/workspace-2",
    });
    view.rerender(<CreateTaskModal open onClose={vi.fn()} />);
    expect(screen.queryByTestId("description-editor")).toBeNull();
    expect(createTask).not.toHaveBeenCalled();
  });

  it.each<[string, typeof projects]>([
    ["pending", undefined],
    ["empty", []],
  ])(
    "rejects explicit project IDs when the workspace project list is %s",
    async (_, data) => {
      projects = data;
      showModal({ projectId: "project-2" });
      enterTitle();
      submit();
      await expect(uploadAsset?.(new File(["x"], "x.png"))).rejects.toThrow();
      expect(createTask).not.toHaveBeenCalled();
    },
  );

  it("waits for the upload and claims the staged attachment only on submit", async () => {
    let finish!: (value: unknown) => void;
    stageUpload.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    showModal();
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
      finish({ id: "staged-1" });
      await pending;
    });
    expect(createTask).not.toHaveBeenCalled();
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

  it("uses the current draft and attachment selection on retry", async () => {
    stageUpload.mockResolvedValueOnce({ id: "image-1" });
    createTask.mockRejectedValueOnce(new Error("offline"));
    showModal({ projectId: "project-1" });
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
    showModal({ projectId: "project-2" });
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
