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

it("reports only the native scroll slice relative to the expanding editor", () => {
  const viewport = createImageViewport();
  const notify = vi.fn();
  const stop = viewport.observeEditor(notify);
  viewport.move(0, 800);
  expect(notify).not.toHaveBeenCalled();
  viewport.editorLayout(600, 5000);
  expect(notify).toHaveBeenLastCalledWith(0, 440);
  viewport.move(3000, 800);
  expect(notify).toHaveBeenLastCalledWith(2160, 3440);
  viewport.resize(400);
  expect(notify).toHaveBeenLastCalledWith(2160, 3040);
  viewport.editorLayout(900, 6000);
  expect(notify).toHaveBeenLastCalledWith(1860, 2740);
  viewport.move(8000, 400);
  expect(notify).toHaveBeenLastCalledWith(0, 0);
  notify.mockClear();
  viewport.move(8100, 400);
  expect(notify).not.toHaveBeenCalled();
  viewport.updateEditor(true);
  expect(notify).toHaveBeenCalledWith(0, 0);
  stop();
  notify.mockClear();
  viewport.move(0, 800);
  expect(notify).not.toHaveBeenCalled();
});
