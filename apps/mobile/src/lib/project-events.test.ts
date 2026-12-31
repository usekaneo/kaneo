import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import {
  createBoardEventHandlers,
  createTaskEventHandlers,
  refreshProjectQuery,
} from "./project-events";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  const reload = vi.fn();
  const detail = vi.fn(async () => {});
  const extras = vi.fn(async () => {});
  const board = createBoardEventHandlers(reload);
  const task = createTaskEventHandlers("a", detail, extras);
  return { board, task, reload, detail, extras };
}

it.each(["COMMENT_UPDATED", "TASK_CUSTOM_FIELD_UPDATED"])(
  "%s refreshes only the matching task's extras with project resync",
  (type) => {
    const { board, task, reload, detail, extras } = setup();
    const marked = { type, taskId: "a", projectResync: true };
    board.onEvent(marked);
    task.onEvent({ ...marked, taskId: "b" });
    expect(extras).not.toHaveBeenCalled();
    task.onEvent(marked);
    vi.advanceTimersByTime(400);

    expect(reload).not.toHaveBeenCalled();
    expect(detail).not.toHaveBeenCalled();
    expect(extras).toHaveBeenCalledOnce();

    // The next delivery can come from an older server.
    board.onEvent({ type, taskId: "a" });
    task.onEvent({ type, taskId: "a" });
    vi.advanceTimersByTime(400);
    expect(reload).toHaveBeenCalledOnce();
    expect(detail).toHaveBeenCalledOnce();
    expect(extras).toHaveBeenCalledTimes(2);
  },
);

it("keeps the board deadline when extras change during a burst", () => {
  const { board, reload } = setup();
  board.onEvent({ type: "TASK_UPDATED", taskId: "a" });
  vi.advanceTimersByTime(200);
  board.onEvent({ type: "TASKS_REORDERED" });
  vi.advanceTimersByTime(399);
  board.onEvent({ type: "COMMENT_UPDATED", taskId: "a", projectResync: true });
  board.onEvent({
    type: "TASK_CUSTOM_FIELD_UPDATED",
    taskId: "b",
    projectResync: true,
  });
  expect(reload).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(reload).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(400);
  expect(reload).toHaveBeenCalledOnce();
});

it.each([
  { type: "COMMENT_UPDATED", taskId: "a", projectResync: false },
  { type: "TASK_CUSTOM_FIELD_UPDATED", taskId: "a", projectResync: false },
  { type: "TASK_UPDATED", taskId: "a", projectResync: true },
  { type: "TASK_LABEL_UPDATED", taskId: "a" },
  { type: "TASK_RELATION_UPDATED", taskId: "" },
  { type: "PROJECT_UPDATED" },
  { type: "FUTURE_EVENT", taskId: "a", projectResync: true },
])("refreshes the board and both task queries for $type", (event) => {
  const { board, task, reload, detail, extras } = setup();
  board.onEvent(event);
  task.onEvent(event);
  vi.advanceTimersByTime(400);
  expect(reload).toHaveBeenCalledOnce();
  expect(detail).toHaveBeenCalledOnce();
  expect(extras).toHaveBeenCalledOnce();
});

it("keeps a full task refresh for hints without a task ID", () => {
  const { task, detail, extras } = setup();
  task.onEvent({ type: "COMMENT_UPDATED", projectResync: true });
  expect(detail).toHaveBeenCalledOnce();
  expect(extras).toHaveBeenCalledOnce();
});

it("reloads the board but leaves another task's queries alone", () => {
  const { board, task, reload, detail, extras } = setup();
  const event = { type: "TASK_UPDATED", taskId: "b" };
  board.onEvent(event);
  task.onEvent(event);
  vi.advanceTimersByTime(400);
  expect(reload).toHaveBeenCalledOnce();
  expect(detail).not.toHaveBeenCalled();
  expect(extras).not.toHaveBeenCalled();
});

it("refreshes all three queries once on reconnect, then routes normally", () => {
  const { board, task, reload, detail, extras } = setup();
  board.reconnect.refresh();
  task.reconnect.refresh();
  const event = { type: "COMMENT_UPDATED", taskId: "a", projectResync: true };
  board.onEvent(event);
  task.onEvent(event);
  vi.advanceTimersByTime(400);
  expect(reload).toHaveBeenCalledOnce();
  expect(detail).toHaveBeenCalledOnce();
  expect(extras).toHaveBeenCalledTimes(2);
});

it("replaces a pending initial read that predates an event", async () => {
  const client = new QueryClient();
  const queryKey = ["board", "p"];
  let finishPage!: () => void;
  const page = new Promise<void>((resolve) => {
    finishPage = resolve;
  });
  let title = "old";
  const queryFn = vi.fn(async () => {
    const firstPageTitle = title;
    if (firstPageTitle === "old") await page;
    return firstPageTitle;
  });
  const board = createBoardEventHandlers(() => {
    void refreshProjectQuery(client, queryKey);
  });
  const observer = new QueryObserver(client, { queryKey, queryFn });
  const stop = observer.subscribe(() => {});
  try {
    title = "new";
    board.onEvent({ type: "TASK_UPDATED", taskId: "a" });
    await vi.advanceTimersByTimeAsync(400);
    expect(observer.getCurrentResult().data).toBe("new");
    finishPage();
    await vi.advanceTimersByTimeAsync(0);
    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(observer.getCurrentResult().data).toBe("new");
  } finally {
    stop();
    client.clear();
  }
});
