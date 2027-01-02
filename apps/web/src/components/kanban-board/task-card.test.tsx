import { DndContext, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { CardField } from "@/components/custom-fields/card-fields";
import type Task from "@/types/task";
import { BlockedTasksContext } from "./blocked-tasks-context";
import TaskCard from "./task-card";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { title?: string }) =>
      options?.title ? options.title : key,
    i18n: { resolvedLanguage: "en-US" },
  }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));
vi.mock("@/hooks/queries/task/use-cached-project", () => {
  const state = {
    project: {
      id: "project",
      slug: "PROJ",
      columns: [
        { id: "shared", slug: "shared", isFinal: true },
        { id: "shared", slug: "shared", isFinal: false },
      ],
    },
  };
  return {
    useCachedProject: (select?: (project: typeof state.project) => unknown) =>
      select ? select(state.project) : state.project,
  };
});
vi.mock("@/store/user-preferences", () => ({
  useUserPreferencesStore: () => ({
    showLabels: true,
    showPriority: true,
    showDueDates: true,
    showTaskNumbers: true,
    showAssignees: true,
  }),
}));
vi.mock("@/hooks/mutations/task/use-delete-task", () => ({
  useDeleteTask: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({}),
}));
vi.mock("@/hooks/queries/workspace/use-get-workspaces", () => ({
  default: () => ({ data: [] }),
}));
vi.mock(
  "@/hooks/queries/workspace-users/use-get-active-workspace-users",
  () => ({ useGetActiveWorkspaceUsers: () => ({}) }),
);
vi.mock("@/components/task/task-pull-requests", () => ({
  TaskPullRequests: () => null,
}));
const cardFields = vi.hoisted((): CardField[] => []);
vi.mock("@/components/custom-fields/use-task-card-fields", () => ({
  useTaskCardFields: () => cardFields,
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  // Only the priority picker is editable, so it's the one chip under test.
  useWorkspacePermission: () =>
    new Proxy({}, { get: (_, key) => () => key === "canUpdateTasks" }),
}));
vi.mock("@/hooks/mutations/task/use-update-task-status-priority", () => ({
  useUpdateTaskPriority: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("./task-card-context-menu/task-card-context-menu-content", () => ({
  default: () => null,
}));

afterEach(() => {
  cleanup();
  navigate.mockClear();
  onDragStart.mockClear();
  cardFields.length = 0;
});

const queryClient = new QueryClient();
const onDragStart = vi.fn();

function Board({ children }: { children: ReactNode }) {
  // Same activation constraint as the board.
  const sensors = useSensors(
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 10 },
    }),
  );
  return (
    <DndContext sensors={sensors} onDragStart={onDragStart}>
      <SortableContext items={["task"]}>{children}</SortableContext>
    </DndContext>
  );
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>
    <Board>{children}</Board>
  </QueryClientProvider>
);

const touchAt = { touches: [{ clientX: 0, clientY: 0 }] };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const holdPastDelay = () => wait(300);

const task: Task = {
  id: "task",
  title: "Open work",
  status: "shared",
  projectId: "project",
  number: 1,
  description: null,
  priority: "high",
  startDate: null,
  dueDate: "2030-01-01T00:00:00Z",
  position: 1,
  createdAt: "2026-10-01T00:00:00Z",
  userId: null,
  assigneeId: null,
  assigneeName: null,
  labels: [{ id: "label", name: "Regression label", color: "red" }],
};

it("opens a visible card before workspace metadata has loaded", () => {
  render(<TaskCard task={task} isFinalColumn={false} />, { wrapper });
  fireEvent.click(screen.getByText("Open work"));
  expect(navigate).toHaveBeenCalledExactlyOnceWith({
    to: ".",
    search: { taskId: task.id },
  });
});

it("starts a drag when the card body is held", async () => {
  render(<TaskCard task={task} isFinalColumn={false} />, { wrapper });
  const title = screen.getByText("Open work");
  fireEvent.touchStart(title, touchAt);
  await holdPastDelay();
  fireEvent.touchEnd(title);
  expect(onDragStart).toHaveBeenCalledOnce();
  // dnd-kit swallows document clicks for 50ms after a drag ends.
  await wait(60);
});

it("opens a chip on tap and ignores a hold inside its portaled picker", async () => {
  render(<TaskCard task={task} isFinalColumn={false} />, { wrapper });
  const chip = screen.getByTitle(/^tasks:priority.label/);
  fireEvent.touchStart(chip, touchAt);
  fireEvent.touchEnd(chip);
  fireEvent.click(chip);
  const search = await screen.findByPlaceholderText(
    "tasks:bulk.priorityPlaceholder",
  );
  expect(search).toBeVisible();
  expect(navigate).not.toHaveBeenCalled();
  fireEvent.touchStart(search, touchAt);
  await holdPastDelay();
  fireEvent.touchEnd(search);
  expect(onDragStart).not.toHaveBeenCalled();
});

it("doesn't start a drag when a chip is held", async () => {
  render(<TaskCard task={task} isFinalColumn={false} />, { wrapper });
  const chip = screen.getByTitle(/^tasks:priority.label/);
  fireEvent.touchStart(chip, touchAt);
  await holdPastDelay();
  fireEvent.touchEnd(chip);
  expect(onDragStart).not.toHaveBeenCalled();
});

it("doesn't start a drag when the hidden custom fields button is held", async () => {
  cardFields.push(
    ...["One", "Two", "Three"].map((name) => ({
      fieldId: name,
      name,
      type: "text" as const,
      value: name,
    })),
  );
  render(<TaskCard task={task} isFinalColumn={false} />, { wrapper });
  const more = screen.getByText("+1");
  fireEvent.touchStart(more, touchAt);
  await holdPastDelay();
  fireEvent.touchEnd(more);
  expect(onDragStart).not.toHaveBeenCalled();
});

it("keeps details in the rendered open column despite a final column sharing its slug", () => {
  const view = render(<TaskCard task={task} isFinalColumn={false} />, {
    wrapper,
  });
  expect(screen.getByText("Regression label")).toBeVisible();
  view.rerender(<TaskCard task={task} isFinalColumn />);
  expect(screen.queryByText("Regression label")).not.toBeInTheDocument();
  expect(screen.getByText("Open work")).toBeVisible();
});

it("opens a parent in another project from a card that also has children", () => {
  render(
    <TaskCard
      task={{
        ...task,
        workspaceId: "workspace",
        subtaskParents: [
          { id: "parent", title: "Parent", projectId: "other-project" },
        ],
        subtaskCounts: { completed: 0, total: 1 },
      }}
      isFinalColumn={false}
    />,
    { wrapper },
  );
  const parent = screen.getByRole("button", { name: "Parent" });
  expect(parent).toBeVisible();
  expect(
    screen.getByRole("button", { name: "tasks:subtasks.progress" }),
  ).toBeVisible();
  fireEvent.click(parent);
  expect(navigate).toHaveBeenCalledExactlyOnceWith({
    to: "/dashboard/workspace/$workspaceId/project/$projectId/task/$taskId",
    params: {
      workspaceId: "workspace",
      projectId: "other-project",
      taskId: "parent",
    },
  });
});

it("shows why a blocked card is greyed out", () => {
  render(
    <QueryClientProvider client={queryClient}>
      <Board>
        <BlockedTasksContext value={new Set([task.id])}>
          <TaskCard task={task} isFinalColumn={false} />
        </BlockedTasksContext>
      </Board>
    </QueryClientProvider>,
  );

  expect(screen.getByText("tasks:relations.blocked")).toBeTruthy();
});

it("drops the blocked label in a final column", () => {
  render(
    <QueryClientProvider client={queryClient}>
      <Board>
        <BlockedTasksContext value={new Set([task.id])}>
          <TaskCard task={task} isFinalColumn />
        </BlockedTasksContext>
      </Board>
    </QueryClientProvider>,
  );

  expect(screen.queryByText("tasks:relations.blocked")).toBeNull();
});
