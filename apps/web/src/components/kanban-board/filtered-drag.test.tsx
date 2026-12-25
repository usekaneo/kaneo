import { act, cleanup, fireEvent, render } from "@testing-library/react";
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
import { sortTasks, type SortConfig } from "@/lib/sort-tasks";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import KanbanBoard from "./index";

const mocks = vi.hoisted(() => ({
  project: null as unknown,
  reorder: vi.fn(),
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
vi.mock("./column", () => ({
  default: ({
    column,
    sortHint,
  }: {
    column: { id: string; tasks: { id: string }[] };
    sortHint?: string;
  }) => (
    <div
      data-testid={`column-${column.id}`}
      data-task-ids={column.tasks.map((task) => task.id).join(",")}
      data-sort-hint={sortHint}
    />
  ),
}));
vi.mock("./task-card/task-card-content", () => ({ default: () => null }));
vi.mock("@dnd-kit/core", () => ({
  DndContext: ({
    children,
    onDragStart,
    onDragOver,
    onDragEnd,
    onDragCancel,
  }: {
    children: ReactNode;
    onDragStart: (event: unknown) => void;
    onDragOver: (event: unknown) => void;
    onDragEnd: (event: unknown) => void;
    onDragCancel: () => void;
  }) => {
    const hover = (overId: string) => () =>
      onDragOver({ active: { id: "a" }, over: { id: overId } });
    const drop = (overId: string) => () =>
      onDragEnd({ active: { id: "a" }, over: { id: overId } });
    return (
      <>
        {children}
        <button onClick={() => onDragStart({ active: { id: "a" } })}>
          start
        </button>
        <button onClick={hover("c")}>over-c</button>
        <button onClick={hover("todo")}>over-todo</button>
        <button onClick={() => onDragOver({ active: { id: "a" }, over: null })}>
          over-none
        </button>
        <button onClick={drop("b")}>drop</button>
        <button onClick={drop("a")}>drop-on-card</button>
        <button onClick={drop("c")}>drop-c</button>
        <button onClick={drop("doing")}>drop-doing</button>
        <button
          onClick={() => onDragEnd({ active: { id: "b" }, over: { id: "c" } })}
        >
          drop-b-on-c
        </button>
        <button onClick={() => onDragEnd({ active: { id: "a" }, over: null })}>
          drop-gap
        </button>
        <button onClick={() => onDragCancel()}>cancel</button>
      </>
    );
  },
  DragOverlay: ({ dropAnimation }: { dropAnimation: unknown }) => {
    mocks.dropAnimation = dropAnimation;
    return null;
  },
  MouseSensor: {},
  TouchSensor: {},
  KeyboardSensor: {},
  closestCorners: {},
  pointerWithin: {},
  useSensor: vi.fn(),
  useSensors: vi.fn(),
  defaultDropAnimationSideEffects: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isReordering = false;
  mocks.isFetching = false;
  mocks.dropAnimation = undefined;
});
afterEach(cleanup);
describe("filtered board dragging", () => {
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
    const filtered = {
      ...canonical,
      columns: [
        {
          ...columns[0],
          tasks: columns[0].tasks.filter((task) => task.id !== "hidden"),
        },
      ],
    } as unknown as ProjectWithTasks;
    const view = render(<KanbanBoard project={filtered} />);
    fireEvent.click(view.getByText("drop"));
    expect(view.getByTestId("column-todo")).toHaveAttribute(
      "data-task-ids",
      "b,a",
    );
    expect(
      mocks.setQueryData.mock.calls[0][1].columns[0].tasks.map(
        (task: { id: string }) => task.id,
      ),
    ).toEqual(["hidden", "b", "a"]);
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
    view.unmount();
  });
});

it("rejects an in-flight Kanban drop after a failed refresh disables dragging", () => {
  const canonical = {
    id: "p",
    columns: [
      {
        id: "todo",
        slug: "todo",
        tasks: [
          { id: "a", status: "todo", position: 0 },
          { id: "b", status: "todo", position: 1 },
        ],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  mocks.project = canonical;
  const view = render(<KanbanBoard project={canonical} />);
  fireEvent.click(view.getByText("start"));
  view.rerender(<KanbanBoard project={canonical} disableDragDrop />);
  fireEvent.click(view.getByText("drop"));
  expect(mocks.reorder).not.toHaveBeenCalled();
  expect(mocks.setQueryData).not.toHaveBeenCalled();
});

it("queues a second task move through the first save and refresh", () => {
  const canonical = {
    id: "p",
    columns: [
      {
        id: "todo",
        slug: "todo",
        tasks: [
          { id: "a", status: "todo", position: 0 },
          { id: "b", status: "todo", position: 1 },
        ],
      },
      {
        id: "doing",
        slug: "doing",
        tasks: [{ id: "c", status: "doing", position: 0 }],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  mocks.project = canonical;
  const view = render(<KanbanBoard project={canonical} />);
  fireEvent.click(view.getByText("drop-c"));
  expect(mocks.reorder).toHaveBeenCalledOnce();

  const afterFirst = mocks.setQueryData.mock.calls[0][1];
  mocks.project = afterFirst;
  mocks.isReordering = true;
  view.rerender(<KanbanBoard project={afterFirst} />);
  fireEvent.click(view.getByText("drop-b-on-c"));
  expect(mocks.reorder).toHaveBeenCalledOnce();
  expect(view.getByTestId("column-doing")).toHaveAttribute(
    "data-task-ids",
    "c,b,a",
  );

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

it("refreshes personal work after a cross-column status change", () => {
  const project = {
    id: "p",
    columns: [
      {
        id: "todo",
        slug: "todo",
        tasks: [{ id: "a", status: "todo", position: 0 }],
      },
      {
        id: "done",
        slug: "done",
        tasks: [{ id: "b", status: "done", position: 0 }],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  mocks.project = project;
  const view = render(<KanbanBoard project={project} />);
  fireEvent.click(view.getByText("drop"));
  expect(mocks.reorder).toHaveBeenCalledOnce();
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

it("applies the status filter to an optimistic cross-column drop", () => {
  const project = crossColumnBoard();
  mocks.project = project;
  const projectTasks = (tasks: Task[]) =>
    tasks.filter((task) => task.status === "todo");
  const filtered = {
    ...project,
    columns: project.columns.map((column) => ({
      ...column,
      tasks: projectTasks(column.tasks),
    })),
  };
  const view = render(
    <KanbanBoard
      project={filtered}
      completeProject={project}
      projectTasks={projectTasks}
    />,
  );

  fireEvent.click(view.getByText("start"));
  fireEvent.click(view.getByText("drop-doing"));
  expect(mocks.reorder).toHaveBeenCalledOnce();
  expect(shownIds(view, "todo")).toBe("");
  expect(shownIds(view, "doing")).toBe("");

  const updated = mocks.setQueryData.mock.calls[0][1] as ProjectWithTasks;
  const filteredUpdated = {
    ...updated,
    columns: updated.columns.map((column) => ({
      ...column,
      tasks: projectTasks(column.tasks),
    })),
  };
  view.rerender(
    <KanbanBoard
      project={filteredUpdated}
      completeProject={updated}
      projectTasks={projectTasks}
    />,
  );
  expect(shownIds(view, "doing")).toBe("");
});

it.each([
  { field: "number", direction: "asc", expected: "c,a,d" },
  { field: "number", direction: "desc", expected: "d,a,c" },
  { field: "priority", direction: "asc", expected: "d,a,c" },
  { field: "priority", direction: "desc", expected: "c,a,d" },
] satisfies (SortConfig & { expected: string })[])(
  "keeps the optimistic drop in $field $direction order",
  (sort) => {
    const project = crossColumnBoard();
    project.columns[0].tasks[0].number = 2;
    project.columns[0].tasks[0].priority = "medium";
    project.columns[1].tasks[0].number = 1;
    project.columns[1].tasks[1].number = 3;
    project.columns[1].tasks[1].priority = "low";
    const projectTasks = (tasks: Task[]) => sortTasks(tasks, sort);
    const sorted = {
      ...project,
      columns: project.columns.map((column) => ({
        ...column,
        tasks: projectTasks(column.tasks),
      })),
    };
    mocks.project = project;
    const view = render(
      <KanbanBoard
        project={sorted}
        completeProject={project}
        projectTasks={projectTasks}
        automaticSort={sort.field}
      />,
    );

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("drop-c"));
    const updated = mocks.setQueryData.mock.calls[0][1] as ProjectWithTasks;
    expect(shownIds(view, "doing")).toBe(sort.expected);

    const sortedUpdated = {
      ...updated,
      columns: updated.columns.map((column) => ({
        ...column,
        tasks: projectTasks(column.tasks),
      })),
    };
    view.rerender(
      <KanbanBoard
        project={sortedUpdated}
        completeProject={updated}
        projectTasks={projectTasks}
        automaticSort={sort.field}
      />,
    );
    expect(shownIds(view, "doing")).toBe(sort.expected);
  },
);

it("keeps a queued move sorted through the refresh and commit", () => {
  const project = crossColumnBoard();
  project.columns[0].tasks[0].priority = "medium";
  project.columns[1].tasks[1].priority = "low";
  const projectTasks = (tasks: Task[]) =>
    sortTasks(tasks, { field: "priority", direction: "desc" });
  const props = {
    project,
    completeProject: project,
    projectTasks,
    automaticSort: "priority" as const,
  };
  mocks.project = project;
  mocks.isFetching = true;
  const view = render(<KanbanBoard {...props} />);

  fireEvent.click(view.getByText("start"));
  fireEvent.click(view.getByText("drop-c"));
  expect(mocks.reorder).not.toHaveBeenCalled();
  expect(shownIds(view, "doing")).toBe("c,a,d");

  mocks.isFetching = false;
  view.rerender(<KanbanBoard {...props} />);
  expect(mocks.reorder).toHaveBeenCalledOnce();
  expect(shownIds(view, "doing")).toBe("c,a,d");
});

describe("cross-column dragging", () => {
  it("previews the card in the hovered card's slot and drops it there", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("over-c"));
    expect(shownIds(view, "todo")).toBe("");
    expect(shownIds(view, "doing")).toBe("a,c,d");

    fireEvent.click(view.getByText("drop-on-card"));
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

  it("keeps the new order visible while a same-column move reaches the board", () => {
    const project = {
      id: "p",
      columns: [
        {
          id: "todo",
          slug: "todo",
          tasks: [
            { id: "a", status: "todo", position: 0 },
            { id: "b", status: "todo", position: 1 },
          ],
        },
      ],
      plannedTasks: [],
      archivedTasks: [],
    } as unknown as ProjectWithTasks;
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("drop"));

    expect(shownIds(view, "todo")).toBe("b,a");

    const updated = mocks.setQueryData.mock.calls[0][1] as ProjectWithTasks;
    view.rerender(<KanbanBoard project={updated} />);
    expect(shownIds(view, "todo")).toBe("b,a");
  });

  it("applies a final sortable hover inside the destination column", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("over-c"));
    fireEvent.click(view.getByText("drop-c"));
    expect(savedIds(1)).toEqual(["c", "a", "d"]);
    expect(shownIds(view, "doing")).toBe("c,a,d");
  });

  it("restores the original board when saving fails", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("over-c"));
    fireEvent.click(view.getByText("drop-on-card"));
    expect(shownIds(view, "doing")).toBe("a,c,d");

    act(() => mocks.reorder.mock.calls[0][1].onSettled(undefined, new Error()));
    expect(shownIds(view, "todo")).toBe("a");
    expect(shownIds(view, "doing")).toBe("c,d");
  });

  it("leaves the board unchanged when the card returns to its column", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("over-c"));
    fireEvent.click(view.getByText("over-todo"));
    expect(shownIds(view, "todo")).toBe("a");
    expect(shownIds(view, "doing")).toBe("c,d");

    fireEvent.click(view.getByText("drop-on-card"));
    expect(mocks.setQueryData).not.toHaveBeenCalled();
    expect(mocks.reorder).not.toHaveBeenCalled();
  });

  it("restores the board when the drag is cancelled", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("over-c"));
    fireEvent.click(view.getByText("cancel"));
    expect(shownIds(view, "todo")).toBe("a");
    expect(shownIds(view, "doing")).toBe("c,d");
    expect(mocks.reorder).not.toHaveBeenCalled();
  });

  it("cancels a previewed move released outside every column", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("over-c"));
    fireEvent.click(view.getByText("over-none"));
    expect(shownIds(view, "todo")).toBe("a");
    expect(shownIds(view, "doing")).toBe("c,d");

    fireEvent.click(view.getByText("drop-gap"));
    expect(mocks.reorder).not.toHaveBeenCalled();
  });

  it("ignores a release outside every column without a preview", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("drop-gap"));
    expect(mocks.reorder).not.toHaveBeenCalled();
  });

  it("drops the preview once dragging is disabled mid-drag", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("over-c"));
    expect(shownIds(view, "doing")).toBe("a,c,d");

    view.rerender(<KanbanBoard project={project} disableDragDrop />);
    fireEvent.click(view.getByText("over-c"));
    expect(shownIds(view, "todo")).toBe("a");
    expect(shownIds(view, "doing")).toBe("c,d");

    fireEvent.click(view.getByText("drop-gap"));
    expect(mocks.reorder).not.toHaveBeenCalled();
  });

  it("keeps board updates that arrive during a drag", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(<KanbanBoard project={project} />);

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("over-c"));

    const updated = crossColumnBoard();
    updated.columns[1].tasks.push({
      id: "e",
      status: "doing",
      position: 2,
    } as (typeof updated.columns)[number]["tasks"][number]);
    mocks.project = updated;
    view.rerender(<KanbanBoard project={updated} />);
    expect(shownIds(view, "doing")).toBe("a,c,d,e");

    fireEvent.click(view.getByText("drop-on-card"));
    expect(savedIds(1)).toEqual(["a", "c", "d", "e"]);
  });
});

describe.each([
  ["number", "tasks:sort.fields.number"],
  ["priority", "tasks:sort.fields.priority"],
] as const)("boards sorted by %s", (sortField, sortLabel) => {
  it("hints at the sort and appends the dropped card", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const view = render(
      <KanbanBoard project={project} automaticSort={sortField} />,
    );

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("over-c"));
    expect(shownIds(view, "doing")).toBe("c,d");
    expect(view.getByTestId("column-doing")).toHaveAttribute(
      "data-sort-hint",
      `tasks:kanban.automaticallySortedHint:${sortLabel}`,
    );
    expect(view.getByTestId("column-todo")).not.toHaveAttribute(
      "data-sort-hint",
    );

    fireEvent.click(view.getByText("over-todo"));
    expect(view.getByTestId("column-todo")).toHaveAttribute(
      "data-sort-hint",
      `tasks:kanban.automaticallySortedHint:${sortLabel}`,
    );
    expect(view.getByTestId("column-doing")).not.toHaveAttribute(
      "data-sort-hint",
    );

    fireEvent.click(view.getByText("drop-c"));
    expect(savedIds(1)).toEqual(["c", "d", "a"]);
    expect(mocks.reorder).toHaveBeenCalledOnce();
    expect(view.getByTestId("column-doing")).not.toHaveAttribute(
      "data-sort-hint",
    );
  });
});

it("never replays a queued card drop into a replaced same-slug column", () => {
  const original = crossColumnBoard();
  original.columns[0].columnId = "todo-id";
  original.columns[1].columnId = "original";
  mocks.project = original;
  mocks.isFetching = true;
  const view = render(<KanbanBoard project={original} />);
  fireEvent.click(view.getByText("drop-c"));
  const refreshed = structuredClone(original);
  refreshed.columns[1].columnId = "replacement";
  mocks.project = refreshed;
  mocks.isFetching = false;
  view.rerender(<KanbanBoard project={refreshed} />);
  expect(mocks.reorder).not.toHaveBeenCalled();
  expect(mocks.setQueryData).not.toHaveBeenCalled();
});

describe("status-only boards", () => {
  it("changes the status when a card is dropped on a card in another column", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const onTaskStatusChange = vi.fn();
    const view = render(
      <KanbanBoard
        project={project}
        automaticSort="dueDate"
        onTaskStatusChange={onTaskStatusChange}
      />,
    );

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("over-c"));
    fireEvent.click(view.getByText("drop-c"));

    expect(onTaskStatusChange).toHaveBeenCalledWith(
      expect.objectContaining({ id: "a" }),
      expect.objectContaining({ slug: "doing" }),
    );
    expect(mocks.reorder).not.toHaveBeenCalled();
    expect(mocks.setQueryData).not.toHaveBeenCalled();
  });

  it("ignores drops that stay in the same column", () => {
    const project = crossColumnBoard();
    mocks.project = project;
    const onTaskStatusChange = vi.fn();
    const view = render(
      <KanbanBoard
        project={project}
        automaticSort="dueDate"
        onTaskStatusChange={onTaskStatusChange}
      />,
    );

    fireEvent.click(view.getByText("start"));
    fireEvent.click(view.getByText("drop-on-card"));

    expect(onTaskStatusChange).not.toHaveBeenCalled();
    expect(mocks.reorder).not.toHaveBeenCalled();
  });
});
