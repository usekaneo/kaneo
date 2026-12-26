import { DndContext, KeyboardSensor } from "@dnd-kit/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render as renderWithoutClient,
  screen,
} from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import useBulkSelectionStore from "@/store/bulk-selection";
import BacklogTaskRow from "../backlog-list-view/backlog-task-row";
import TaskCard from "../kanban-board/task-card";
import { PublicTaskCard } from "../public-project/task-card";
import { PublicTaskRow } from "../public-project/task-row";
import ListView from ".";
import TaskRow from "./task-row";

const testQueryClient = new QueryClient();
const render = (ui: ReactElement) =>
  renderWithoutClient(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={testQueryClient}>
        {children}
      </QueryClientProvider>
    ),
  });

const useExternalLinks = vi.fn((_taskId: string) => ({ data: [] }));
const useGetLabelsByTask = vi.fn((_taskId: string) => ({ data: [] }));
const { navigate } = vi.hoisted(() => ({
  navigate: vi.fn(),
}));

beforeEach(() => {
  useBulkSelectionStore.setState(useBulkSelectionStore.getInitialState());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useRouter: () => ({ preloadRoute: () => Promise.resolve() }),
}));

vi.mock("@/hooks/queries/external-link/use-external-links", () => ({
  default: function useMockExternalLinks(taskId: string) {
    return useExternalLinks(taskId);
  },
}));

vi.mock("@/hooks/queries/label/use-get-labels-by-task", () => ({
  default: function useMockTaskLabels(taskId: string) {
    return useGetLabelsByTask(taskId);
  },
}));

vi.mock("@/hooks/mutations/task/use-delete-task", () => ({
  useDeleteTask: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: { id: "workspace-1" } }),
}));
vi.mock("@/hooks/queries/workspace/use-get-workspaces", () => ({
  default: () => ({ data: [] }),
}));

vi.mock("@/hooks/queries/task-relation/use-get-project-task-relations", () => ({
  default: () => ({
    data: [
      {
        sourceTaskId: "task-1",
        targetTaskId: "child",
        relationType: "subtask",
      },
      {
        sourceTaskId: "child",
        targetTaskId: "grandchild",
        relationType: "subtask",
      },
    ],
  }),
}));
vi.mock("../bulk-selection/bulk-toolbar", () => ({ default: () => null }));
vi.mock("../shared/modals/create-task-modal", () => ({ default: () => null }));
vi.mock("../shared/modals/archive-tasks-modal", () => ({
  ArchiveTasksModal: () => null,
}));

vi.mock(
  "@/hooks/queries/workspace-users/use-get-active-workspace-users",
  () => ({
    useGetActiveWorkspaceUsers: () => ({ data: { members: [] } }),
  }),
);

vi.mock(
  "../kanban-board/task-card-context-menu/task-card-context-menu-content",
  () => ({
    default: () => null,
  }),
);

vi.mock("@/hooks/queries/task/use-cached-project", () => {
  const state = { project: { id: "project-1", slug: "kan", columns: [] } };
  return {
    useCachedProject: (select?: (project: typeof state.project) => unknown) =>
      select ? select(state.project) : state.project,
  };
});

vi.mock("@/store/user-preferences", () => ({
  useUserPreferencesStore: () => ({
    showAssignees: true,
    showDueDates: true,
    showLabels: true,
    showTaskNumbers: true,
  }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { title?: string }) =>
      options?.title ? `${key} ${options.title}` : key,
    i18n: { language: "en-US", resolvedLanguage: "en-US" },
  }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

const task = {
  id: "task-1",
  title: "Row from payload",
  number: 7,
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
  labels: [{ id: "label-1", name: "Bug", color: "red" }],
  subtaskCounts: { completed: 2, total: 5 },
  externalLinks: [
    {
      id: "link-1",
      taskId: "task-1",
      integrationId: "integration-1",
      resourceType: "pull_request",
      externalId: "42",
      url: "https://github.com/o/r/pull/42",
      title: "Fix it",
      metadata: { merged: false, draft: false },
    },
  ],
} satisfies Task;

describe("TaskRow", () => {
  it.each(["board", "list"])(
    "selects a range with Shift+Enter in the %s view",
    (view) => {
      useBulkSelectionStore.getState().setAvailableTasks(["anchor", task.id]);
      useBulkSelectionStore.getState().setSelectionAnchor("anchor");
      const onDragStart = vi.fn();
      render(
        <DndContext
          sensors={[{ sensor: KeyboardSensor, options: {} }]}
          onDragStart={onDragStart}
        >
          {view === "board" ? (
            <TaskCard task={task} />
          ) : (
            <TaskRow task={task} projectSlug="kan" />
          )}
        </DndContext>,
      );

      const row = screen.getByRole("button", { name: /Row from payload/ });
      fireEvent.keyDown(row, { key: "Enter", shiftKey: true });

      expect(useBulkSelectionStore.getState().selectedTaskIds).toEqual(
        new Set(["anchor", task.id]),
      );
      expect(navigate).not.toHaveBeenCalled();
      expect(onDragStart).not.toHaveBeenCalled();

      fireEvent.keyDown(row, { key: "Enter" });
      fireEvent.keyDown(row, { key: " ", code: "Space" });
      expect(navigate).not.toHaveBeenCalled();
      expect(onDragStart).not.toHaveBeenCalled();
    },
  );

  it("restores focus and highlights only the focused occurrence on remount", () => {
    fireEvent.keyDown(document, { key: "Tab" });
    useBulkSelectionStore.getState().setFocusedTask(task.id, "task-1");
    const { container } = render(
      <>
        <TaskRow
          task={task}
          projectSlug="kan"
          rowId="parent/task-1"
          depth={1}
        />
        <TaskRow task={task} projectSlug="kan" rowId="task-1" />
      </>,
    );
    const nested = container.querySelector(
      '[data-task-row-id="parent/task-1"]',
    );
    const focused = container.querySelector('[data-task-row-id="task-1"]');
    expect(focused).toHaveFocus();
    expect(nested?.parentElement).not.toHaveClass("ring-board-card-focus");
    expect(focused?.parentElement).toHaveClass("ring-board-card-focus");
    act(() =>
      useBulkSelectionStore.getState().setFocusedTask(task.id, "parent/task-1"),
    );
    expect(nested?.parentElement).toHaveClass("ring-board-card-focus");
    expect(focused?.parentElement).not.toHaveClass("ring-board-card-focus");
  });

  it.each(["board", "list"])(
    "tracks keyboard focus but clears pointer focus in the %s view",
    (view) => {
      useBulkSelectionStore.getState().setFocusedTask("other-task");
      render(
        view === "board" ? (
          <TaskCard task={task} />
        ) : (
          <TaskRow task={task} projectSlug="kan" />
        ),
      );
      const row = screen.getByRole("button", { name: /Row from payload/ });

      fireEvent.focus(row);
      expect(useBulkSelectionStore.getState().focusedTaskId).toBeNull();

      fireEvent.keyDown(document, { key: "Tab" });
      act(() => row.focus());

      expect(useBulkSelectionStore.getState().focusedTaskId).toBe(task.id);
      expect(row).toHaveAttribute("data-task-id", task.id);
      expect(row).toHaveAttribute("data-shortcut-surface");
    },
  );

  it.each(["board", "list"])(
    "selects a visible range with Shift+click and preserves Ctrl/Cmd toggling in the %s view",
    (view) => {
      const otherTask = { ...task, id: "task-2", title: "Second task" };
      useBulkSelectionStore
        .getState()
        .setAvailableTasks([task.id, "middle", otherTask.id]);
      const { container } = render(
        <>
          {view === "board" ? (
            <TaskCard task={task} />
          ) : (
            <TaskRow task={task} projectSlug="kan" />
          )}
          {view === "board" ? (
            <TaskCard task={otherTask} />
          ) : (
            <TaskRow task={otherTask} projectSlug="kan" />
          )}
        </>,
      );
      // Shift selection starts on mousedown, before click can prevent it.
      expect(container.firstElementChild).toHaveClass("select-none");
      fireEvent.click(screen.getByText(task.title));
      expect(navigate).toHaveBeenCalled();
      navigate.mockClear();
      fireEvent.click(screen.getByText(otherTask.title), { shiftKey: true });
      expect(useBulkSelectionStore.getState().selectedTaskIds).toEqual(
        new Set([task.id, "middle", otherTask.id]),
      );
      expect(navigate).not.toHaveBeenCalled();
      fireEvent.click(screen.getByText(task.title), { ctrlKey: true });
      fireEvent.click(screen.getByText(otherTask.title), { metaKey: true });
      expect(useBulkSelectionStore.getState().selectedTaskIds).toEqual(
        new Set(["middle"]),
      );
      expect(navigate).not.toHaveBeenCalled();
    },
  );

  it.each([PublicTaskCard, PublicTaskRow])(
    "%o keeps progress and pull requests separate from the public task action",
    (Component) => {
      const onTaskClick = vi.fn();
      render(
        <Component task={task} projectSlug="kan" onTaskClick={onTaskClick} />,
      );
      expect(screen.getByTitle("tasks:subtasks.progress")).toHaveTextContent(
        "2/5",
      );
      const taskButton = screen.getByRole("button");
      const link = screen.getByRole("link", { name: /#42/ });
      expect(link.closest("button, [role='button']")).toBeNull();
      fireEvent.click(link);
      expect(onTaskClick).not.toHaveBeenCalled();
      fireEvent.click(taskButton);
      expect(onTaskClick).toHaveBeenCalledExactlyOnceWith(task);
      expect(useExternalLinks).not.toHaveBeenCalled();
      expect(useGetLabelsByTask).not.toHaveBeenCalled();
    },
  );

  it("renders backlog progress without per-row requests", () => {
    render(<BacklogTaskRow task={{ ...task, status: "archived" }} />);

    expect(
      screen.getByRole("button", { name: "tasks:subtasks.progress" }),
    ).toHaveTextContent("2/5");
    expect(useExternalLinks).not.toHaveBeenCalled();
    expect(useGetLabelsByTask).not.toHaveBeenCalled();
  });

  it("renders labels and pull requests from the task payload without per-row requests", () => {
    render(<TaskRow task={task} projectSlug="kan" />);

    expect(screen.getByText("Bug")).toBeVisible();
    expect(screen.getByText("#42")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "tasks:subtasks.progress" }),
    ).toHaveTextContent("2/5");
    expect(useExternalLinks).not.toHaveBeenCalled();
    expect(useGetLabelsByTask).not.toHaveBeenCalled();
    expect(
      screen.queryByLabelText(/^tasks:listView.expandSubtasks/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("tasks:listView.subtaskLevel"),
    ).not.toBeInTheDocument();
  });

  it("keeps focus on named toggles outside the drag target at both levels", () => {
    const source = {
      id: task.projectId,
      workspaceId: "workspace-1",
      slug: "kan",
      columns: [
        {
          id: task.status,
          slug: task.status,
          name: "To do",
          tasks: [
            task,
            { ...task, id: "child", title: "Child" },
            { ...task, id: "grandchild", title: "Grandchild" },
          ],
        },
      ],
    } as unknown as ProjectWithTasks;
    const shown = {
      ...source,
      columns: [{ ...source.columns[0], tasks: [task] }],
    };
    render(<ListView project={shown} subtaskSource={source} />);

    for (const title of [task.title, "Child"]) {
      const toggle = screen.getByLabelText(
        `tasks:listView.expandSubtasks ${title}`,
      );
      expect(toggle.closest('[role="button"]')).toBeNull();
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      toggle.focus();
      fireEvent.click(toggle);
      expect(toggle).toHaveFocus();
      expect(toggle).toHaveAttribute("aria-expanded", "true");
    }
    expect(screen.getByText("Grandchild")).toBeInTheDocument();

    for (const title of ["Child", task.title]) {
      const toggle = screen.getByLabelText(
        `tasks:listView.collapseSubtasks ${title}`,
      );
      toggle.focus();
      fireEvent.click(toggle);
      expect(toggle).toHaveFocus();
      expect(toggle).toHaveAttribute("aria-expanded", "false");
    }
  });

  it("keeps a repeated row keyboard accessible and opens it with Space", () => {
    render(
      <TaskRow task={task} projectSlug="kan" rowId="parent/task-1" depth={1} />,
    );

    expect(screen.getByText("tasks:listView.subtaskLevel")).toBeInTheDocument();
    // The repeat is not a drag source, but it still opens its task, so the
    // aria-disabled dnd-kit puts on a disabled sortable must not reach it.
    const row = screen.getByRole("button", { name: /Row from payload/ });
    expect(row).not.toHaveAttribute("aria-disabled", "true");
    expect(row).toHaveAttribute("tabindex", "0");

    // The repeat carries button semantics but none of dnd-kit's keyboard
    // listeners, so Space has to be handled for it to activate like one.
    fireEvent.keyDown(row, { key: " " });
    expect(navigate).toHaveBeenCalled();
  });
});

vi.mock(
  "@/hooks/queries/custom-field/use-get-custom-field-values-by-project",
  () => ({
    default: () => ({ data: [] }),
  }),
);
