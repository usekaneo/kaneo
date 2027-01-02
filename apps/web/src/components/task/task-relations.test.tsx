import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import type Task from "@/types/task";
import TaskRelations from "./task-relations";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
  search: vi.fn(),
  relations: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/use-debounced-value", () => ({
  useDebouncedValue: (value: string) => value,
}));
vi.mock("@/hooks/queries/search/use-global-search", () => ({
  default: (params: unknown) => mocks.search(params),
}));
vi.mock("@/hooks/queries/task-relation/use-get-task-relations", () => ({
  default: () => mocks.relations(),
}));
vi.mock("@/hooks/queries/project/use-get-project", () => ({
  default: ({ id }: { id: string }) => ({
    data:
      id === "web"
        ? { slug: "WEB", name: "Website" }
        : { slug: "API", name: "Backend" },
  }),
}));
vi.mock("@/hooks/queries/column/use-get-columns", () => ({
  useGetColumns: () => ({ data: [] }),
}));
vi.mock("@/hooks/mutations/task-relation/use-create-task-relation", () => ({
  default: () => ({ mutateAsync: mocks.create, isPending: false }),
}));
vi.mock("@/hooks/mutations/task-relation/use-delete-task-relation", () => ({
  default: () => ({ mutate: mocks.remove }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({ canUpdateTasks: () => true }),
}));
vi.mock("./sections/reference-assignee-button", () => ({
  ReferenceAssigneeButton: ({ task }: { task: Task }) =>
    task.assignees?.map(({ name }) => name).join(" and "),
}));
vi.mock("./subtask-status-popover", () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

function linked(id: string, projectId: string, number: number) {
  return {
    id,
    title: `Linked ${id}`,
    status: "shipped",
    isCompleted: id === "remote",
    priority: null,
    number,
    projectId,
    userId: null,
    assigneeName: null,
    assignees: ["Ada", "Grace"].map((name) => ({
      id: `${name}-${id}`,
      name: `${name} ${id}`,
      image: null,
    })),
  };
}

beforeEach(() => {
  mocks.create.mockResolvedValue({});
  mocks.relations.mockReturnValue({
    data: [
      {
        id: "remote-link",
        relationType: "blocks",
        sourceTaskId: "remote",
        targetTaskId: "current",
        sourceTask: linked("remote", "api", 7),
        targetTask: linked("current", "web", 1),
      },
      {
        id: "local-link",
        relationType: "related",
        sourceTaskId: "current",
        targetTaskId: "local",
        sourceTask: linked("current", "web", 1),
        targetTask: linked("local", "web", 2),
      },
    ],
    isPending: false,
    isError: false,
  });
  mocks.search.mockReturnValue({
    data: {
      results: [
        {
          type: "task",
          id: "found",
          title: "Found task",
          projectSlug: "API",
          projectName: "Backend",
          taskNumber: 9,
          status: "archived",
        },
        { type: "task", id: "remote", title: "Already linked" },
        { type: "task", id: "current", title: "Current task" },
      ],
    },
    isFetching: false,
    isError: false,
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderRelations() {
  const client = new QueryClient();
  client.setQueryData(["tasks", "web"], {
    slug: "WEB",
    name: "Website",
    columns: [
      { tasks: [linked("local", "web", 2), linked("nearby", "web", 3)] },
    ],
  });
  render(
    <QueryClientProvider client={client}>
      <TaskRelations taskId="current" projectId="web" workspaceId="workspace" />
    </QueryClientProvider>,
  );
}

it("labels tasks from other projects and opens them in their own project", () => {
  renderRelations();
  expect(screen.getAllByText("API-7")[0]).toBeVisible();
  expect(screen.getByText("Backend")).toBeVisible();
  expect(screen.getByText("WEB-2")).toBeVisible();
  expect(screen.queryByText("Website")).toBeNull();
  // Completion follows the linked task's own workflow.
  expect(screen.getByText("Linked remote")).toHaveClass("line-through");
  expect(screen.getByText("Linked local")).not.toHaveClass("line-through");

  fireEvent.click(screen.getByText("Linked remote"));
  expect(mocks.navigate).toHaveBeenCalledWith(
    expect.objectContaining({
      params: { workspaceId: "workspace", projectId: "api", taskId: "remote" },
    }),
  );
});

it.each([
  ["related", { sourceTaskId: "current", targetTaskId: "found" }, "related"],
  ["blocks", { sourceTaskId: "current", targetTaskId: "found" }, "blocks"],
  ["blockedBy", { sourceTaskId: "found", targetTaskId: "current" }, "blocks"],
])("searches the workspace and links as %s", async (mode, ends, type) => {
  renderRelations();
  fireEvent.click(
    screen.getByRole("button", {
      name: "tasks:subtasks.addAction tasks:relations.title",
    }),
  );
  // The loaded board is offered until the user types, without linked tasks.
  expect(await screen.findByText("WEB-3")).toBeVisible();
  expect(screen.queryByRole("option", { name: /Linked local/ })).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: `tasks:relations.${mode}` }),
  );
  fireEvent.change(
    screen.getByPlaceholderText("tasks:relations.searchPlaceholder"),
    { target: { value: "task" } },
  );
  expect(mocks.search).toHaveBeenLastCalledWith({
    workspaceId: "workspace",
    type: "tasks",
    q: "task",
    limit: 50,
  });
  expect(screen.queryByText("Already linked")).toBeNull();
  expect(screen.queryByText("Current task")).toBeNull();
  expect(await screen.findByText("API-9")).toBeVisible();
  expect(screen.getByText("tasks:status.archived")).toBeVisible();
  expect(screen.queryByText("WEB-3")).toBeNull();

  fireEvent.click(screen.getByText("Found task"));
  await waitFor(() =>
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith({
      ...ends,
      relationType: type,
    }),
  );
});

it("removes a link to a task in another project", async () => {
  renderRelations();
  fireEvent.contextMenu(screen.getByText("Linked remote"));
  fireEvent.click(await screen.findByText("tasks:relations.removeRelation"));
  expect(mocks.remove).toHaveBeenCalledExactlyOnceWith("remote-link");
});

it("shows everyone assigned to a linked task", () => {
  renderRelations();
  expect(screen.getByText("Ada remote and Grace remote")).toBeTruthy();
  expect(screen.getByText("Ada local and Grace local")).toBeTruthy();
});
