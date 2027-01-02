import { act, cleanup, render } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import type { ReactNode } from "react";
import type { TaskReorder } from "@/fetchers/task/reorder-tasks";
import { sortTasks, type SortField } from "@/lib/sort-tasks";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import { columnIds, testBoard } from "./drag-preview/test-board";
import KanbanBoard from "./index";

const dragEvent = (over: string | null, active = "a") => ({
  active: { id: active },
  over: over ? { id: over } : null,
});
type DragHandler = (event: ReturnType<typeof dragEvent>) => void;

const mocks = vi.hoisted(() => ({
  project: null as unknown,
  dnd: {} as {
    onDragStart: DragHandler;
    onDragOver: DragHandler;
    onDragEnd: DragHandler;
    onDragCancel: () => void;
  },
  reorder: vi.fn(),
  relations: [] as object[],
  setQueryData: vi.fn(),
  invalidateQueries: vi.fn(),
  dropAnimation: undefined as unknown,
  isReordering: false,
  isFetching: false,
  success: undefined as
    | ((
        result: unknown,
        variables: TaskReorder & { previousBoard: ProjectWithTasks },
      ) => void)
    | undefined,
}));
vi.mock("@tanstack/react-query", () => ({
  useIsFetching: () => Number(mocks.isFetching),
  useQueryClient: () => ({
    setQueryData: mocks.setQueryData,
    invalidateQueries: mocks.invalidateQueries,
    getQueryData: () => mocks.project,
    getQueryState: () => undefined,
  }),
  useMutation: ({ onSuccess }: { onSuccess: typeof mocks.success }) => {
    mocks.success = onSuccess;
    return { mutate: mocks.reorder, isPending: mocks.isReordering };
  },
}));
vi.mock("@kaneo/libs", () => ({ client: {} }));
vi.mock("@/hooks/queries/task-relation/use-get-project-task-relations", () => ({
  default: () => ({ data: mocks.relations }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({ preloadRoute: () => Promise.resolve() }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { sort?: string }) =>
      options?.sort ? `${key}:${options.sort}` : key,
  }),
}));
vi.mock("@/store/background", () => ({
  useBackgroundStore: () => ({ setBackground: vi.fn() }),
}));
vi.mock("@/hooks/use-project-background", () => ({
  useProjectBackground: () => null,
}));
vi.mock("../bulk-selection/bulk-toolbar", () => ({ default: () => null }));
vi.mock("./column", async () => {
  const { useContext } = await import("react");
  const { BlockedTasksContext } = await import("./blocked-tasks-context");
  const Column = ({
    column,
    sortHint,
  }: {
    column: { id: string; tasks: { id: string }[] };
    sortHint?: string;
  }) => (
    <div
      data-blocked={[...useContext(BlockedTasksContext)].join(",")}
      data-testid={`column-${column.id}`}
      data-task-ids={column.tasks.map((task) => task.id).join(",")}
      data-sort-hint={sortHint}
    />
  );
  return { default: Column };
});
vi.mock("./task-card/task-card-content", () => ({ default: () => null }));
vi.mock("@dnd-kit/core", () => ({
  DndContext: (props: typeof mocks.dnd & { children: ReactNode }) => {
    mocks.dnd = props;
    return props.children;
  },
  DragOverlay: ({ dropAnimation }: { dropAnimation: unknown }) => {
    mocks.dropAnimation = dropAnimation;
    return null;
  },
  MouseSensor: {},
  TouchSensor: {},
  closestCorners: {},
  useSensor: vi.fn(),
  useSensors: vi.fn(),
  defaultDropAnimationSideEffects: vi.fn(),
}));

function hover(id: string | null) {
  act(() => mocks.dnd.onDragOver(dragEvent(id)));
}

function startDrag(over?: string) {
  act(() => mocks.dnd.onDragStart(dragEvent(null)));
  if (over) hover(over);
}

function drop(over: string | null, active = "a") {
  act(() => mocks.dnd.onDragEnd(dragEvent(over, active)));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isReordering = false;
  mocks.isFetching = false;
  mocks.dropAnimation = undefined;
  mocks.relations = [];
});
afterEach(cleanup);

it("moves visible tasks past a legacy maximum and sends one canonical ordering mutation", () => {
  const columns = [
    {
      id: "todo",
      slug: "todo",
      tasks: [
        { id: "a", status: "todo", position: 0 },
        { id: "hidden", status: "todo", position: 1 },
        { id: "b", status: "todo", position: 2_147_483_647 },
      ],
    },
  ];
  const canonical = {
    id: "p",
    columns,
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  mocks.project = canonical;
  const filtered = (board: ProjectWithTasks) => ({
    ...board,
    columns: [
      {
        ...board.columns[0],
        tasks: board.columns[0].tasks.filter((task) => task.id !== "hidden"),
      },
    ],
  });
  const view = render(<KanbanBoard project={filtered(canonical)} />);
  startDrag();
  drop("b");
  expect(shownIds(view, "todo")).toBe("b,a");
  const updated = mocks.setQueryData.mock.calls[0][1] as ProjectWithTasks;
  expect(columnIds(updated)).toEqual(["hidden,b,a"]);
  view.rerender(<KanbanBoard project={filtered(updated)} />);
  expect(shownIds(view, "todo")).toBe("b,a");
  expect(mocks.reorder).toHaveBeenCalledOnce();
  expect(mocks.reorder.mock.calls[0][0]).toMatchObject({
    expectedTasks: columns[0].tasks,
    tasks: [
      { id: "hidden", position: 0 },
      { id: "b", position: 1 },
      { id: "a", position: 2 },
    ],
  });
  mocks.success?.(null, mocks.reorder.mock.calls[0]?.[0]);
  expect(mocks.invalidateQueries).not.toHaveBeenCalledWith({
    queryKey: ["assigned-tasks"],
  });
  expect(mocks.invalidateQueries).not.toHaveBeenCalledWith({
    queryKey: ["workspace-activity"],
  });
  expect(mocks.invalidateQueries).not.toHaveBeenCalledWith({
    queryKey: ["projects"],
  });
});

it("queues a second task move through the first save and refresh", () => {
  const canonical = testBoard();
  canonical.columns[1].tasks.pop();
  mocks.project = canonical;
  const view = render(<KanbanBoard project={canonical} />);
  drop("c");
  expect(mocks.reorder).toHaveBeenCalledOnce();

  const afterFirst = mocks.setQueryData.mock.calls[0][1];
  mocks.project = afterFirst;
  mocks.isReordering = true;
  view.rerender(<KanbanBoard project={afterFirst} />);
  drop("c", "b");
  expect(mocks.reorder).toHaveBeenCalledOnce();
  expect(shownIds(view, "doing")).toBe("c,b,a");

  mocks.isReordering = false;
  mocks.isFetching = true;
  act(() => mocks.reorder.mock.calls[0][1].onSettled());
  view.rerender(<KanbanBoard project={afterFirst} />);
  expect(mocks.reorder).toHaveBeenCalledOnce();

  mocks.isFetching = false;
  view.rerender(<KanbanBoard project={afterFirst} />);
  expect(mocks.reorder).toHaveBeenCalledTimes(2);
  const request = mocks.reorder.mock.calls[1][0];
  expect(request.previousBoard).toBe(afterFirst);
  expect(request.tasks).toContainEqual(
    expect.objectContaining({ id: "b", status: "doing" }),
  );
  expect(request.expectedTasks).toEqual(
    afterFirst.columns.flatMap((column: ProjectWithTasks["columns"][number]) =>
      column.tasks.map(({ id, position, status }) => ({
        id,
        position,
        status,
      })),
    ),
  );
});

function crossColumnBoard() {
  return {
    id: "p",
    columns: [
      {
        id: "todo",
        slug: "todo",
        tasks: [{ id: "a", status: "todo", position: 0, priority: "low" }],
      },
      {
        id: "doing",
        slug: "doing",
        tasks: [
          { id: "c", status: "doing", position: 0, priority: "high" },
          { id: "d", status: "doing", position: 1, priority: "medium" },
        ],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
}

function shownIds(view: ReturnType<typeof render>, columnId: string) {
  return view.getByTestId(`column-${columnId}`).getAttribute("data-task-ids");
}

function savedIds(columnIndex: number) {
  return mocks.setQueryData.mock.calls[0][1].columns[columnIndex].tasks.map(
    (task: { id: string }) => task.id,
  );
}

function projectedBoard(
  source: ProjectWithTasks,
  projectTasks: (tasks: Task[]) => Task[],
  automaticSort?: SortField,
) {
  return (
    <KanbanBoard
      project={{
        ...source,
        columns: source.columns.map((column) => ({
          ...column,
          tasks: projectTasks(column.tasks),
        })),
      }}
      completeProject={source}
      projectTasks={projectTasks}
      automaticSort={automaticSort}
    />
  );
}

it("applies the status filter to an optimistic cross-column drop", () => {
  const project = crossColumnBoard();
  mocks.project = project;
  const projectTasks = (tasks: Task[]) =>
    tasks.filter((task) => task.status === "todo");
  const view = render(projectedBoard(project, projectTasks));

  startDrag();
  drop("doing");
  expect(mocks.reorder).toHaveBeenCalledOnce();
  expect(shownIds(view, "todo")).toBe("");
  expect(shownIds(view, "doing")).toBe("");

  const updated = mocks.setQueryData.mock.calls[0][1] as ProjectWithTasks;
  view.rerender(projectedBoard(updated, projectTasks));
  expect(shownIds(view, "doing")).toBe("");
  mocks.success?.(null, mocks.reorder.mock.calls[0]?.[0]);
  expect(mocks.invalidateQueries).toHaveBeenCalledWith({
    queryKey: ["assigned-tasks"],
  });
  expect(mocks.invalidateQueries).toHaveBeenCalledWith({
    queryKey: ["workspace-activity"],
  });
  expect(mocks.invalidateQueries).toHaveBeenCalledWith({
    queryKey: ["projects"],
  });
});

it("hints at the active sort, appends in storage and shows the sorted drop", () => {
  const project = crossColumnBoard();
  project.columns[0].tasks[0].number = 2;
  project.columns[1].tasks[0].number = 3;
  project.columns[1].tasks[1].number = 1;
  const projectTasks = (tasks: Task[]) =>
    sortTasks(tasks, { field: "number", direction: "asc" });
  mocks.project = project;
  const view = render(projectedBoard(project, projectTasks, "number"));
  startDrag("c");
  expect(shownIds(view, "doing")).toBe("d,c");
  expect(view.getByTestId("column-doing")).toHaveAttribute(
    "data-sort-hint",
    "tasks:kanban.automaticallySortedHint:tasks:sort.fields.number",
  );
  expect(view.getByTestId("column-todo")).not.toHaveAttribute("data-sort-hint");
  hover("todo");
  expect(view.getByTestId("column-todo")).toHaveAttribute("data-sort-hint");
  expect(view.getByTestId("column-doing")).not.toHaveAttribute(
    "data-sort-hint",
  );
  drop("c");
  expect(view.getByTestId("column-todo")).not.toHaveAttribute("data-sort-hint");
  expect(savedIds(1)).toEqual(["c", "d", "a"]);
  expect(mocks.reorder).toHaveBeenCalledOnce();
  expect(shownIds(view, "doing")).toBe("d,a,c");
  view.rerender(
    projectedBoard(mocks.setQueryData.mock.calls[0][1], projectTasks, "number"),
  );
  expect(shownIds(view, "doing")).toBe("d,a,c");
});

it("keeps a queued move sorted through the refresh and commit", () => {
  const project = crossColumnBoard();
  project.columns[0].tasks[0].priority = "medium";
  project.columns[1].tasks[1].priority = "low";
  const projectTasks = (tasks: Task[]) =>
    sortTasks(tasks, { field: "priority", direction: "desc" });
  mocks.project = project;
  mocks.isFetching = true;
  const view = render(projectedBoard(project, projectTasks, "priority"));

  startDrag();
  drop("c");
  expect(mocks.reorder).not.toHaveBeenCalled();
  expect(shownIds(view, "doing")).toBe("c,a,d");

  mocks.isFetching = false;
  view.rerender(projectedBoard(project, projectTasks, "priority"));
  expect(mocks.reorder).toHaveBeenCalledOnce();
  expect(shownIds(view, "doing")).toBe("c,a,d");
});

describe("cross-column dragging", () => {
  it("previews the card in the hovered card's slot and drops it there", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    startDrag("c");
    expect(shownIds(view, "todo")).toBe("");
    expect(shownIds(view, "doing")).toBe("a,c,d");

    drop("a");
    expect(mocks.dropAnimation).toBeNull();
    expect(savedIds(1)).toEqual(["a", "c", "d"]);
    expect(
      mocks.setQueryData.mock.calls[0][1].columns[1].tasks[0].priority,
    ).toBe("low");
    expect(mocks.reorder).toHaveBeenCalledOnce();
    expect(mocks.reorder.mock.calls[0][0].tasks).toContainEqual({
      id: "a",
      position: 0,
      status: "doing",
    });
    expect(shownIds(view, "todo")).toBe("");
    expect(shownIds(view, "doing")).toBe("a,c,d");

    const updated = mocks.setQueryData.mock.calls[0][1] as ProjectWithTasks;
    view.rerender(<KanbanBoard project={updated} />);
    expect(shownIds(view, "doing")).toBe("a,c,d");
  });

  it("follows a last drop into an empty third column after previewing a card", () => {
    const project = testBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);
    startDrag("b");
    expect(shownIds(view, "todo")).toBe("a,b");
    hover("d");
    expect(shownIds(view, "doing")).toBe("c,a,d");
    drop("done");
    expect(columnIds(mocks.setQueryData.mock.calls[0][1])).toEqual([
      "b",
      "c,d",
      "a",
    ]);
    expect(mocks.reorder.mock.calls[0][0].tasks).toEqual([
      { id: "a", status: "done", position: 0 },
    ]);
  });

  it("applies a final sortable hover inside the destination column", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);
    startDrag("c");
    drop("d");
    expect(savedIds(1)).toEqual(["c", "d", "a"]);
    expect(shownIds(view, "doing")).toBe("c,d,a");
  });

  it("restores the board and discards dependent drops on a failed save", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    startDrag("c");
    drop("a");
    expect(shownIds(view, "doing")).toBe("a,c,d");
    drop("c", "d");
    expect(shownIds(view, "doing")).toBe("a,d,c");
    expect(mocks.reorder).toHaveBeenCalledOnce();

    act(() => mocks.reorder.mock.calls[0][1].onSettled(undefined, new Error()));
    expect(mocks.reorder).toHaveBeenCalledOnce();
    expect(shownIds(view, "todo")).toBe("a");
    expect(shownIds(view, "doing")).toBe("c,d");
  });

  it("leaves the board unchanged when the card returns to its column", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    startDrag("c");
    hover("todo");
    expect(shownIds(view, "todo")).toBe("a");
    expect(shownIds(view, "doing")).toBe("c,d");

    drop("a");
    expect(mocks.setQueryData).not.toHaveBeenCalled();
    expect(mocks.reorder).not.toHaveBeenCalled();
  });

  it("restores the board when the drag is cancelled", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    startDrag("c");
    act(() => mocks.dnd.onDragCancel());
    expect(shownIds(view, "todo")).toBe("a");
    expect(shownIds(view, "doing")).toBe("c,d");
    expect(mocks.reorder).not.toHaveBeenCalled();
  });

  it("cancels a previewed move released outside every column", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    startDrag("c");
    hover(null);
    expect(shownIds(view, "todo")).toBe("a");
    expect(shownIds(view, "doing")).toBe("c,d");

    drop(null);
    expect(mocks.reorder).not.toHaveBeenCalled();
  });

  it("clears the preview and rejects a valid drop when dragging is disabled mid-drag", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    startDrag("c");
    expect(shownIds(view, "doing")).toBe("a,c,d");

    view.rerender(<KanbanBoard project={project} disableDragDrop />);
    hover("c");
    expect(shownIds(view, "todo")).toBe("a");
    expect(shownIds(view, "doing")).toBe("c,d");

    drop("c");
    expect(mocks.reorder).not.toHaveBeenCalled();
    expect(mocks.setQueryData).not.toHaveBeenCalled();
  });

  it("keeps board updates that arrive during a drag", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    startDrag("c");

    const updated = crossColumnBoard();
    updated.columns[1].tasks.push({
      id: "e",
      status: "doing",
      position: 2,
    } as (typeof updated.columns)[number]["tasks"][number]);
    mocks.project = updated;
    view.rerender(<KanbanBoard project={updated} />);
    expect(shownIds(view, "doing")).toBe("a,c,d,e");

    drop("a");
    expect(savedIds(1)).toEqual(["a", "c", "d", "e"]);
  });
});

it("never replays a queued card drop into a replaced same-slug column", () => {
  const original = crossColumnBoard();
  original.columns[0].columnId = "todo-id";
  original.columns[1].columnId = "original";
  mocks.project = original;
  mocks.isFetching = true;
  const view = render(<KanbanBoard project={original} />);
  drop("c");
  const refreshed = structuredClone(original);
  refreshed.columns[1].columnId = "replacement";
  mocks.project = refreshed;
  mocks.isFetching = false;
  view.rerender(<KanbanBoard project={refreshed} />);
  expect(mocks.reorder).not.toHaveBeenCalled();
  expect(mocks.setQueryData).not.toHaveBeenCalled();
});

it("changes only status across columns on workspace boards", () => {
  const project = crossColumnBoard();
  mocks.project = project;
  const onTaskStatusChange = vi.fn();
  render(
    <KanbanBoard
      project={project}
      automaticSort="dueDate"
      onTaskStatusChange={onTaskStatusChange}
    />,
  );
  startDrag();
  drop("a");
  expect(onTaskStatusChange).not.toHaveBeenCalled();
  startDrag("c");
  drop("c");
  expect(onTaskStatusChange).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ id: "a" }),
    expect.objectContaining({ slug: "doing" }),
  );
  expect(mocks.reorder).not.toHaveBeenCalled();
  expect(mocks.setQueryData).not.toHaveBeenCalled();
});

it("keeps a task blocked when a filter hides its blocker", () => {
  const complete = testBoard();
  const filtered = {
    ...complete,
    columns: complete.columns.filter((column) => column.id === "todo"),
  };
  mocks.relations = [
    { sourceTaskId: "c", targetTaskId: "a", relationType: "blocks" },
  ];
  const view = render(
    <KanbanBoard project={filtered} completeProject={complete} />,
  );

  expect(view.getByTestId("column-todo").dataset.blocked).toBe("a");
});
