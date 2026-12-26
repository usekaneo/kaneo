import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { CalendarTask } from "@/components/calendar/calendar-task-bar";
import { Route } from "./calendar";

const state = vi.hoisted(() => ({
  mobile: false,
  canUpdateTasks: true,
  workspaceId: "w",
  isPending: false,
  fetchStatus: "idle",
  hideChild: false,
  updateTask: vi.fn(),
  projectError: false,
  relationsError: true,
  relations: undefined as
    | { sourceTaskId: string; targetTaskId: string; relationType: string }[]
    | undefined,
  project: {
    id: "p",
    slug: "PROJ",
    name: "Project",
    columns: [
      {
        tasks: [
          {
            id: "parent",
            title: "Parent",
            startDate: "2026-08-10",
            dueDate: "2026-08-12",
          },
          {
            id: "child",
            title: "Child",
            startDate: "2026-08-20",
            dueDate: "2026-08-21",
          },
        ],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  },
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({
    ...options,
    useParams: () => ({ projectId: "p", workspaceId: "w" }),
    useSearch: () => ({}),
  }),
  useNavigate: () => vi.fn(),
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/queries/task/use-get-tasks", () => ({
  useGetTasks: () => ({
    data: state.project,
    isLoading: false,
    isError: state.projectError,
    fetchStatus: state.fetchStatus,
  }),
}));
vi.mock("@/hooks/mutations/task/use-update-task", () => ({
  useUpdateTask: () => ({
    mutateAsync: state.updateTask,
    isPending: state.isPending,
  }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canUpdateTasks: () => state.canUpdateTasks,
    workspace: { id: state.workspaceId },
  }),
}));
vi.mock("@/hooks/queries/task-relation/use-get-project-task-relations", () => ({
  default: () => ({
    data: state.relations,
    isLoading: false,
    isError: state.relationsError,
  }),
}));
vi.mock("@/hooks/use-media-query", () => ({
  MOBILE_QUERY: "mobile",
  useMediaQuery: () => state.mobile,
}));
vi.mock("@/store/user-preferences", () => ({
  useUserPreferencesStore: (
    selector: (value: { weekStartsOn: number }) => unknown,
  ) => selector({ weekStartsOn: 1 }),
}));
vi.mock("@/components/project/toolbar/use-project-task-view", () => ({
  useProjectTaskView: () => ({
    filters: {
      filteredProject: state.hideChild
        ? {
            ...state.project,
            columns: [{ tasks: [state.project.columns[0].tasks[0]] }],
          }
        : state.project,
      clearFilters: vi.fn(),
    },
    subjects: [],
  }),
}));
vi.mock("@/components/common/project-layout", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/project/toolbar/project-toolbar", () => ({
  ProjectToolbar: () => null,
}));
vi.mock("@/components/project/display/week-start-control", () => ({
  WeekStartControl: () => null,
}));
vi.mock("@/components/project/views/layout-switch", () => ({
  LayoutSwitch: () => null,
}));
vi.mock("@/components/page-title", () => ({ default: () => null }));
vi.mock("@/components/task/task-details-sheet", () => ({
  default: () => null,
}));
vi.mock("@/components/calendar/calendar-toolbar", () => ({
  default: () => null,
}));
vi.mock("@/components/project/task-filters/active-filters-bar", () => ({
  ActiveFiltersBar: () => null,
}));
vi.mock("@/components/calendar/month-grid", () => ({
  default: ({
    tasks,
    onMoveTask,
  }: {
    tasks: CalendarTask[];
    onMoveTask?: (id: string, grabbed: Date, target: Date) => void;
  }) => (
    <div aria-label="Grid">
      {onMoveTask && (
        <button
          type="button"
          onClick={() =>
            onMoveTask("parent", new Date(2026, 7, 12), new Date(2026, 7, 15))
          }
        >
          Drop task
        </button>
      )}
      {tasks.map((task) => (
        <p key={task.id}>
          {task.id}:{task.subtasks?.length ?? 0}
        </p>
      ))}
    </div>
  ),
}));
vi.mock("@/components/calendar/month-agenda", () => ({
  default: ({ tasks }: { tasks: CalendarTask[] }) => (
    <div aria-label="Agenda">
      {tasks.map((task) => (
        <p key={task.id}>
          {task.id}:{task.subtasks?.length ?? 0}
        </p>
      ))}
    </div>
  ),
}));
const Component = (Route as unknown as { component: ComponentType }).component;
afterEach(() => {
  cleanup();
  state.mobile = false;
  state.canUpdateTasks = true;
  state.workspaceId = "w";
  state.isPending = false;
  state.fetchStatus = "idle";
  state.hideChild = false;
  state.updateTask.mockReset();
  state.projectError = false;
  state.relationsError = true;
  state.relations = undefined;
});

it.each([false, true])(
  "keeps the calendar readable without relations (mobile=%s)",
  (mobile) => {
    state.mobile = mobile;
    render(<Component />);
    expect(screen.getByLabelText(mobile ? "Agenda" : "Grid")).toBeVisible();
    expect(screen.getByText("parent:0")).toBeVisible();
    expect(screen.getByText("child:0")).toBeVisible();
    expect(screen.queryByText("tasks:calendar.loadError")).toBeNull();
  },
);

it("discards stale edges after a failed refresh and groups again when the query recovers", () => {
  state.relations = [
    { sourceTaskId: "parent", targetTaskId: "child", relationType: "subtask" },
  ];
  const { rerender } = render(<Component />);
  expect(screen.getByText("child:0")).toBeVisible();
  state.relationsError = false;
  rerender(<Component />);
  expect(screen.getByText("parent:1")).toBeVisible();
  expect(screen.queryByText("child:0")).toBeNull();
});

it("still blocks the calendar when task loading fails", () => {
  state.projectError = true;
  render(<Component />);
  expect(screen.getByText("tasks:calendar.loadError")).toBeVisible();
  expect(screen.queryByLabelText("Grid")).toBeNull();
});

it("patches only the two shifted dates from the grabbed day", async () => {
  state.relationsError = false;
  render(<Component />);
  fireEvent.click(screen.getByRole("button", { name: "Drop task" }));
  await waitFor(() =>
    expect(state.updateTask).toHaveBeenCalledExactlyOnceWith({
      taskId: "parent",
      changes: {
        startDate: new Date(2026, 7, 13).toISOString(),
        dueDate: new Date(2026, 7, 15).toISOString(),
        dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    }),
  );
});

it.each([
  ["update permission denied", { canUpdateTasks: false }],
  ["permission loaded for a different workspace", { workspaceId: "other" }],
  ["relation data unavailable", { relationsError: true }],
  ["move pending", { isPending: true }],
  ["board refresh paused", { fetchStatus: "paused" }],
])("disables drag when %s", (_label, overrides) => {
  state.relationsError = false;
  Object.assign(state, overrides);
  render(<Component />);
  expect(screen.queryByRole("button", { name: "Drop task" })).toBeNull();
});

it("blocks drops during the board refresh after a mutation settles", () => {
  state.relationsError = false;
  state.isPending = true;
  const { rerender } = render(<Component />);
  expect(screen.queryByRole("button", { name: "Drop task" })).toBeNull();

  state.isPending = false;
  state.fetchStatus = "fetching";
  rerender(<Component />);
  expect(screen.queryByRole("button", { name: "Drop task" })).toBeNull();

  state.fetchStatus = "idle";
  rerender(<Component />);
  expect(screen.getByRole("button", { name: "Drop task" })).toBeVisible();
});

it("rejects a parent drop when its subtasks are filtered out", () => {
  state.relationsError = false;
  state.hideChild = true;
  state.relations = [
    { sourceTaskId: "parent", targetTaskId: "child", relationType: "subtask" },
  ];
  render(<Component />);
  expect(screen.getByText("parent:0")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Drop task" }));
  expect(state.updateTask).not.toHaveBeenCalled();
});
