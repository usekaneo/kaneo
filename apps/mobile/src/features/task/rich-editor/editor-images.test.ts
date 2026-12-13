import { afterEach, expect, it, vi } from "vite-plus/test";
import { createEditorImages } from "./editor-images";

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
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) =>
    setTimeout(fn, 16),
  );
  vi.stubGlobal("window", { scrollY: 0 });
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
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) =>
    setTimeout(fn, 16),
  );
  vi.stubGlobal("window", { scrollY: 0 });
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
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) =>
    setTimeout(fn, 16),
  );
  vi.stubGlobal("window", { scrollY: 0 });
  const cancel = vi.fn(async (_id: number) => {});
  const images = createEditorImages(cancel);
  const top = fixture(10);
  const bottom = fixture(2000);
  const removed = fixture(2300);
  let reply!: (data: string) => void;
  const slow = new Promise<string>((resolve) => {
    reply = resolve;
  });
  const load = vi.fn(async (_id: number) => "new").mockReturnValueOnce(slow);
  images.observe(top, async () => "top");
  images.observe(bottom, load);
  const destroy = images.observe(removed, () => slow);
  images.move(1900, 2600);
  await vi.advanceTimersByTimeAsync(20);
  images.move(0, 400);
  destroy();
  await vi.advanceTimersByTimeAsync(16);
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(cancel).toHaveBeenCalledWith(load.mock.calls[0][0]);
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
