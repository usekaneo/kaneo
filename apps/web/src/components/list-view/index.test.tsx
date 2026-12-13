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
  bulkOperation: vi.fn(),
  mutate: vi.fn(),
  reorder: vi.fn(),
  setProject: vi.fn(),
  relations: { data: [] as unknown[], isLoading: false, isError: false },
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
vi.mock("@/hooks/mutations/task/use-update-task", () => ({
  useUpdateTask: () => ({ mutate: m.mutate }),
}));
vi.mock("@/fetchers/task/reorder-tasks", () => ({
  default: m.reorder,
}));
vi.mock("@/store/project", () => ({
  default: Object.assign(() => ({ setProject: m.setProject }), {
    getState: () => ({ setProject: m.setProject }),
  }),
}));
vi.mock("@/hooks/queries/task-relation/use-get-project-task-relations", () => ({
  default: () => ({ ...m.relations, refetch: m.refetchRelations }),
}));
vi.mock("./task-row", () => ({ default: () => null }));
vi.mock("../bulk-selection/bulk-toolbar", () => ({ default: () => null }));
vi.mock("../shared/modals/create-task-modal", () => ({ default: () => null }));
vi.mock("@/fetchers/task/bulk-operation", () => ({
  default: m.bulkOperation,
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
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
  expect(m.reorder).not.toHaveBeenCalled();
  expect(m.mutate).not.toHaveBeenCalled();
  expect(m.setProject).not.toHaveBeenCalled();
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
  void queryClient.prefetchQuery({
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
  expect(m.mutate).not.toHaveBeenCalled();
  expect(m.setProject).not.toHaveBeenCalled();
  expect(queryClient.getQueryData(key)).toBe(completeProject);
  const updatedHidden = { ...hidden, title: "Edited during refresh" };
  const updatedTarget = { ...target, position: 4 };
  act(() =>
    finishRefresh({
      ...completeProject,
      columns: [
        { ...completeProject.columns[0], tasks: [moving, updatedHidden] },
        { ...completeProject.columns[1], tasks: [updatedTarget] },
      ],
    } as ProjectWithTasks),
  );
  await waitFor(() =>
    expect(m.reorder).toHaveBeenCalledExactlyOnceWith({
      projectId: "p",
      tasks: [{ id: "moving", position: 5, status: "doing" }],
      expectedTasks: [
        moving,
        { id: hidden.id, status: "todo", position: 1 },
        updatedTarget,
      ],
    }),
  );
  const optimistic = m.setProject.mock.lastCall?.[0];
  expect(
    optimistic.columns.map((column: { tasks: unknown[] }) => column.tasks),
  ).toEqual([
    [updatedHidden],
    [updatedTarget, { ...moving, position: 5, status: "doing" }],
  ]);
  expect(queryClient.getQueryData(key)).toEqual(optimistic);
  expect(m.mutate).not.toHaveBeenCalled();
});

it("blocks partial boards, then archives only the filtered column in one request", async () => {
  const column = {
    id: "done",
    columnId: "col-done",
    name: "Done",
    slug: "done",
    isFinal: true,
    tasks: [{ id: "a", projectId: "p" }],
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
  rerender(<ListView project={swapped} />);
  const stale = screen.getByRole("button", { name: /actions.archive/ });
  expect(stale).toBeDisabled();
  fireEvent.click(stale);
  expect(m.bulkOperation).not.toHaveBeenCalled();
  const complete = {
    ...project,
    columns: [
      {
        ...project.columns[0],
        tasks: [...project.columns[0].tasks, { id: "b", projectId: "p" }],
      },
    ],
  } as unknown as ProjectWithTasks;
  rerender(<ListView project={complete} disableCollectionActions />);
  expect(screen.getByTitle(/archiveAllTooltip/).hasAttribute("disabled")).toBe(
    true,
  );
  const confirm = screen.getByRole("button", { name: /actions.archive/ });
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(m.bulkOperation).not.toHaveBeenCalled();
  expect(m.mutate).not.toHaveBeenCalled();
  expect(m.setProject).not.toHaveBeenCalled();
  const done = complete.columns[0];
  const hidden = { ...done.tasks[0], id: "hidden", isSubtask: true };
  const full = {
    ...complete,
    columns: [{ ...done, tasks: [...done.tasks, hidden] }],
  };
  rerender(<ListView project={complete} completeProject={full} />);
  expect(confirm).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /actions.cancel/ }));
  fireEvent.click(screen.getByTitle(/archiveAllTooltip/));
  const reopened = screen.getByRole("button", { name: /actions.archive/ });
  expect(reopened).toBeEnabled();
  m.bulkOperation.mockResolvedValueOnce({ success: true, updatedCount: 2 });
  fireEvent.click(reopened);
  expect(m.mutate).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(m.bulkOperation).toHaveBeenCalledExactlyOnceWith({
      operation: "updateStatus",
      value: "archived",
      expectedColumn: {
        workspaceId: "w",
        projectId: "p",
        columnId: "col-done",
        name: "Done",
        slug: "done",
      },
      taskIds: ["a", "b"],
    }),
  );
  expect(m.setProject).not.toHaveBeenCalled();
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
