import type { ReactNode } from "react";
import type { DndContextProps, DragEndEvent } from "@dnd-kit/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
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
import { rollbackBoardReorder } from "@/components/kanban-board/apply-reorder";
import { ShortcutTestWrapper } from "@/lib/shortcuts/shortcut-test-wrapper";
import useBacklogBulkSelectionStore from "@/store/backlog-bulk-selection";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import { HttpError } from "@/lib/http-error";
import { toast } from "@/lib/toast";
import useProjectStore from "@/store/project";
import BacklogListView from "./index";
import { moveBacklogTask } from "./move-backlog-task";

const queryClient = new QueryClient();

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ShortcutTestWrapper>{children}</ShortcutTestWrapper>
    </QueryClientProvider>
  );
}

const { mountRow, unmountRow, renderRow, navigate } = vi.hoisted(() => ({
  mountRow: vi.fn(),
  unmountRow: vi.fn(),
  renderRow: vi.fn(),
  navigate: vi.fn(),
}));

const { captureDragHandlers, reorder } = vi.hoisted(() => ({
  captureDragHandlers: vi.fn<(props: DndContextProps) => void>(),
  reorder: vi.fn(),
}));

vi.mock("@dnd-kit/core", async (importOriginal) => {
  const original = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...original,
    DndContext: (props: DndContextProps) => {
      captureDragHandlers(props);
      return <original.DndContext {...props} />;
    },
    DragOverlay: ({ children }: { children?: ReactNode }) => children,
  };
});

vi.mock("./backlog-task-row", async () => {
  const { useEffect } = await import("react");
  return {
    default: function MockTaskRow({ task }: { task: Task }) {
      renderRow(task.id);
      useEffect(() => {
        mountRow(task.id);
        return () => unmountRow(task.id);
      }, [task.id]);
      return <input aria-label={task.id} defaultValue={task.title} />;
    },
  };
});

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useRouter: () => ({ preloadRoute: () => Promise.resolve() }),
}));
vi.mock("@/fetchers/task/reorder-tasks", () => ({ default: reorder }));
vi.mock("@/hooks/queries/task/prefetch-task", () => ({
  prefetchTask: vi.fn(),
}));
vi.mock("@/hooks/mutations/task/use-update-task", () => ({
  useUpdateTask: () => ({ mutate: vi.fn() }),
}));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn() } }));
vi.mock("../shared/modals/create-task-modal", () => ({
  default: ({ open, status }: { open: boolean; status: string }) =>
    open ? <div role="dialog">{status}</div> : null,
}));
vi.mock("../bulk-selection/backlog-bulk-toolbar", () => ({
  default: () => null,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

function makeTasks(status: string, count: number): Task[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${status}-${index}`,
    title: `${status} task ${index}`,
    status,
    columnId: null,
    number: index,
    description: null,
    priority: null,
    startDate: null,
    dueDate: null,
    position: index,
    createdAt: "2026-09-16T00:00:00.000Z",
    userId: null,
    assigneeId: null,
    assigneeName: null,
    projectId: "project-1",
  }));
}

const project: ProjectWithTasks = {
  id: "project-1",
  workspaceId: "workspace-1",
  name: "Imported project",
  slug: "IMP",
  icon: null,
  description: null,
  isPublic: false,
  columns: [],
  // Exact lifecycle counts catch remounts without a large DOM slowing CI.
  plannedTasks: makeTasks("planned", 2),
  archivedTasks: makeTasks("archived", 3),
};

const totalTaskCount =
  project.plannedTasks.length + project.archivedTasks.length;

beforeEach(() => {
  useBacklogBulkSelectionStore.setState(
    useBacklogBulkSelectionStore.getInitialState(),
  );
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  queryClient.clear();
  useProjectStore.getState().setProject(undefined);
  window.localStorage.clear();
});

describe("backlog row lifecycle", () => {
  it("mounts each row once and preserves the other section when collapsing and expanding", () => {
    render(<BacklogListView project={project} />, {
      wrapper: Providers,
    });
    expect(mountRow).toHaveBeenCalledTimes(totalTaskCount);
    expect(unmountRow).not.toHaveBeenCalled();

    const archivedRow = screen.getByLabelText("archived-0");
    fireEvent.change(archivedRow, { target: { value: "Local row state" } });
    mountRow.mockClear();
    const plannedToggle = screen.getByRole("button", {
      name: /tasks:backlog.sections.planned/,
    });
    fireEvent.click(plannedToggle);

    expect(plannedToggle).toHaveAttribute("aria-expanded", "false");
    expect(mountRow).not.toHaveBeenCalled();
    expect(unmountRow).toHaveBeenCalledTimes(project.plannedTasks.length);
    expect(screen.getByLabelText("archived-0")).toBe(archivedRow);
    expect(archivedRow).toHaveValue("Local row state");
    expect(useBacklogBulkSelectionStore.getState().availableTaskIds).toEqual(
      project.archivedTasks.map((task) => task.id),
    );

    fireEvent.click(plannedToggle);
    expect(plannedToggle).toHaveAttribute("aria-expanded", "true");
    expect(mountRow).toHaveBeenCalledTimes(project.plannedTasks.length);
    expect(unmountRow).toHaveBeenCalledTimes(project.plannedTasks.length);
    expect(archivedRow).toHaveValue("Local row state");
    expect(
      useBacklogBulkSelectionStore.getState().availableTaskIds,
    ).toHaveLength(totalTaskCount);
  });

  it("keeps collapsed sections after the backlog unmounts", () => {
    const plannedToggle = () =>
      screen.getByRole("button", { name: /tasks:backlog.sections.planned/ });
    const { unmount } = render(<BacklogListView project={project} />, {
      wrapper: Providers,
    });
    fireEvent.click(plannedToggle());
    // Visiting the board unmounts the backlog.
    unmount();

    render(<BacklogListView project={project} />, { wrapper: Providers });
    expect(plannedToggle()).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByRole("button", { name: /tasks:backlog.sections.archived/ }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("does not render the list again on selection or keyboard focus changes", () => {
    render(<BacklogListView project={project} />, {
      wrapper: Providers,
    });
    renderRow.mockClear();
    mountRow.mockClear();

    const focused = () => useBacklogBulkSelectionStore.getState().focusedTaskId;
    act(() =>
      useBacklogBulkSelectionStore.getState().toggleSelection("planned-0"),
    );
    fireEvent.keyDown(document.body, { key: "j", code: "KeyJ" });
    expect(focused()).toBe("planned-0");
    fireEvent.keyDown(document.body, { key: "ArrowDown", code: "ArrowDown" });
    expect(focused()).toBe("planned-1");
    expect(navigate).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { key: "Enter", code: "Enter" });
    expect(navigate).toHaveBeenLastCalledWith({
      to: "/dashboard/workspace/$workspaceId/project/$projectId/task/$taskId",
      params: {
        workspaceId: "workspace-1",
        projectId: "project-1",
        taskId: "planned-1",
      },
    });

    fireEvent.keyDown(document.body, { key: "k", code: "KeyK" });
    expect(focused()).toBe("planned-0");
    fireEvent.keyDown(document.body, { key: " ", code: "Space" });
    expect(navigate).toHaveBeenLastCalledWith({
      to: ".",
      search: { taskId: "planned-0" },
      replace: false,
    });

    fireEvent.keyDown(document.body, { key: "x", code: "KeyX" });
    expect(
      useBacklogBulkSelectionStore.getState().selectedTaskIds.has("planned-0"),
    ).toBe(false);
    expect(renderRow).not.toHaveBeenCalled();
    expect(mountRow).not.toHaveBeenCalled();
    expect(unmountRow).not.toHaveBeenCalled();
  });

  it("preserves rows when opening task creation or receiving updated task data", () => {
    const { rerender } = render(<BacklogListView project={project} />, {
      wrapper: Providers,
    });
    const archivedRow = screen.getByLabelText("archived-0");
    mountRow.mockClear();
    fireEvent.click(
      screen.getByRole("button", { name: "tasks:backlog.addTask" }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent("planned");
    rerender(
      <BacklogListView
        project={{ ...project, archivedTasks: [...project.archivedTasks] }}
      />,
    );
    expect(screen.getByLabelText("archived-0")).toBe(archivedRow);
    expect(mountRow).not.toHaveBeenCalled();
    expect(unmountRow).not.toHaveBeenCalled();
  });
});

it("clears the drag state and restores task shortcuts when a drag is cancelled", () => {
  render(<BacklogListView project={project} />, { wrapper: Providers });

  const dragStart = {
    active: {
      id: "planned-0",
      data: { current: undefined },
      rect: { current: { initial: null, translated: null } },
    },
    activatorEvent: new MouseEvent("mousedown"),
  };
  act(() => {
    captureDragHandlers.mock.lastCall?.[0].onDragStart?.(dragStart);
  });
  expect(screen.getByText("planned task 0")).toBeInTheDocument();

  fireEvent.keyDown(document.body, { key: "j", code: "KeyJ" });
  const selection = useBacklogBulkSelectionStore.getState;
  expect(selection().focusedTaskId).toBeNull();

  act(() => {
    captureDragHandlers.mock.lastCall?.[0].onDragCancel?.({
      ...dragStart,
      collisions: null,
      delta: { x: 0, y: 0 },
      over: null,
    });
  });
  expect(screen.queryByText("planned task 0")).not.toBeInTheDocument();
  fireEvent.keyDown(document.body, { key: "j", code: "KeyJ" });
  expect(selection().focusedTaskId).toBe("planned-0");
  expect(reorder).not.toHaveBeenCalled();
});

it("moves a filtered backlog row by keyboard without overwriting hidden tasks", async () => {
  const [moving, hidden, target] = makeTasks("planned", 3);
  const complete = { ...project, plannedTasks: [moving, hidden, target] };
  const key = ["tasks", project.id];
  queryClient.setQueryData(key, complete);
  render(
    <BacklogListView
      project={{ ...project, plannedTasks: [moving, target] }}
    />,
    { wrapper: Providers },
  );

  fireEvent.keyDown(document.body, { key: "j", code: "KeyJ" });
  fireEvent.keyDown(document.body, {
    key: "ArrowDown",
    code: "ArrowDown",
    altKey: true,
  });

  const optimistic = useProjectStore.getState().project;
  expect(optimistic?.plannedTasks).toEqual([
    hidden,
    target,
    { ...moving, position: 3 },
  ]);
  expect(queryClient.getQueryData(key)).toEqual(optimistic);
  await waitFor(() =>
    expect(reorder).toHaveBeenCalledExactlyOnceWith({
      projectId: project.id,
      tasks: [{ id: moving.id, position: 3 }],
      expectedTasks: [
        { id: moving.id, position: 0, status: "planned" },
        { id: hidden.id, position: 1, status: "planned" },
        { id: target.id, position: 2, status: "planned" },
      ],
    }),
  );
});

it.each([1, 2])(
  "cancels a queued keyboard sort if %i of its rows leave the original group",
  async (count) => {
    const key = ["tasks", project.id];
    queryClient.setQueryData(key, project);
    let finish!: (board: ProjectWithTasks) => void;
    void queryClient.prefetchQuery({
      queryKey: key,
      queryFn: () =>
        new Promise<ProjectWithTasks>((resolve) => {
          finish = resolve;
        }),
    });
    render(<BacklogListView project={project} />, { wrapper: Providers });
    fireEvent.keyDown(document.body, { key: "j", code: "KeyJ" });
    fireEvent.keyDown(document.body, {
      key: "ArrowDown",
      code: "ArrowDown",
      altKey: true,
    });
    expect(reorder).not.toHaveBeenCalled();
    const refreshed = {
      ...project,
      plannedTasks: project.plannedTasks.slice(0, -count),
      archivedTasks: [
        ...project.archivedTasks,
        ...project.plannedTasks.slice(-count).map((task, index) => ({
          ...task,
          status: "archived",
          position: project.archivedTasks.length + index,
        })),
      ],
    };
    act(() => finish(refreshed));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("tasks:board.reorderFailed"),
    );
    expect(reorder).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(key)).toEqual(refreshed);
  },
);

it("applies two keyboard moves in order after the board refreshes", async () => {
  const key = ["tasks", project.id];
  const full = { ...project, plannedTasks: makeTasks("planned", 3) };
  queryClient.setQueryData(key, full);
  let finish!: (board: ProjectWithTasks) => void;
  void queryClient.prefetchQuery({
    queryKey: key,
    queryFn: () =>
      new Promise<ProjectWithTasks>((resolve) => {
        finish = resolve;
      }),
  });

  render(<BacklogListView project={full} />, { wrapper: Providers });
  fireEvent.keyDown(document.body, { key: "j", code: "KeyJ" });
  for (let i = 0; i < 2; i++) {
    fireEvent.keyDown(document.body, {
      key: "ArrowDown",
      code: "ArrowDown",
      altKey: true,
    });
  }
  expect(reorder).not.toHaveBeenCalled();
  expect(queryClient.getQueryData(key)).toBe(full);
  act(() => finish(full));

  await waitFor(() => expect(reorder).toHaveBeenCalledTimes(2));
  expect(
    useProjectStore.getState().project?.plannedTasks.map((task) => task.id),
  ).toEqual(["planned-1", "planned-2", "planned-0"]);
  expect(queryClient.getQueryData(key)).toEqual(
    useProjectStore.getState().project,
  );
});

function drop(activeId: string, overId: string) {
  act(() =>
    captureDragHandlers.mock.lastCall?.[0].onDragEnd?.({
      active: { id: activeId },
      over: { id: overId },
    } as DragEndEvent),
  );
}

it("rejects an oversized write before mutating a filtered backlog", () => {
  const plannedTasks = makeTasks("planned", 10_001);
  const full = { ...project, plannedTasks };
  const key = ["tasks", project.id];
  queryClient.setQueryData(key, full);
  const first = plannedTasks[0];
  const last = plannedTasks.at(-1)!;
  render(
    <BacklogListView project={{ ...project, plannedTasks: [first, last] }} />,
    { wrapper: Providers },
  );

  // Moving the last task before zero requires rewriting every integer position.
  drop(last.id, first.id);
  expect(toast.error).toHaveBeenCalledWith("tasks:board.reorderFailed");
  expect(queryClient.getQueryData(key)).toBe(full);
  expect(reorder).not.toHaveBeenCalled();
});

it("rolls back a failed backlog drop, keeps newer edits and cancels queued moves", async () => {
  const key = ["tasks", project.id];
  queryClient.setQueryData(key, project);
  reorder.mockRejectedValueOnce(new HttpError(413, "Too many tasks"));
  render(<BacklogListView project={project} />, { wrapper: Providers });

  drop("planned-0", "archived");
  drop("planned-1", "archived");
  const optimistic = queryClient.getQueryData<ProjectWithTasks>(key)!;
  const moved = optimistic.archivedTasks.at(-1)!;
  expect(moved).toMatchObject({
    id: "planned-0",
    status: "archived",
    position: 3,
  });
  queryClient.setQueryData(key, {
    ...optimistic,
    archivedTasks: [...project.archivedTasks, { ...moved, title: "New title" }],
  });

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith("tasks:board.reorderFailed", {
      description: "Too many tasks",
    }),
  );
  expect(reorder).toHaveBeenCalledExactlyOnceWith({
    projectId: project.id,
    tasks: [{ id: moved.id, status: "archived", position: 3 }],
    expectedTasks: [...project.plannedTasks, ...project.archivedTasks].map(
      ({ id, position, status }) => ({ id, position, status }),
    ),
  });
  const restored = useProjectStore.getState().project;
  expect(restored?.plannedTasks).toEqual([
    { ...project.plannedTasks[0], title: "New title" },
    project.plannedTasks[1],
  ]);
  expect(restored?.archivedTasks).toEqual(project.archivedTasks);
  expect(queryClient.getQueryData(key)).toEqual(restored);
});

it("ignores a backlog drop if the board became unavailable during a drag", () => {
  const key = ["tasks", project.id];
  queryClient.setQueryData(key, project);
  const { rerender } = render(<BacklogListView project={project} />, {
    wrapper: Providers,
  });
  rerender(<BacklogListView project={project} disableDragDrop />);
  expect(captureDragHandlers.mock.lastCall?.[0].sensors).toEqual([]);
  drop("planned-0", "archived");
  expect(queryClient.getQueryData(key)).toBe(project);
  expect(useProjectStore.getState().project).toBeUndefined();
  expect(reorder).not.toHaveBeenCalled();
});

it("sends only position changes when reordering around a hidden backlog task", () => {
  const [moving, hidden, target] = makeTasks("planned", 3);
  const current = { ...project, plannedTasks: [moving, hidden, target] };
  const moved = moveBacklogTask(current, moving.id, target.id);
  expect(moved?.tasks).toEqual([{ id: moving.id, position: 3 }]);
  expect(moved?.expectedTasks).toContainEqual({
    id: hidden.id,
    position: 1,
    status: "planned",
  });
  expect(moved?.project.plannedTasks[0]).toBe(hidden);
});

it("rolls back an optimistic backlog status change", () => {
  const task = project.plannedTasks[0];
  const moved = moveBacklogTask(project, task.id, "archived");
  expect(moved?.tasks).toEqual([
    { id: task.id, position: 3, status: "archived" },
  ]);
  expect(
    moved && rollbackBoardReorder(moved.project, project, moved.tasks),
  ).toEqual(project);
});

it.each([null, 2_147_483_646, 2_147_483_647])(
  "can move a backlog task after a legacy position of %s",
  (position) => {
    const [moving, task] = makeTasks("planned", 2);
    const target = { ...task, position };
    const current = { ...project, plannedTasks: [moving, target] };

    const moved = moveBacklogTask(current, moving.id, target.id);
    expect(moved?.tasks).toEqual([
      { id: target.id, position: 0 },
      { id: moving.id, position: 1 },
    ]);
    expect(moved?.project.plannedTasks.map(({ id }) => id)).toEqual([
      target.id,
      moving.id,
    ]);
    expect(
      moved && rollbackBoardReorder(moved.project, current, moved.tasks),
    ).toEqual(current);
  },
);

it("keeps the original order of tied positions when rolling back a backlog move", () => {
  const [moving, task] = makeTasks("planned", 2);
  const tied = { ...task, position: moving.position };
  const current = { ...project, plannedTasks: [moving, tied] };

  const moved = moveBacklogTask(current, moving.id, "archived");
  expect(
    moved && rollbackBoardReorder(moved.project, current, moved.tasks),
  ).toEqual(current);
});

it("keeps a legacy position when an append only needs to write the moved task", () => {
  const moving = project.plannedTasks[0];
  const target = { ...project.archivedTasks[0], position: -1 };
  const current = { ...project, archivedTasks: [target] };

  const moved = moveBacklogTask(current, moving.id, "archived");
  expect(moved?.tasks).toEqual([
    { id: moving.id, position: 0, status: "archived" },
  ]);
  expect(moved?.project.archivedTasks.map((task) => task.position)).toEqual([
    -1, 0,
  ]);
  expect(
    moved && rollbackBoardReorder(moved.project, current, moved.tasks),
  ).toEqual(current);
});

it("restores a negative legacy position after a cross-section move rolls back", () => {
  const moving = project.plannedTasks[0];
  const target = { ...project.archivedTasks[0], position: -2 };
  const current = { ...project, archivedTasks: [target] };

  const moved = moveBacklogTask(current, moving.id, "archived");
  expect(moved?.tasks).toEqual([
    { id: target.id, position: 0 },
    { id: moving.id, position: 1, status: "archived" },
  ]);
  expect(
    moved && rollbackBoardReorder(moved.project, current, moved.tasks),
  ).toEqual(current);
});
