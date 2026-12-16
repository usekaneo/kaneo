import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { DragEndEvent } from "@dnd-kit/core";
import type { ProjectWithTasks } from "@/types/project";
import { writeExpandedRows } from "@/lib/expanded-rows-storage";
import useBulkSelectionStore from "@/store/bulk-selection";
import ListView from "./index";

const queryClient = new QueryClient();

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
const m = vi.hoisted(() => ({
  props: {} as {
    sensors?: unknown[];
    onDragEnd?: (event: DragEndEvent) => void;
  },
  archive: {} as {
    onClose?: () => void;
    onConfirm?: () => void;
    disabled?: boolean;
    taskCount?: number;
  },
  mutate: vi.fn(),
  reorder: vi.fn(),
  relations: { data: [] as unknown[], isLoading: false, isError: false },
  relationsProjectId: undefined as string | undefined,
  refetchRelations: vi.fn(),
}));
vi.mock("@dnd-kit/core", async (original) => ({
  ...(await original<typeof import("@dnd-kit/core")>()),
  DndContext: (props: typeof m.props & { children: React.ReactNode }) => {
    m.props = props;
    return props.children;
  },
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({ preloadRoute: () => Promise.resolve() }),
}));
vi.mock("@/hooks/mutations/task/use-bulk-archive-tasks", () => ({
  useBulkArchiveTasks: () => ({ mutateAsync: m.mutate, isPending: false }),
}));
vi.mock("@/fetchers/task/reorder-tasks", () => ({
  default: m.reorder,
}));
vi.mock("@/hooks/queries/task-relation/use-get-project-task-relations", () => ({
  default: (projectId: string) => {
    m.relationsProjectId = projectId;
    return { ...m.relations, refetch: m.refetchRelations };
  },
}));
vi.mock("./task-row", () => ({ default: () => null }));
vi.mock("../bulk-selection/bulk-toolbar", () => ({ default: () => null }));
vi.mock("../shared/modals/create-task-modal", () => ({ default: () => null }));
vi.mock("../shared/modals/archive-tasks-modal", () => ({
  ArchiveTasksModal: (props: typeof m.archive) => {
    m.archive = props;
    return null;
  },
}));
afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.clearAllMocks();
  m.relations = { data: [], isLoading: false, isError: false };
  window.localStorage.clear();
});
it("disables keyboard sensors and rejects drag completion on a partial board", () => {
  const project = {
    id: "p",
    workspaceId: "w",
    columns: [
      {
        id: "todo",
        slug: "todo",
        name: "To do",
        tasks: [
          { id: "a", position: 0 },
          { id: "b", position: 1 },
        ],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  const { rerender } = render(<ListView project={project} />, {
    wrapper: Providers,
  });
  expect(m.props.sensors?.length).toBeGreaterThan(0);
  rerender(<ListView project={project} disableDragDrop />);
  expect(m.props.sensors).toEqual([]);
  act(() =>
    m.props.onDragEnd?.({
      active: { id: "a" },
      over: { id: "b" },
    } as DragEndEvent),
  );
  expect(m.mutate).not.toHaveBeenCalled();
});

it("queues a filtered drop and keeps deleted rows out of both caches after refresh", async () => {
  const moving = { id: "moving", status: "todo", position: 0 };
  const hidden = {
    id: "hidden",
    status: "todo",
    position: 1,
    title: "Hidden child",
    description: "Keep this text",
    priority: "urgent",
  };
  const target = { id: "target", status: "doing", position: 0 };
  const removed = { id: "removed", status: "todo", position: 2 };
  const columns = [
    {
      id: "todo",
      slug: "todo",
      name: "To do",
      tasks: [moving, hidden, removed],
    },
    { id: "doing", slug: "doing", name: "Doing", tasks: [target] },
  ];
  const completeProject = {
    id: "p",
    workspaceId: "w",
    columns,
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  const shown = {
    ...completeProject,
    columns: [
      {
        ...completeProject.columns[0],
        tasks: [completeProject.columns[0].tasks[0]],
      },
      completeProject.columns[1],
    ],
  };
  const key = ["tasks", "p"];
  queryClient.setQueryData(key, completeProject);
  let finishRefresh!: (project: ProjectWithTasks) => void;
  void queryClient.fetchQuery({
    queryKey: key,
    queryFn: () =>
      new Promise<ProjectWithTasks>((resolve) => {
        finishRefresh = resolve;
      }),
  });
  render(<ListView project={shown} completeProject={completeProject} />, {
    wrapper: Providers,
  });
  act(() =>
    m.props.onDragEnd?.({
      active: { id: "moving" },
      over: { id: "target" },
    } as DragEndEvent),
  );
  expect(m.reorder).not.toHaveBeenCalled();
  expect(queryClient.getQueryData(key)).toBe(completeProject);
  act(() =>
    finishRefresh({
      ...completeProject,
      columns: [
        { ...completeProject.columns[0], tasks: [moving, hidden] },
        completeProject.columns[1],
      ],
    } as ProjectWithTasks),
  );
  await waitFor(() => expect(m.reorder).toHaveBeenCalledOnce());
  const optimistic = queryClient.getQueryData<ProjectWithTasks>(["tasks", "p"]);
  expect(
    optimistic?.columns.map((column: { tasks: unknown[] }) => column.tasks),
  ).toEqual([[hidden], [target, { ...moving, position: 1, status: "doing" }]]);
  await waitFor(() =>
    expect(m.reorder).toHaveBeenCalledExactlyOnceWith({
      projectId: "p",
      tasks: [{ id: "moving", position: 1, status: "doing" }],
      expectedTasks: [moving, hidden, target].map(
        ({ id, status, position }) => ({
          id,
          status,
          position,
        }),
      ),
    }),
  );
  expect(m.mutate).not.toHaveBeenCalled();
});

it("blocks archive-all on partial boards and includes hidden tasks once complete", async () => {
  const column = {
    id: "done",
    columnId: "col-done",
    name: "Done",
    slug: "done",
    isFinal: true,
    tasks: [{ id: "a" }],
  };
  const project = {
    id: "p",
    workspaceId: "w",
    columns: [column],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  const { rerender } = render(<ListView project={project} />, {
    wrapper: Providers,
  });
  fireEvent.click(screen.getByTitle(/archiveAllTooltip/));
  const swapped = {
    ...project,
    columns: [
      {
        ...project.columns[0],
        tasks: [{ ...project.columns[0].tasks[0], id: "swap" }],
      },
    ],
  };
  rerender(<ListView project={project} completeProject={swapped} />);
  expect(m.archive.disabled).toBe(true);
  await act(async () => {
    await m.archive.onConfirm?.();
  });
  expect(m.mutate).not.toHaveBeenCalled();
  const complete = {
    ...project,
    columns: [
      {
        ...project.columns[0],
        tasks: [...project.columns[0].tasks, { id: "b" }],
      },
    ],
  } as unknown as ProjectWithTasks;
  rerender(<ListView project={complete} disableCollectionActions />);
  expect(screen.getByTitle(/archiveAllTooltip/).hasAttribute("disabled")).toBe(
    true,
  );
  expect(m.archive.disabled).toBe(true);
  await act(async () => {
    await m.archive.onConfirm?.();
  });
  expect(m.mutate).not.toHaveBeenCalled();
  rerender(<ListView project={project} completeProject={complete} />);
  expect(m.archive.disabled).toBe(true);
  expect(m.archive.taskCount).toBe(1);
  act(() => m.archive.onClose?.());
  fireEvent.click(screen.getByTitle(/archiveAllTooltip/));
  expect(m.archive.taskCount).toBe(2);
  m.mutate.mockResolvedValueOnce({ success: true, updatedCount: 2 });
  await act(async () => {
    await m.archive.onConfirm?.();
  });
  expect(m.mutate).toHaveBeenCalledExactlyOnceWith({
    taskIds: ["a", "b"],
    expectedColumn: {
      projectId: "p",
      workspaceId: "w",
      columnId: "col-done",
      slug: "done",
      name: "Done",
    },
  });
});

// Without relations every task renders as a top-level row, which reads
// exactly like a project with no subtasks. A failure has to say so, and let
// the viewer try again.
it("says when subtasks could not be loaded, and retries on request", () => {
  m.relations = {
    data: undefined as unknown as unknown[],
    isLoading: false,
    isError: true,
  };
  const project = {
    id: "p",
    workspaceId: "w",
    columns: [{ id: "todo", slug: "todo", name: "To do", tasks: [] }],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;

  render(<ListView project={project} />, { wrapper: Providers });

  const alert = screen.getByRole("alert");
  fireEvent.click(within(alert).getByRole("button"));
  expect(m.refetchRelations).toHaveBeenCalledOnce();
});

it("shows no notice when subtasks load", () => {
  const project = {
    id: "p",
    workspaceId: "w",
    columns: [{ id: "todo", slug: "todo", name: "To do", tasks: [] }],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;

  render(<ListView project={project} />, { wrapper: Providers });

  expect(screen.queryByRole("alert")).toBeNull();
});

// j and k follow this order. Built from the top-level tasks alone, it jumped
// past an expanded parent's subtasks to the next top-level row.
it("orders keyboard navigation by the rows as shown, subtasks included", () => {
  writeExpandedRows("p", { a: true });
  m.relations = {
    data: [{ sourceTaskId: "a", targetTaskId: "c", relationType: "subtask" }],
    isLoading: false,
    isError: false,
  };
  const project = {
    id: "p",
    workspaceId: "w",
    columns: [
      {
        id: "todo",
        slug: "todo",
        name: "To do",
        tasks: [
          { id: "a", position: 0 },
          { id: "b", position: 1 },
          { id: "c", position: 2 },
        ],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;

  render(<ListView project={project} />, { wrapper: Providers });

  // c follows its parent; its own top-level row is not listed a second time.
  expect(useBulkSelectionStore.getState().availableTaskIds).toEqual([
    "a",
    "c",
    "b",
  ]);
  localStorage.clear();
});

it("keeps collapsed lanes per project after the list view unmounts", () => {
  const makeProject = (id: string) =>
    ({
      id,
      workspaceId: "w",
      columns: [
        { id: "todo", slug: "todo", name: "To do", tasks: [] },
        { id: "done", slug: "done", name: "Done", tasks: [] },
      ],
      plannedTasks: [],
      archivedTasks: [],
    }) as unknown as ProjectWithTasks;
  const lane = (name: string) =>
    screen.getByRole("button", { name: new RegExp(`^${name}`) });

  const { unmount } = render(<ListView project={makeProject("p")} />, {
    wrapper: Providers,
  });
  fireEvent.click(lane("To do"));
  expect(lane("To do")).toHaveAttribute("aria-expanded", "false");
  // Visiting the backlog unmounts the list view.
  unmount();

  render(<ListView project={makeProject("p")} />, { wrapper: Providers });
  expect(lane("To do")).toHaveAttribute("aria-expanded", "false");
  expect(lane("Done")).toHaveAttribute("aria-expanded", "true");
  cleanup();

  render(<ListView project={makeProject("other")} />, { wrapper: Providers });
  expect(lane("To do")).toHaveAttribute("aria-expanded", "true");
});

it("only changes the status on status-only boards", () => {
  const project = {
    id: "workspace-board:w",
    workspaceId: "w",
    columns: [
      {
        id: "todo",
        slug: "todo",
        name: "To do",
        tasks: [{ id: "a", status: "todo", projectId: "p", position: 0 }],
      },
      {
        id: "doing",
        slug: "doing",
        name: "Doing",
        tasks: [{ id: "b", status: "doing", projectId: "q", position: 0 }],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  const onTaskStatusChange = vi.fn();
  render(
    <ListView
      project={project}
      disableTaskCreation
      disableBulkActions
      disableSubtasks
      onTaskStatusChange={onTaskStatusChange}
    />,
    { wrapper: Providers },
  );
  expect(screen.queryByTitle(/listView.addTask/)).toBeNull();
  // The synthetic board id is no project; asking for its relations would 404.
  expect(m.relationsProjectId).toBe("");

  act(() =>
    m.props.onDragEnd?.({
      active: { id: "a" },
      over: { id: "b" },
    } as DragEndEvent),
  );
  expect(onTaskStatusChange).toHaveBeenCalledWith(
    expect.objectContaining({ id: "a" }),
    expect.objectContaining({ slug: "doing" }),
  );

  act(() =>
    m.props.onDragEnd?.({
      active: { id: "a" },
      over: { id: "todo" },
    } as DragEndEvent),
  );
  expect(onTaskStatusChange).toHaveBeenCalledTimes(1);
  expect(m.mutate).not.toHaveBeenCalled();
  expect(m.reorder).not.toHaveBeenCalled();
});
