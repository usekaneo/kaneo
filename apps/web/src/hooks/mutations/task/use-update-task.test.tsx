import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import type Task from "@/types/task";
import { useUpdateTask } from "./use-update-task";
import { useUpdateTaskAssignee } from "./use-update-task-assignee";
import { useUpdateTaskDueDate } from "./use-update-task-due-date";
import { useUpdateTaskRecurrence } from "./use-update-task-recurrence";
import { useUpdateTaskPriority } from "./use-update-task-status-priority";
import { useUpdateTaskStatus } from "./use-update-task-status";
import { useUpdateTaskTitle } from "./use-update-task-title";

const patch = vi.hoisted(() => vi.fn());
vi.mock("@kaneo/libs", () => ({
  client: {
    task: {
      ":id": { $patch: patch, $put: patch },
      title: { ":id": { $put: patch } },
      "due-date": { ":id": { $put: patch } },
      priority: { ":id": { $put: patch } },
      recurrence: { ":id": { $put: patch } },
      status: { ":id": { $put: patch } },
      assignee: { ":id": { $put: patch } },
    },
  },
}));

it("sends only date fields and lets partial edits settle during refresh", async () => {
  const queryClient = new QueryClient();
  const queryKey = ["tasks", "project-1"];
  const changes = {
    startDate: "2026-08-13T09:30:00.000Z",
    dueDate: "2026-08-15T16:45:00.000Z",
  };
  const task = { id: "task-1", projectId: "project-1", ...changes };
  const refreshed = { tasks: [task] };
  let resolveRefetch!: (board: typeof refreshed) => void;
  const refetch = new Promise<typeof refreshed>((resolve) => {
    resolveRefetch = resolve;
  });
  const queryFn = vi.fn(() => refetch);
  patch.mockResolvedValue(Response.json(task));
  queryClient.setQueryData(queryKey, { tasks: [] });

  const { result, unmount } = renderHook(
    () => {
      useQuery({ queryKey, queryFn, staleTime: Infinity });
      return useUpdateTask();
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    },
  );

  try {
    let mutation!: Promise<unknown>;
    act(() => {
      mutation = result.current.mutateAsync({ taskId: task.id, changes });
    });
    await waitFor(() => expect(queryFn).toHaveBeenCalledOnce());
    const [request] = patch.mock.calls[0];
    expect(request.param).toEqual({ id: task.id });
    expect(JSON.parse(JSON.stringify(request.json))).toEqual(changes);

    await act(async () => {
      expect(await mutation).toEqual(task);
    });
    expect(queryClient.getQueryData(queryKey)).toEqual({ tasks: [] });
    await act(async () => {
      resolveRefetch(refreshed);
    });
    expect(queryClient.getQueryData(queryKey)).toEqual(refreshed);
  } finally {
    unmount();
    queryClient.clear();
  }
});

it.each(["title", "priority", "status", "assignee", "full", "plugin"] as const)(
  "refreshes closed linked tasks after a %s edit, without reloading unrelated relations",
  async (field) => {
    const client = new QueryClient({
      defaultOptions: { queries: { refetchOnMount: false } },
    });
    const task = {
      id: "child",
      projectId: "project",
      title: "Updated",
    } as Task;
    const linked = vi.fn(async () => [
      { sourceTaskId: "parent", targetTaskId: task.id },
    ]);
    const unrelated = vi.fn(async () => []);
    await client.fetchQuery({
      queryKey: ["task-relations", "parent"],
      queryFn: linked,
    });
    for (const key of [
      ["task-relations", "unrelated"],
      ["task-relations", "project", task.projectId],
    ]) {
      await client.fetchQuery({ queryKey: key, queryFn: unrelated });
    }
    linked.mockClear();
    unrelated.mockClear();
    patch.mockResolvedValueOnce(Response.json(task));
    const { result, unmount } = renderHook(
      () => ({
        title: useUpdateTaskTitle(),
        priority: useUpdateTaskPriority(),
        status: useUpdateTaskStatus(),
        assignee: useUpdateTaskAssignee(),
        full: useUpdateTask(),
      }),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );

    await act(async () => {
      if (field === "plugin") {
        await result.current.full.mutateAsync({
          taskId: task.id,
          changes: { title: task.title },
        });
      } else if (field === "assignee") {
        await result.current.assignee.mutateAsync({
          task,
          change: { clear: true },
        });
      } else {
        await result.current[field].mutateAsync(task);
      }
    });
    expect(linked).toHaveBeenCalledOnce();
    expect(unrelated).not.toHaveBeenCalled();
    unmount();
    client.clear();
  },
);

it.each([false, true])(
  "rolls back only a failed recurrence edit and keeps newer changes (rule replaced: %s)",
  async (replaced) => {
    const client = new QueryClient();
    const task = {
      id: "task-1",
      projectId: "p",
      title: "before",
      recurrence: null,
    } as Task;
    const key = ["task", task.id];
    client.setQueryData(key, task);
    let fail!: (reason: Error) => void;
    patch.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );
    const { result, unmount } = renderHook(useUpdateTaskRecurrence, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

    try {
      const recurrence = {
        frequency: "daily",
        interval: 1,
        timeZone: "UTC",
      } as const;
      const finished = result.current.mutateAsync({ task, recurrence });
      await waitFor(() =>
        expect(client.getQueryData<Task>(key)?.recurrence).toEqual(recurrence),
      );
      const newer = { ...recurrence, interval: 2 };
      client.setQueryData(key, {
        ...task,
        title: "after",
        recurrence: replaced ? newer : recurrence,
      });
      await act(async () => {
        fail(new Error("save failed"));
        await expect(finished).rejects.toThrow("save failed");
      });
      expect(client.getQueryData(key)).toMatchObject({
        title: "after",
        recurrence: replaced ? newer : null,
      });
    } finally {
      unmount();
      client.clear();
    }
  },
);

it("updates the due day and zone together and ignores a late response after clearing", async () => {
  const client = new QueryClient();
  const task = {
    id: "dated",
    projectId: "p",
    status: "todo",
    dueDate: "2026-04-04T17:00:00Z",
    dueDateTimeZone: "Asia/Bangkok",
  } as Task;
  const board = {
    id: task.projectId,
    columns: [{ slug: task.status, tasks: [task] }],
    plannedTasks: [],
    archivedTasks: [],
  };
  const key = ["tasks", task.projectId];
  client.setQueryData(key, board);
  const read = () =>
    client.getQueryData<typeof board>(key)?.columns[0].tasks[0];
  const { result, unmount } = renderHook(useUpdateTaskDueDate, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

  try {
    const changed = {
      dueDate: "2026-04-05T07:00:00Z",
      dueDateTimeZone: "America/Los_Angeles",
    };
    patch.mockResolvedValueOnce(Response.json(changed));
    await act(async () => {
      await result.current.mutateAsync({ ...task, dueDate: changed.dueDate });
    });
    expect(read()).toMatchObject(changed);

    let finish!: (response: Response) => void;
    patch.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    const first = result.current.mutateAsync(task);
    await waitFor(() => expect(finish).toBeTypeOf("function"));
    patch.mockResolvedValueOnce(Response.json({ dueDate: null }));
    await act(async () => {
      await result.current.mutateAsync({ ...task, dueDate: null });
    });
    expect(read()).toMatchObject({ dueDate: null, dueDateTimeZone: null });

    await act(async () => {
      finish(Response.json(task));
      await first;
    });
    expect(read()).toMatchObject({ dueDate: null, dueDateTimeZone: null });
  } finally {
    unmount();
    client.clear();
  }
});
