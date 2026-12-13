import { expect, it, vi } from "vite-plus/test";

import type { ImageOwner } from "@/lib/image-owner";
import { createTaskImageCache } from "@/lib/task-image-cache";

import { createEditorImageRequests } from "./editor-image-requests";

const owner: ImageOwner = {
  userId: "user",
  serverUrl: "https://kaneo.example",
  token: "secret",
  credentialType: "bearer",
};

it("shares two native slots with comments and skips cancelled work", async () => {
  const active = new Map<string, () => void>();
  let peak = 0;
  const fetchImage = vi.fn(
    (uri: string, _owner: unknown, signal?: AbortSignal) =>
      new Promise<string>((resolve) => {
        active.set(uri, () => {
          active.delete(uri);
          resolve(uri);
        });
        signal?.addEventListener("abort", () => active.delete(uri));
        peak = Math.max(peak, active.size);
      }),
  );
  const cache = createTaskImageCache("task", owner, fetchImage, () => owner);
  const editor = createEditorImageRequests(cache);
  const first = editor.loadImage("description", "1");
  const comment = cache.load("comment");
  const queued = editor.loadImage("removed", "2");
  const controller = new AbortController();
  const offscreen = cache.load("offscreen", controller.signal);
  const next = cache.load("visible");
  const last = editor.loadImage("last", "3");
  expect([...active.keys()]).toEqual(["description", "comment"]);
  await editor.cancelImages(["2"]);
  controller.abort();
  expect(await queued).toBeNull();
  expect(await offscreen).toBeNull();

  active.get("comment")!();
  expect(await comment).toBe("comment");
  expect([...active.keys()]).toEqual(["description", "visible"]);
  expect(await cache.load("comment")).toBe("comment");
  await editor.cancelImages(["1"]);
  expect(await first).toBeNull();
  expect([...active.keys()]).toEqual(["visible", "last"]);
  editor.clear();
  expect(await last).toBeNull();
  active.get("visible")!();
  expect(await next).toBe("visible");
  expect(peak).toBe(2);
  expect(fetchImage).toHaveBeenCalledTimes(4);
  expect(active.size).toBe(0);
});

it("rechecks the owner before sending a cache hit to the WebView", async () => {
  let current: ImageOwner | null = owner;
  const cache = createTaskImageCache(
    "task",
    owner,
    async () => "image",
    () => current,
  );
  const editor = createEditorImageRequests(cache);
  expect(await editor.loadImage("description", "1")).toBe("image");
  const pending = editor.loadImage("description", "2");
  current = null;
  expect(await pending).toBeNull();
});
