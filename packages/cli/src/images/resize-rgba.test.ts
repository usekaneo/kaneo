import { describe, expect, it } from "vite-plus/test";
import { resizeRgba } from "./resize-rgba.js";

describe("resizeRgba", () => {
  it("averages only visible colors and preserves their alpha coverage", () => {
    const image = {
      width: 2,
      height: 2,
      data: new Uint8Array([
        0, 0, 0, 255, 200, 100, 80, 255, 0, 0, 255, 0, 0, 0, 255, 0,
      ]),
    };
    expect([...resizeRgba(image, 1, 1).data]).toEqual([100, 50, 40, 128]);
  });

  it("repeats pixels when it has to scale up", () => {
    const image = { width: 1, height: 1, data: new Uint8Array([1, 2, 3, 4]) };
    expect([...resizeRgba(image, 2, 1).data]).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
  });

  it("returns the same image when the size already matches", () => {
    const image = { width: 1, height: 1, data: new Uint8Array([1, 2, 3, 4]) };
    expect(resizeRgba(image, 1, 1)).toBe(image);
  });
});
