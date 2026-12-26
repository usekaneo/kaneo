import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useTaskCardFields } from "@/components/custom-fields/use-task-card-fields";
import useSetCustomFieldValue from "./mutations/custom-field/use-set-custom-field-value";
import useGetActivitiesByTaskId from "./queries/activity/use-get-activities-by-task-id";
import useGetWorkspaceActivities from "./queries/activity/use-get-workspace-activities";
import useGetCustomFieldFilterValues from "./queries/custom-field/use-get-custom-field-filter-values";
import useGetCustomFieldValuesByTask from "./queries/custom-field/use-get-custom-field-values-by-task";
import { useProjectWebSocket } from "./use-project-websocket";

const mocks = vi.hoisted(() => ({
  values: vi.fn(),
  filters: vi.fn(),
  detail: vi.fn(),
  activity: vi.fn(),
  feed: vi.fn(),
  save: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "user" } } }) },
}));
vi.mock("@/fetchers/custom-field/get-custom-field-values-by-project", () => ({
  default: mocks.values,
}));
vi.mock("@/fetchers/custom-field/get-custom-field-filter-values", () => ({
  default: mocks.filters,
}));
vi.mock("@/fetchers/custom-field/get-custom-field-values-by-task", () => ({
  default: mocks.detail,
}));
vi.mock("@/fetchers/custom-field/set-custom-field-value", () => ({
  default: mocks.save,
}));
vi.mock("@/fetchers/activity/get-activites-by-task-id", () => ({
  default: mocks.activity,
}));
vi.mock("@/fetchers/activity/get-workspace-activities", () => ({
  default: mocks.feed,
}));

class Socket {
  static current: Socket;
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: string }) => void;
  constructor() {
    Socket.current = this;
  }
  close() {}
  change(taskId = "task", projectId = "project") {
    this.onmessage?.({
      data: JSON.stringify({
        type: "TASK_CUSTOM_FIELD_UPDATED",
        projectId,
        taskId,
      }),
    });
  }
}

const row = {
  id: "value",
  fieldId: "size",
  fieldType: "text",
  fieldName: "Size",
  taskId: "task",
  value: "M",
};

function setup() {
  vi.stubGlobal("WebSocket", Socket);
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnMount: false, staleTime: Infinity },
    },
  });
  client.setQueryData(["task", "task"], {
    projectId: "project",
    workspaceId: "workspace",
  });
  client.setQueryData(["projects", "workspace", "project"], {});
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it.each(["socket", "save"])(
  "replaces pre-edit first loads after a %s without refreshing task or board data",
  async (source) => {
    const { client, wrapper } = setup();
    let finish!: (data: unknown[]) => void;
    const old = new Promise<unknown[]>((resolve) => {
      finish = resolve;
    });
    const loadingBoard = client.fetchQuery({
      queryKey: ["tasks", "project"],
      queryFn: () => old,
    });
    mocks.values.mockReturnValueOnce(old).mockResolvedValue([row]);
    mocks.detail.mockReturnValueOnce(old).mockResolvedValue([row]);
    mocks.filters
      .mockReturnValueOnce(old)
      .mockResolvedValue([{ fieldId: "size", values: ["M"] }]);
    mocks.activity
      .mockReturnValueOnce(old)
      .mockResolvedValue([{ id: "change" }]);
    mocks.feed.mockReturnValueOnce(old).mockResolvedValue([{ id: "change" }]);
    mocks.save.mockResolvedValue(row);
    const { result } = renderHook(
      () => {
        useProjectWebSocket("project");
        return {
          cards: useTaskCardFields("project", "task"),
          filters: useGetCustomFieldFilterValues("project").data,
          detail: useGetCustomFieldValuesByTask("task").data,
          activity: useGetActivitiesByTaskId("task").data,
          feed: useGetWorkspaceActivities("workspace").data,
          mutation: useSetCustomFieldValue("task", "project"),
        };
      },
      { wrapper },
    );
    const untouched = [
      ["custom-field-values", "other-project"],
      ["custom-field-filter-values", "other-project"],
      ["custom-field-values", "other-task"],
      ["activities", "other-task"],
      ["workspace-activity", "other-workspace"],
      ["workspace-board", "workspace"],
      ["custom-fields", "project"],
    ];
    for (const key of untouched) client.setQueryData(key, []);
    await act(async () => {
      if (source === "socket") Socket.current.change();
      else
        await result.current.mutation.mutateAsync({
          fieldId: "size",
          value: "M",
        });
    });
    await waitFor(() => expect(result.current.cards[0]?.value).toBe("M"));
    await act(async () => {
      finish([{ ...row, value: "S" }]);
      await loadingBoard;
    });
    await waitFor(() => {
      expect(result.current.cards[0]?.value).toBe("M");
      expect(result.current.detail).toEqual([row]);
      expect(result.current.filters).toEqual([
        { fieldId: "size", values: ["M"] },
      ]);
      expect(result.current.activity).toEqual([{ id: "change" }]);
      expect(result.current.feed).toEqual([{ id: "change" }]);
    });
    for (const key of [...untouched, ["task", "task"], ["tasks", "project"]])
      expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    for (const fn of [
      mocks.values,
      mocks.detail,
      mocks.filters,
      mocks.activity,
      mocks.feed,
    ])
      expect(fn).toHaveBeenCalledTimes(2);
  },
);

it("shows cleared values on cards and reloads closed fields and history on reopen", async () => {
  const { client, wrapper } = setup();
  client.setQueryData(["activities", "task"], []);
  client.setQueryData(["activities", "task", { limit: 6 }], []);
  client.setQueryData(["custom-field-values", "project"], [row]);
  client.setQueryData(["custom-field-values", "task"], [row]);
  mocks.detail.mockResolvedValue([]);
  mocks.values.mockResolvedValue([{ ...row, value: "" }]);
  mocks.activity.mockResolvedValue([{ id: "clear" }]);
  const { result } = renderHook(
    () => {
      useProjectWebSocket("project");
      return useTaskCardFields("project", "task");
    },
    { wrapper },
  );
  expect(result.current[0]?.value).toBe("M");
  act(() => {
    Socket.current.change("task", "other-project");
    Socket.current.change("");
  });
  expect(mocks.values).not.toHaveBeenCalled();
  act(() => Socket.current.change());
  await waitFor(() => expect(result.current).toEqual([]));
  expect(mocks.activity).not.toHaveBeenCalled();
  expect(mocks.detail).not.toHaveBeenCalled();
  expect(
    client.getQueryState(["activities", "task", { limit: 6 }])?.isInvalidated,
  ).toBe(true);
  const reopened = renderHook(
    () => ({
      fields: useGetCustomFieldValuesByTask("task").data,
      history: useGetActivitiesByTaskId("task").data,
    }),
    { wrapper },
  );
  await waitFor(() => {
    expect(reopened.result.current.fields).toEqual([]);
    expect(reopened.result.current.history).toEqual([{ id: "clear" }]);
  });
  expect(mocks.detail).toHaveBeenCalledExactlyOnceWith({ taskId: "task" });
});

it.each(["reconnect", "fallback poll"])(
  "reconciles missed edits only for the affected project on %s",
  async (mode) => {
    vi.useFakeTimers();
    const { client, wrapper } = setup();
    renderHook(() => useProjectWebSocket("project"), { wrapper });
    await act(async () => Socket.current.onopen?.());
    const affected = [
      ["tasks", "project"],
      ["task-relations", "project", "project"],
      ["custom-field-values", "project"],
      ["custom-field-filter-values", "project"],
      ["custom-field-values", "task"],
      ["activities", "task"],
      ["workspace-activity", "workspace"],
    ];
    client.setQueryData(["task", "other"], { projectId: "other-project" });
    const other = [
      ["custom-field-values", "other"],
      ["activities", "other"],
    ];
    for (const key of [...affected, ...other]) client.setQueryData(key, []);
    act(() => Socket.current.onclose?.());
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    if (mode === "reconnect") await act(async () => Socket.current.onopen?.());
    else {
      for (const delay of [2000, 4000, 8000, 16000, 30000]) {
        act(() => Socket.current.onclose?.());
        await act(async () => vi.advanceTimersByTimeAsync(delay));
      }
    }
    for (const key of affected)
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    for (const key of other)
      expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  },
);
