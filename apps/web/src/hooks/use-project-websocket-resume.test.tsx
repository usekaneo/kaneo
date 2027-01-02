import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { ResumePreview } from "@/fetchers/integration-sync/types";
import { useResumePreview } from "./queries/integration-sync/use-resume-preview";
import { useProjectWebSocket } from "./use-project-websocket";

const mocks = vi.hoisted(() => ({ review: vi.fn(), navigate: vi.fn() }));
vi.mock("@/fetchers/integration-sync/review-sync-resume", () => ({
  default: mocks.review,
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "user" } } }) },
}));

class Socket {
  static current: Socket;
  onmessage: ((event: { data: string }) => void) | null = null;
  close() {}
  constructor() {
    Socket.current = this;
  }
  message(taskId: string) {
    this.onmessage?.({
      data: JSON.stringify({ type: "TASK_UPDATED", taskId }),
    });
  }
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const initial: ResumePreview = {
  task: { id: "task", title: "Old", number: 1 },
  local: { title: "Old", description: "", state: "open" },
  remote: { title: "Remote", description: "", state: "open" },
  token: "old-token",
};

const current: ResumePreview = {
  ...initial,
  task: { ...initial.task, title: "Current" },
  local: { ...initial.local, title: "Current" },
  token: "current-token",
};

function openReview() {
  vi.stubGlobal("WebSocket", Socket);
  const client = new QueryClient();
  const { result } = renderHook(
    () => {
      useProjectWebSocket("project");
      const preview = useResumePreview(
        {
          projectId: "project",
          provider: "github",
          integrationId: "integration",
        },
        "link",
        "task",
      );
      return { data: preview.data, isFetching: preview.isFetching };
    },
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return { client, result };
}

it("refreshes only the affected open comparison before accepting its new token", async () => {
  let finish!: (value: ResumePreview) => void;
  mocks.review
    .mockReset()
    .mockResolvedValueOnce(initial)
    .mockImplementationOnce(
      () =>
        new Promise<ResumePreview>((resolve) => {
          finish = resolve;
        }),
    );
  const { client, result } = openReview();
  await waitFor(() => expect(result.current.data).toEqual(initial));
  const untouched = [
    ["integration-sync-review", "project", "github", "inactive"],
    ["integration-sync-review", "other-project", "github", "link"],
  ];
  for (const key of untouched) client.setQueryData(key, initial);
  act(() => Socket.current.message("unrelated-task"));
  expect(mocks.review).toHaveBeenCalledOnce();
  let resolveBoard!: (value: null) => void;
  const boardFetch = client.fetchQuery({
    queryKey: ["tasks", "project"],
    queryFn: () =>
      new Promise((resolve) => {
        resolveBoard = resolve;
      }),
  });
  act(() => Socket.current.message("task"));
  await waitFor(() => expect(result.current.isFetching).toBe(true));
  expect(mocks.review).toHaveBeenCalledTimes(2);
  for (const key of untouched)
    expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  act(() => finish(current));
  await waitFor(() => {
    expect(result.current.isFetching).toBe(false);
    expect(result.current.data?.local.title).toBe("Current");
    expect(result.current.data?.token).toBe("current-token");
  });
  cleanup();
  resolveBoard(null);
  await boardFetch;
  client.clear();
});

it("replaces a pre-edit initial review fetch and ignores its late response", async () => {
  let originalSignal: AbortSignal | undefined;
  let finishOriginal!: (value: ResumePreview) => void;
  let finishCurrent!: (value: ResumePreview) => void;
  mocks.review
    .mockReset()
    .mockImplementationOnce((_param, _link, signal) => {
      originalSignal = signal;
      return new Promise<ResumePreview>((resolve) => {
        finishOriginal = resolve;
      });
    })
    .mockImplementationOnce(
      () =>
        new Promise<ResumePreview>((resolve) => {
          finishCurrent = resolve;
        }),
    );
  const { client, result } = openReview();
  await waitFor(() => expect(mocks.review).toHaveBeenCalledOnce());
  act(() => Socket.current.message("unrelated-task"));
  expect(mocks.review).toHaveBeenCalledOnce();
  act(() => Socket.current.message("task"));
  await waitFor(() => expect(mocks.review).toHaveBeenCalledTimes(2));
  expect(originalSignal?.aborted).toBe(true);
  await act(async () => finishOriginal(initial));
  expect(result.current.data).toBeUndefined();
  expect(result.current.isFetching).toBe(true);
  act(() => finishCurrent(current));
  await waitFor(() => {
    expect(result.current.isFetching).toBe(false);
    expect(result.current.data?.token).toBe("current-token");
  });
  cleanup();
  client.clear();
});
