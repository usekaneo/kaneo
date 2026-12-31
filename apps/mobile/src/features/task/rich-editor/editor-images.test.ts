import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createTaskImageCache } from "@/lib/task-image-cache";

import { createEditorImageRequests } from "./editor-image-requests";
import { createEditorImages } from "./editor-images";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) =>
    setTimeout(fn, 16),
  );
  vi.stubGlobal("window", { scrollY: 0 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function fixture(y: number) {
  return {
    style: { minHeight: "" },
    isConnected: true,
    getBoundingClientRect: () => ({ top: y, bottom: y + 180, height: 180 }),
    src: "",
    removeAttribute(this: { src: string }) {
      this.src = "";
    },
  } as unknown as HTMLImageElement;
}

it("waits for native bounds, limits concurrent loads and preserves offscreen height", async () => {
  const images = createEditorImages(async () => {});
  const first = fixture(10);
  const last = fixture(5000);
  let finish!: (value: string) => void;
  const wait = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const near = vi.fn(() => wait);
  const far = vi.fn(async () => "far");
  images.observe(first, near);
  images.observe(fixture(200), near);
  const destroy = images.observe(fixture(400), near);
  images.observe(last, far);
  await vi.advanceTimersByTimeAsync(20);
  expect(near).not.toHaveBeenCalled();
  images.move(0, 800);
  await vi.advanceTimersByTimeAsync(20);
  expect(near).toHaveBeenCalledTimes(2);
  expect(far).not.toHaveBeenCalled();
  destroy();
  finish("near");
  await vi.advanceTimersByTimeAsync(40);
  expect(first.src).toBe("near");
  expect(near).toHaveBeenCalledTimes(2);
  expect(far).not.toHaveBeenCalled();
  images.move(4700, 5600);
  await vi.advanceTimersByTimeAsync(30);
  expect(first.src).toBe("");
  expect(first.style.minHeight).toBe("180px");
  expect(last.src).toBe("far");
  images.move(0, 0);
  await vi.advanceTimersByTimeAsync(30);
  expect(last.src).toBe("");
  expect(near).toHaveBeenCalledTimes(2);
});

it("does not restore pixels to a retired or removed node after a slow load", async () => {
  const images = createEditorImages(async () => {});
  const retired = fixture(10);
  const removed = fixture(220);
  let finish!: (value: string) => void;
  const wait = new Promise<string>((resolve) => {
    finish = resolve;
  });
  images.observe(retired, () => wait);
  const destroy = images.observe(removed, () => wait);
  images.move(0, 500);
  await vi.advanceTimersByTimeAsync(20);
  destroy();
  images.move(1000, 1500);
  await vi.advanceTimersByTimeAsync(20);
  finish("late");
  await vi.advanceTimersByTimeAsync(30);
  expect(retired.src).toBe("");
  expect(removed.src).toBe("");
});

it("retires deleted and offscreen requests before starting visible images and ignores late replies", async () => {
  const cancel = vi.fn(async (_ids: string[]) => {});
  const images = createEditorImages(cancel);
  const top = fixture(10);
  const bottom = fixture(2000);
  const removed = fixture(2300);
  let reply!: (data: string) => void;
  const slow = new Promise<string>((resolve) => {
    reply = resolve;
  });
  const load = vi.fn(async (_id: string) => "new").mockReturnValueOnce(slow);
  images.observe(top, async () => "top");
  images.observe(bottom, load);
  const destroy = images.observe(removed, () => slow);
  images.move(1900, 2600);
  await vi.advanceTimersByTimeAsync(20);
  images.move(0, 400);
  destroy();
  await vi.advanceTimersByTimeAsync(16);
  expect(cancel).toHaveBeenCalledOnce();
  expect(cancel.mock.calls[0][0]).toHaveLength(2);
  expect(cancel.mock.calls[0][0]).toContain(load.mock.calls[0][0]);
  expect(top.src).toBe("top");

  images.move(1900, 2600);
  await vi.advanceTimersByTimeAsync(20);
  expect(load.mock.calls[1][0]).not.toBe(load.mock.calls[0][0]);
  expect(bottom.src).toBe("new");
  reply("stale");
  await vi.advanceTimersByTimeAsync(20);
  expect(bottom.src).toBe("new");
  expect(removed.src).toBe("");
});

function nativeImages() {
  const owner = {
    userId: "user",
    serverUrl: "https://kaneo.example",
    token: "secret",
    credentialType: "bearer" as const,
  };
  const fetchImage = vi.fn((uri: string) =>
    uri === "visible" ? Promise.resolve(uri) : new Promise<string>(() => {}),
  );
  const cache = createTaskImageCache("task", owner, fetchImage, () => owner);
  const requests = createEditorImageRequests(cache);
  return { cache, requests, fetchImage };
}

it("loads images after a WebView reload with an old request still pending", async () => {
  const { requests } = nativeImages();
  const old = createEditorImages(requests.cancelImages);
  old.observe(fixture(10), (id) => requests.loadImage("old", id));
  old.move(0, 500);
  await vi.advanceTimersByTimeAsync(20);

  const current = createEditorImages(requests.cancelImages);
  const image = fixture(10);
  current.observe(image, (id) => requests.loadImage("visible", id));
  current.move(0, 500);
  await vi.advanceTimersByTimeAsync(20);
  expect(image.src).toBe("visible");
  requests.clear();
});

it("retires a viewport in one bridge message before refilling native slots", async () => {
  const { cache, requests, fetchImage } = nativeImages();
  void cache.load("comment");
  // Each native action can arrive on a separate event loop turn.
  const cancel = vi.fn(async (ids: string[]) => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    await requests.cancelImages(ids);
  });
  const images = createEditorImages(cancel);
  images.observe(fixture(10), (id) => requests.loadImage("active", id));
  images.observe(fixture(230), (id) => requests.loadImage("queued", id));
  images.move(0, 500);
  await vi.advanceTimersByTimeAsync(20);
  const visible = cache.load("visible");
  images.move(0, 0);
  await vi.advanceTimersByTimeAsync(20);
  expect(fetchImage.mock.calls.map(([uri]) => uri)).toEqual([
    "comment",
    "active",
    "visible",
  ]);
  expect(cancel).toHaveBeenCalledOnce();
  expect(await visible).toBe("visible");
  cache.clear();
});

it("cancels the last image when no nodes remain to refresh", async () => {
  const { cache, requests, fetchImage } = nativeImages();
  void cache.load("comment");
  const images = createEditorImages(requests.cancelImages);
  const destroy = images.observe(fixture(10), (id) =>
    requests.loadImage("removed", id),
  );
  images.move(0, 500);
  await vi.advanceTimersByTimeAsync(20);
  const visible = cache.load("visible");
  expect(fetchImage).toHaveBeenCalledTimes(2);
  destroy();
  await vi.advanceTimersByTimeAsync(20);
  expect(fetchImage).toHaveBeenCalledTimes(3);
  expect(await visible).toBe("visible");
  cache.clear();
});
