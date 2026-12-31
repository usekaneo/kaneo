import { describe, expect, it } from "vite-plus/test";
import { kaneoColorToHex } from "./colors.js";

describe("kaneoColorToHex", () => {
  it("normalizes hex values", () => {
    expect(kaneoColorToHex("#ABCDEF")).toBe("#abcdef");
    expect(kaneoColorToHex("#abc")).toBe("#aabbcc");
    expect(kaneoColorToHex("#abcd")).toBe("#aabbcc");
    expect(kaneoColorToHex("#11223344")).toBe("#112233");
  });

  it("falls back to gray for unknown values", () => {
    expect(kaneoColorToHex("constructor")).toBe("#6b7280");
    expect(kaneoColorToHex("var(--color-sky-500)")).toBe("#6b7280");
    expect(kaneoColorToHex(null)).toBe("#6b7280");
  });
});
