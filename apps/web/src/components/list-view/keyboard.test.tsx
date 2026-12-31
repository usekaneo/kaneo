import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  skipToken,
} from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useRestoreTaskFocus } from "@/components/project/task-view-keys/use-restore-task-focus";
import { writeExpandedRows } from "@/lib/expanded-rows-storage";
import { shortcutRegistry } from "@/lib/shortcuts/registry";
import { ShortcutTestWrapper } from "@/lib/shortcuts/shortcut-test-wrapper";
import useBulkSelectionStore from "@/store/bulk-selection";
import type { ProjectWithTasks } from "@/types/project";
import ListView from ".";

const mocks = vi.hoisted(() => ({ reorder: vi.fn(), scroll: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({ preloadRoute: () => Promise.resolve() }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/queries/task/prefetch-task", () => ({
  prefetchTask: vi.fn(),
}));
vi.mock("@/fetchers/task/reorder-tasks", () => ({
  default: mocks.reorder,
}));
vi.mock("@/hooks/queries/task-relation/use-get-project-task-relations", () => ({
  default: () => ({
    data: [
      {
        sourceTaskId: "parent",
        targetTaskId: "child",
        relationType: "subtask",
      },
    ],
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("./task-row", () => ({
  default: function TaskRow({
    task,
    rowId,
  }: {
    task: { id: string; position: number };
    rowId: string;
  }) {
    useRestoreTaskFocus(task.id, useBulkSelectionStore, rowId);
    return (
      <button
        type="button"
        ref={(node) => {
          if (node && !node.scrollIntoView) node.scrollIntoView = mocks.scroll;
        }}
        data-task-id={task.id}
        data-task-position={task.position}
        data-task-row-id={rowId}
        onFocus={() =>
          useBulkSelectionStore.getState().setFocusedTask(task.id, rowId)
        }
      />
    );
  },
}));
vi.mock("../bulk-selection/bulk-toolbar", () => ({ default: () => null }));
vi.mock("../shared/modals/create-task-modal", () => ({ default: () => null }));
vi.mock("../shared/modals/archive-tasks-modal", () => ({
  ArchiveTasksModal: () => null,
}));

function mount({
  hideSubtasks = false,
  extraTasks = 0,
}: { hideSubtasks?: boolean; extraTasks?: number } = {}) {
  writeExpandedRows("keyboard-project", { parent: true });
  const originalProject = {
    id: "keyboard-project",
    workspaceId: "workspace",
    columns: [
      {
        id: "todo",
        slug: "todo",
        name: "To do",
        tasks: [
          { id: "parent", status: "todo", position: 0 },
          { id: "sibling", status: "todo", position: 1 },
          ...Array.from({ length: extraTasks }, (_, index) => ({
            id: "middle-" + index,
            status: "todo",
            position: index + 2,
          })),
        ],
      },
      {
        id: "doing",
        slug: "doing",
        name: "Doing",
        tasks: [
          {
            id: "child",
            status: "doing",
            position: 0,
            title: "Hidden child",
            description: "Keep the hidden description",
            priority: "high",
            userId: "assigned-user",
          },
          { id: "last", status: "doing", position: 1 },
        ],
      },
    ],
  } as ProjectWithTasks;
  function ListFixture() {
    const { data: project = originalProject } = useQuery<ProjectWithTasks>({
      queryKey: ["tasks", originalProject.id],
      queryFn: skipToken,
    });
    const shown = hideSubtasks
      ? {
          ...project,
          columns: project.columns.map((column) => ({
            ...column,
            tasks: column.tasks.filter((task) => task.id !== "child"),
          })),
        }
      : project;
    return (
      <ListView
        project={shown}
        subtaskSource={project}
        completeProject={project}
      />
    );
  }

  const queryClient = new QueryClient();
  queryClient.setQueryData(["tasks", originalProject.id], originalProject);
  render(
    <QueryClientProvider client={queryClient}>
      <ShortcutTestWrapper>
        <ListFixture />
      </ShortcutTestWrapper>
    </QueryClientProvider>,
  );
  return { originalProject, queryClient };
}
const press = (key: string, code: string, altKey = false) =>
  fireEvent.keyDown(document.body, { key, code, altKey });

afterEach(async () => {
  cleanup();
  // Keyboard moves restore focus on the next frame. Let that callback finish
  // before another fixture mounts rows with the same IDs.
  await new Promise((resolve) => requestAnimationFrame(resolve));
  shortcutRegistry.reset();
  localStorage.clear();
  useBulkSelectionStore.getState().clearFocus();
  useBulkSelectionStore.getState().clearSelection();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

it("visits both child rows but lists the task once for range selection", () => {
  mount();
  expect(useBulkSelectionStore.getState().availableTaskIds).toEqual([
    "parent",
    "child",
    "sibling",
    "last",
  ]);
  const visited: (string | null)[] = [];
  for (let index = 0; index < 6; index++) {
    press("j", "KeyJ");
    visited.push(useBulkSelectionStore.getState().focusedTaskRowId);
  }
  expect(visited).toEqual([
    "parent",
    "parent/child",
    "sibling",
    "child",
    "last",
    "last",
  ]);
});

it("continues from the lower occurrence when a child is focused directly", () => {
  mount();
  const row = document.querySelector<HTMLElement>(
    '[data-task-row-id="child"]',
  )!;
  act(() => row.focus());
  press("j", "KeyJ");
  expect(useBulkSelectionStore.getState().focusedTaskRowId).toBe("last");
  act(() => row.focus());
  press("k", "KeyK");
  expect(useBulkSelectionStore.getState().focusedTaskRowId).toBe("sibling");
});

it("navigates to a child's own row when its parent group is collapsed", () => {
  mount();
  fireEvent.click(screen.getByRole("button", { name: /^To do/ }));
  press("j", "KeyJ");
  expect(useBulkSelectionStore.getState().focusedTaskId).toBe("child");
  press("j", "KeyJ");
  expect(useBulkSelectionStore.getState().focusedTaskId).toBe("last");
  press("t", "KeyT");
  expect(screen.getByRole("button", { name: /^Doing/ })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  expect(screen.getByRole("button", { name: /^To do/ })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});

it("reorders a repeated child within its own status group and retains its occurrence", async () => {
  mount();
  const row = document.querySelector<HTMLElement>(
    '[data-task-row-id="child"]',
  )!;
  act(() => row.focus());
  press("ArrowDown", "ArrowDown", true);
  await waitFor(() =>
    expect(mocks.reorder).toHaveBeenCalledWith(
      expect.objectContaining({ tasks: [{ id: "child", position: 2 }] }),
    ),
  );
  await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  expect(row).toHaveFocus();
});

it("moves a nested-only subtask optimistically and sends only reorder fields", async () => {
  const { originalProject, queryClient } = mount({ hideSubtasks: true });
  const rows = [...document.querySelectorAll("[data-task-row-id]")].map((row) =>
    row.getAttribute("data-task-row-id"),
  );
  expect(rows).toEqual(["parent", "parent/child", "sibling", "last"]);

  press("j", "KeyJ");
  press("j", "KeyJ");
  press("ArrowDown", "ArrowDown", true);

  await waitFor(() =>
    expect(
      document.querySelector('[data-task-row-id="parent/child"]'),
    ).toHaveAttribute("data-task-position", "2"),
  );
  expect(document.querySelector('[data-task-row-id="child"]')).toBeNull();
  const optimistic = queryClient.getQueryData<ProjectWithTasks>([
    "tasks",
    originalProject.id,
  ]);
  expect(optimistic?.columns[1].tasks).toEqual([
    originalProject.columns[1].tasks[1],
    { ...originalProject.columns[1].tasks[0], position: 2 },
  ]);
  await waitFor(() =>
    expect(mocks.reorder).toHaveBeenCalledWith({
      projectId: "keyboard-project",
      tasks: [{ id: "child", position: 2 }],
      expectedTasks: [
        { id: "child", position: 0, status: "doing" },
        { id: "last", position: 1, status: "doing" },
      ],
    }),
  );
});

it("keeps hidden subtasks in the optimistic project after moving a visible row", async () => {
  const { originalProject, queryClient } = mount({ hideSubtasks: true });
  press("j", "KeyJ");
  press("ArrowDown", "ArrowDown", true);
  expect(
    queryClient.getQueryData<ProjectWithTasks>(["tasks", originalProject.id])
      ?.columns[1],
  ).toBe(originalProject.columns[1]);
  expect(
    document.querySelector('[data-task-row-id="parent/child"]'),
  ).toBeVisible();
  await waitFor(() => expect(mocks.reorder).toHaveBeenCalledTimes(1));
});

it("skips nested-only children when moving a top-level row by keyboard", () => {
  const { queryClient, originalProject } = mount({ hideSubtasks: true });
  press("k", "KeyK");
  expect(useBulkSelectionStore.getState().focusedTaskId).toBe("last");
  // This is the only top-level row in Doing. Its hidden sibling is under a parent in To do.
  press("ArrowUp", "ArrowUp", true);
  expect(queryClient.getQueryData(["tasks", originalProject.id])).toBe(
    originalProject,
  );
  expect(mocks.reorder).not.toHaveBeenCalled();
});

function mountLongList(extraTasks = 250) {
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(410);
  return mount({ extraTasks });
}

const renderedRow = (id: string) =>
  document.querySelector<HTMLElement>(`[data-task-row-id="${id}"]`);

it("navigates and selects across unmounted rows, including a repeated child", () => {
  mountLongList();

  const mounted = () => document.querySelectorAll("[data-task-row-id]");
  expect(mounted().length).toBeLessThan(80);
  expect(renderedRow("middle-120")).toBeNull();
  const firstRepeat = renderedRow("parent/child")?.closest("li");
  expect(firstRepeat).toHaveAttribute("aria-posinset", "2");
  expect(firstRepeat).toHaveAttribute("aria-setsize", "253");

  press("k", "KeyK");
  expect(renderedRow("last")).toHaveFocus();
  press("k", "KeyK");
  expect(renderedRow("child")).toHaveFocus();
  press("k", "KeyK");
  expect(renderedRow("middle-249")).toHaveFocus();
  press("k", "KeyK");
  expect(renderedRow("middle-248")).toHaveFocus();
  expect(mounted().length).toBeLessThan(80);

  act(() => {
    const selection = useBulkSelectionStore.getState();
    selection.setSelectionAnchor("child");
    selection.selectRange("last");
  });
  const selected = useBulkSelectionStore.getState().selectedTaskIds;
  expect(selected.size).toBe(253);
  expect(selected.has("middle-120")).toBe(true);
  expect(selected.has("parent")).toBe(false);

  act(() => useBulkSelectionStore.getState().clearSelection());
  press("Escape", "Escape");
  press("j", "KeyJ");
  press("j", "KeyJ");
  expect(renderedRow("parent/child")).toHaveFocus();
  expect(renderedRow("child")).not.toHaveFocus();
});

it("keeps the focused occurrence and its controls mounted while scrolling", () => {
  mountLongList();
  const scroll = screen
    .getByRole("button", { name: /^To do/ })
    .closest(".h-full")!;
  press("j", "KeyJ");
  press("j", "KeyJ");
  expect(renderedRow("parent/child")).toHaveFocus();

  fireEvent.scroll(scroll, { target: { scrollTop: 41 * 125 } });
  expect(renderedRow("middle-125")).toBeInTheDocument();
  expect(renderedRow("middle-12")).toBeNull();
  expect(renderedRow("parent/child")).toHaveFocus();
  press("j", "KeyJ");
  expect(renderedRow("sibling")).toHaveFocus();
  fireEvent.pointerDown(renderedRow("middle-125")!);

  fireEvent.scroll(scroll, { target: { scrollTop: 0 } });
  expect(renderedRow("middle-125")).toBeInTheDocument();
  expect(renderedRow("middle-120")).toBeNull();
  fireEvent.pointerDown(renderedRow("sibling")!);
  expect(renderedRow("middle-125")).toBeNull();
});

it("keeps the scrolled viewport and focus when an incoming task makes the list long", async () => {
  const { queryClient, originalProject } = mountLongList(55);
  const scroll = screen
    .getByRole("button", { name: /^To do/ })
    .closest(".h-full")!;
  fireEvent.scroll(scroll, { target: { scrollTop: 41 * 40 } });
  const focused = renderedRow("middle-44")!;
  act(() => focused.focus());

  const key = ["tasks", originalProject.id];
  const [todo, doing] = originalProject.columns;
  const incoming = { ...todo.tasks[0], id: "incoming", position: 100 };
  act(() =>
    queryClient.setQueryData(key, {
      ...originalProject,
      columns: [{ ...todo, tasks: [...todo.tasks, incoming] }, doing],
    }),
  );
  await waitFor(() => {
    expect(renderedRow("incoming")).toBeInTheDocument();
    expect(renderedRow("middle-25")).toBeNull();
    expect(renderedRow("middle-40")).toBeInTheDocument();
  });
  expect(focused).toHaveFocus();

  act(() => queryClient.setQueryData(key, originalProject));
  await waitFor(() => expect(renderedRow("middle-25")).toBeInTheDocument());
  expect(focused).toHaveFocus();
});

it("restores focus without scrolling after a live move to another section", async () => {
  const { queryClient, originalProject } = mountLongList();
  const previous = renderedRow("sibling")!;
  act(() => previous.focus());

  mocks.scroll.mockClear();
  const [todo, doing] = originalProject.columns;
  const [parent, sibling, ...others] = todo.tasks;
  const moved = { ...sibling, status: "done", position: 0 };
  act(() =>
    queryClient.setQueryData(["tasks", originalProject.id], {
      ...originalProject,
      columns: [
        { ...todo, tasks: [parent, ...others] },
        doing,
        { ...doing, id: "done", slug: "done", name: "Done", tasks: [moved] },
      ],
    }),
  );
  await waitFor(() => expect(previous).not.toBeInTheDocument());
  expect(renderedRow("sibling")).toHaveFocus();
  expect(mocks.scroll).not.toHaveBeenCalled();
  press("k", "KeyK");
  expect(mocks.scroll).toHaveBeenCalled();
});

it("keeps the window anchored to its section when the first row moves to the end", async () => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return new DOMRect(0, Number.parseFloat(this.style.top) || 0, 500, 41);
    },
  );
  mountLongList();
  press("j", "KeyJ");
  const parent = renderedRow("parent")!;
  const positions: Array<string | null> = [];
  parent.scrollIntoView = () =>
    positions.push(parent.closest("li")!.getAttribute("aria-posinset"));
  fireEvent.keyDown(parent, {
    key: "ArrowDown",
    code: "ArrowDown",
    altKey: true,
    shiftKey: true,
  });
  await waitFor(() =>
    expect(parent.closest("li")).toHaveAttribute("aria-posinset", "252"),
  );
  expect(parent).toHaveFocus();
  expect(positions).toContain("252");
  // jsdom never scrolls. A stale measurement from the moved row would
  // leave a gap even though the viewport is still at the top.
  expect(renderedRow("middle-9")).toBeInTheDocument();
});
