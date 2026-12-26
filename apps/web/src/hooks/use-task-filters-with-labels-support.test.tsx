import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vite-plus/test";
import { preloadNamespaces } from "@/lib/i18n";
import { useTaskFiltersWithLabelsSupport } from "./use-task-filters-with-labels-support";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";

const IGNORE_STATUS = ["status"] as const;

beforeAll(() => preloadNamespaces("en-US"));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

it("matches the project prefix only for tasks with a number", () => {
  const project = {
    id: "project-1",
    slug: "PROJ",
    columns: [
      {
        tasks: [
          { id: "numbered", number: 1 },
          { id: "unnumbered", number: null },
        ],
      },
    ],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  const { result } = renderHook(
    () => useTaskFiltersWithLabelsSupport(project, project.id, "proj-"),
    { wrapper: createWrapper() },
  );
  expect(result.current.filteredProject?.columns[0]?.tasks).toEqual([
    expect.objectContaining({ id: "numbered" }),
  ]);
});

it("keeps an ignored status filter stored but out of the backlog", () => {
  const storageKey = "kaneo:board-filters:project-1";
  window.localStorage.setItem(
    storageKey,
    JSON.stringify({ status: ["done"], priority: ["high"] }),
  );
  const planned = {
    id: "planned-1",
    title: "Planned work",
    number: 7,
    description: null,
    status: "planned",
    priority: "high",
    dueDate: null,
    userId: null,
    labels: [],
  };
  const project = {
    id: "project-1",
    slug: "PROJ",
    columns: [],
    plannedTasks: [planned],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;

  const { result } = renderHook(
    () =>
      useTaskFiltersWithLabelsSupport(
        project,
        "project-1",
        "",
        undefined,
        IGNORE_STATUS,
      ),
    { wrapper: createWrapper() },
  );

  expect(result.current.filters.status).toBeNull();
  expect(result.current.activeFilterCount).toBe(1);
  expect(result.current.filteredProject?.plannedTasks).toHaveLength(1);

  act(() => result.current.clearFilters());

  expect(JSON.parse(window.localStorage.getItem(storageKey) ?? "{}")).toEqual(
    expect.objectContaining({ status: ["done"], priority: null }),
  );
});

it("uses the project subtask default, persists an override, and follows live membership changes", () => {
  const parent = { id: "parent", title: "Parent" } as Task;
  const child = { id: "child", title: "Child", isSubtask: true } as Task;
  const project = {
    id: "subtask-project",
    includeSubtasks: false,
    columns: [{ id: "todo", tasks: [parent, child] }],
    plannedTasks: [child],
    archivedTasks: [child],
  } as unknown as ProjectWithTasks;
  const { result, rerender, unmount } = renderHook(
    ({ project }) => useTaskFiltersWithLabelsSupport(project, project.id),
    { initialProps: { project }, wrapper: createWrapper() },
  );
  expect(result.current.filteredProject?.columns[0].tasks).toEqual([parent]);
  expect(result.current.filteredProject?.plannedTasks).toEqual([]);
  expect(result.current.filteredProject?.archivedTasks).toEqual([]);
  expect(result.current.filterTasks([parent, child])).toEqual([parent]);
  act(() => result.current.setIncludeSubtasks(true));
  expect(result.current.filterTasks([parent, child])).toEqual([parent, child]);
  expect(
    JSON.parse(
      window.localStorage.getItem("kaneo:include-subtasks:subtask-project")!,
    ),
  ).toBe(true);
  act(() => result.current.setIncludeSubtasks(false));
  rerender({
    project: {
      ...project,
      columns: [
        {
          ...project.columns[0],
          tasks: [parent, { ...child, isSubtask: false }],
        },
      ],
    },
  });
  expect(result.current.filteredProject?.columns[0].tasks).toHaveLength(2);
  unmount();
});

it("clears a legacy subtask override and follows changing project defaults after remount", () => {
  const key = "kaneo:include-subtasks:project-default";
  window.localStorage.setItem(key, "true");
  const project = {
    id: "project-default",
    includeSubtasks: false,
    columns: [],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  const { result, rerender, unmount } = renderHook(
    ({ project }) => useTaskFiltersWithLabelsSupport(project, project.id),
    { initialProps: { project }, wrapper: createWrapper() },
  );
  expect(result.current.includeSubtasks).toBe(true);
  expect(result.current.hasIncludeSubtasksOverride).toBe(true);
  act(() => result.current.setIncludeSubtasks(null));
  expect(result.current.includeSubtasks).toBe(false);
  expect(result.current.hasIncludeSubtasksOverride).toBe(false);
  expect(JSON.parse(window.localStorage.getItem(key)!)).toBeNull();
  rerender({ project: { ...project, includeSubtasks: true } });
  expect(result.current.includeSubtasks).toBe(true);
  rerender({ project: { ...project, includeSubtasks: false } });
  expect(result.current.includeSubtasks).toBe(false);
  unmount();
  const restored = renderHook(
    () => useTaskFiltersWithLabelsSupport(project, project.id),
    { wrapper: createWrapper() },
  );
  expect(restored.result.current.hasIncludeSubtasksOverride).toBe(false);
  expect(restored.result.current.includeSubtasks).toBe(false);
  restored.unmount();
});

it("restores, updates, and clears date conditions with other saved filters", () => {
  const key = "kaneo:board-filters:date-test";
  window.localStorage.setItem(
    key,
    JSON.stringify({
      startDate: ["range:2026-10-01:2026-10-15"],
      dueDate: ["dueThisWeek"],
      priority: ["high"],
    }),
  );
  const { result, unmount } = renderHook(
    () => useTaskFiltersWithLabelsSupport(null, "date-test"),
    { wrapper: createWrapper() },
  );
  expect(result.current.filters.startDate).toEqual([
    "range:2026-10-01:2026-10-15",
  ]);
  expect(result.current.activeFilterCount).toBe(3);
  act(() => result.current.updateFilter("dueDate", ["exact:2026-10-15"]));
  expect(JSON.parse(window.localStorage.getItem(key)!).dueDate).toEqual([
    "exact:2026-10-15",
  ]);
  act(() => result.current.clearFilters());
  expect(result.current.activeFilterCount).toBe(0);
  expect(result.current.filters.startDate).toBeNull();
  unmount();
});

it("keeps hidden subtasks in the nesting source, filtered like other tasks", () => {
  const parent = { id: "parent", title: "Parent" } as Task;
  const child = { id: "child", title: "Child", isSubtask: true } as Task;
  const other = { id: "other", title: "Other", isSubtask: true } as Task;
  const project = {
    id: "nesting-project",
    includeSubtasks: false,
    columns: [{ id: "todo", tasks: [parent, child, other] }],
    plannedTasks: [],
    archivedTasks: [],
  } as unknown as ProjectWithTasks;
  const { result, rerender, unmount } = renderHook(
    ({ query }: { query?: string }) =>
      useTaskFiltersWithLabelsSupport(project, project.id, query),
    { initialProps: {}, wrapper: createWrapper() },
  );
  expect(result.current.filteredProject?.columns[0].tasks).toEqual([parent]);
  expect(result.current.subtaskSource?.columns[0].tasks).toEqual([
    parent,
    child,
    other,
  ]);

  rerender({ query: "Child" });
  expect(result.current.subtaskSource?.columns[0].tasks).toEqual([child]);

  rerender({});
  act(() => result.current.setIncludeSubtasks(true));
  expect(result.current.subtaskSource).toBe(result.current.filteredProject);
  unmount();
});

it.each(["QuotaExceededError", "storage getter"])(
  "keeps in-memory filters usable after %s",
  (failure) => {
    if (failure === "storage getter") {
      vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
        throw new DOMException("Storage blocked", "SecurityError");
      });
    } else {
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("Storage unavailable", failure);
      });
    }
    const { result } = renderHook(
      () => useTaskFiltersWithLabelsSupport(undefined, "project-a"),
      { wrapper: createWrapper() },
    );
    act(() => result.current.updateFilter("priority", ["urgent"]));
    expect(result.current.filters.priority).toEqual(["urgent"]);
    expect(result.current.hasActiveFilters).toBe(true);
    act(() => result.current.clearFilters());
    expect(result.current.filters.priority).toBeNull();
    expect(result.current.hasActiveFilters).toBe(false);
  },
);
