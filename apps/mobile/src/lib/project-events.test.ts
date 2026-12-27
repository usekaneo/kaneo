import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import {
  createBoardEventHandler,
  createTaskEventHandler,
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
  const board = createBoardEventHandler(reload);
  const task = createTaskEventHandler("a", detail, extras);
  return { board, task, reload, detail, extras };
}

it.each(["COMMENT_UPDATED", "TASK_CUSTOM_FIELD_UPDATED"])(
  "%s refreshes only the matching task's extras",
  (type) => {
    const { board, task, reload, detail, extras } = setup();
    board({ type, taskId: "a" });
    task({ type, taskId: "b" });
    expect(extras).not.toHaveBeenCalled();
    task({ type, taskId: "a" });
    vi.advanceTimersByTime(400);

    expect(reload).not.toHaveBeenCalled();
    expect(detail).not.toHaveBeenCalled();
    expect(extras).toHaveBeenCalledOnce();
  },
);

it("keeps the board deadline when extras change during a burst", () => {
  const { board, reload } = setup();
  board({ type: "TASK_UPDATED", taskId: "a" });
  vi.advanceTimersByTime(200);
  board({ type: "TASKS_REORDERED" });
  vi.advanceTimersByTime(399);
  board({ type: "COMMENT_UPDATED", taskId: "a" });
  board({ type: "TASK_CUSTOM_FIELD_UPDATED", taskId: "b" });
  board({ type: "COMMENT_UPDATED", taskId: "a" }, true);
  expect(reload).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(reload).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(400);
  expect(reload).toHaveBeenCalledOnce();
});

it.each([
  { type: "TASK_UPDATED", taskId: "a" },
  { type: "TASK_LABEL_UPDATED", taskId: "a" },
  { type: "TASK_RELATION_UPDATED", taskId: "" },
  { type: "PROJECT_UPDATED" },
  { type: "FUTURE_EVENT", taskId: "a" },
])("refreshes the board and both task queries for $type", (event) => {
  const { board, task, reload, detail, extras } = setup();
  board(event);
  task(event);
  vi.advanceTimersByTime(400);
  expect(reload).toHaveBeenCalledOnce();
  expect(detail).toHaveBeenCalledOnce();
  expect(extras).toHaveBeenCalledOnce();
});

it("keeps a full task refresh for hints without a task ID", () => {
  const { task, detail, extras } = setup();
  task({ type: "COMMENT_UPDATED" });
  expect(detail).toHaveBeenCalledOnce();
  expect(extras).toHaveBeenCalledOnce();
});

it("reloads the board but leaves another task's queries alone", () => {
  const { board, task, reload, detail, extras } = setup();
  const event = { type: "TASK_UPDATED", taskId: "b" };
  board(event);
  task(event);
  vi.advanceTimersByTime(400);
  expect(reload).toHaveBeenCalledOnce();
  expect(detail).not.toHaveBeenCalled();
  expect(extras).not.toHaveBeenCalled();
});

it("catches up on the first comment after a reconnect", () => {
  const { board, task, reload, detail, extras } = setup();
  board({ type: "TASK_UPDATED", taskId: "a" });
  vi.advanceTimersByTime(400);
  expect(reload).toHaveBeenCalledOnce();
  const event = { type: "COMMENT_UPDATED", taskId: "b" };
  board(event, true);
  task(event, true);
  vi.advanceTimersByTime(400);
  expect(reload).toHaveBeenCalledTimes(2);
  expect(detail).toHaveBeenCalledOnce();
  expect(extras).toHaveBeenCalledOnce();
});

it("replaces a pending initial read that predates an event", async () => {
  const client = new QueryClient();
  const queryKey = ["board", "p"];
  const queryFn = vi.fn().mockResolvedValueOnce("old").mockResolvedValue("new");
  const observer = new QueryObserver(client, { queryKey, queryFn });
  const stop = observer.subscribe(() => {});
  try {
    await refreshProjectQuery(client, queryKey);
    expect(observer.getCurrentResult().data).toBe("new");
  } finally {
    stop();
    client.clear();
  }
});
