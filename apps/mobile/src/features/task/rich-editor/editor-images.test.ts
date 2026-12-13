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
  const images = createEditorImages();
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
  const images = createEditorImages();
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
