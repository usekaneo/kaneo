import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import deleteTask from "@/fetchers/task/delete-task";
import type Task from "@/types/task";
import { useDeleteTask } from "./use-delete-task";

vi.mock("@/fetchers/task/delete-task", () => ({
  default: vi.fn(),
}));

function makeTask(id: string): Task {
  return {
    id,
    title: id,
    number: 1,
    description: null,
    status: "to-do",
    priority: null,
    startDate: null,
    dueDate: null,
    position: 0,
    createdAt: "2026-08-31T00:00:00.000Z",
    updatedAt: "2026-08-31T00:00:00.000Z",
    userId: null,
    assigneeId: null,
    assigneeName: null,
    projectId: "project-1",
  };
}

function makeProject() {
  return {
    id: "project-1",
    name: "Project",
    slug: "PROJ",
    icon: null,
    description: null,
    isPublic: false,
    createdAt: "2026-08-31T00:00:00.000Z",
    updatedAt: "2026-08-31T00:00:00.000Z",
    workspaceId: "workspace-1",
    columns: [
      {
        id: "todo",
        slug: "to-do",
        name: "To Do",
        icon: null,
        isFinal: false,
        tasks: [makeTask("delete-me"), makeTask("keep-me")],
      },
    ],
    plannedTasks: [makeTask("delete-me")],
    archivedTasks: [makeTask("delete-me")],
  };
}

let queryClient: QueryClient;

function Wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false },
    },
  });
  vi.clearAllMocks();
});

afterEach(() => {
  queryClient.clear();
});

describe("useDeleteTask", () => {
  it("removes a deleted task from the board cache", async () => {
    const project = makeProject();
    const deletedTask = {
      ...makeTask("delete-me"),
      priority: "no-priority",
    };
    queryClient.setQueryData(["tasks", project.id], project);
    queryClient.setQueryData(["task", deletedTask.id], deletedTask);
    queryClient.setQueryData(["custom-field-values", project.id], []);
    queryClient.setQueryData(["custom-field-filter-values", project.id], []);
    queryClient.setQueryData(["custom-field-filter-values", "other"], []);
    vi.mocked(deleteTask).mockResolvedValue(deletedTask);

    const { result } = renderHook(() => useDeleteTask(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync(deletedTask.id);
    });

    const cachedProject = queryClient.getQueryData<
      ReturnType<typeof makeProject>
    >(["tasks", project.id]);
    expect(cachedProject?.columns[0]?.tasks.map(({ id }) => id)).toEqual([
      "keep-me",
    ]);
    expect(cachedProject?.plannedTasks).toEqual([]);
    expect(cachedProject?.archivedTasks).toEqual([]);
    expect(queryClient.getQueryData(["task", deletedTask.id])).toBeUndefined();
    expect(
      queryClient.getQueryState(["custom-field-values", project.id])
        ?.isInvalidated,
    ).toBe(true);
    expect(
      queryClient.getQueryState(["custom-field-filter-values", project.id])
        ?.isInvalidated,
    ).toBe(true);
    expect(
      queryClient.getQueryState(["custom-field-filter-values", "other"])
        ?.isInvalidated,
    ).toBe(false);
    expect(
      queryClient.getQueryState(["tasks", project.id])?.isInvalidated,
    ).toBe(true);
  });

  it("leaves the board cache unchanged when deletion fails", async () => {
    const project = makeProject();
    const task = makeTask("delete-me");
    queryClient.setQueryData(["tasks", project.id], project);
    queryClient.setQueryData(["task", task.id], task);
    vi.mocked(deleteTask).mockRejectedValue(new Error("Delete failed"));

    const { result } = renderHook(() => useDeleteTask(), { wrapper: Wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync(task.id)).rejects.toThrow(
        "Delete failed",
      );
    });

    expect(queryClient.getQueryData(["tasks", project.id])).toEqual(project);
    expect(queryClient.getQueryData(["task", task.id])).toEqual(task);
  });
});
