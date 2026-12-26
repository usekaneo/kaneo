import { EventEmitter } from "node:events";
import { expect, it, vi } from "vite-plus/test";
import {
  followWatcher,
  isWatcher,
  type WatchUpdate,
} from "./follow-watcher.js";

it("reports one failure, closes each result and recovers on the next build", () => {
  const watcher = new EventEmitter();
  const updates: WatchUpdate[] = [];
  const failed = { close: vi.fn() };
  const built = { close: vi.fn() };
  followWatcher(watcher, "node", (update) => updates.push(update));

  watcher.emit("event", { code: "START" });
  watcher.emit("event", {
    code: "ERROR",
    error: new Error("\u001b[31mUnexpected token\u001b[0m"),
    result: failed,
  });
  watcher.emit("event", { code: "END" });
  watcher.emit("event", { code: "START" });
  watcher.emit("event", { code: "BUNDLE_END", result: built });
  watcher.emit("event", { code: "END" });

  expect(updates).toEqual([
    { target: "node", error: "Unexpected token" },
    { target: "node", error: null },
  ]);
  expect(failed.close).toHaveBeenCalledOnce();
  expect(built.close).toHaveBeenCalledOnce();
});

it("distinguishes a watcher from a completed build", () => {
  expect(isWatcher(new EventEmitter())).toBe(true);
  expect(isWatcher({ output: [] })).toBe(false);
});
