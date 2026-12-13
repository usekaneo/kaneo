import { expect, it, vi } from "vite-plus/test";
import { createImageViewport } from "./image-viewport";

it("loads only nearby images, retires distant ones and unsubscribes", () => {
  const viewport = createImageViewport();
  const top = vi.fn();
  const end = vi.fn();
  viewport.observe(20, 200, top);
  viewport.move(0, 800);
  const stop = viewport.observe(2040, 240, end);
  expect(top.mock.calls).toEqual([[false], [true]]);
  expect(end.mock.calls).toEqual([[false]]);
  viewport.move(1100, 800);
  viewport.move(1200, 800);
  expect(top.mock.calls).toEqual([[false], [true], [false]]);
  expect(end.mock.calls).toEqual([[false], [true]]);
  stop();
  viewport.move(0, 800);
  expect(end).toHaveBeenCalledTimes(2);
  expect(top).toHaveBeenLastCalledWith(true);
});
