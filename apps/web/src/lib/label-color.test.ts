import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { FALLBACK_LABEL_COLOR, resolveLabelColor } from "./label-color";

afterEach(() => vi.unstubAllGlobals());

describe("resolveLabelColor", () => {
  it("maps Kaneo's named label colors to their CSS variables", () => {
    expect(resolveLabelColor("red")).toBe("var(--color-red-600)");
  });

  it("preserves custom hex colors imported from external systems", () => {
    expect(resolveLabelColor("#e83855")).toBe("#e83855");
    expect(resolveLabelColor("#ABC")).toBe("#ABC");
  });

  it("accepts non-hex colors only when supported by the browser", () => {
    const color = "rgb(232 56 85)";
    vi.stubGlobal("CSS", {
      supports: (property: string, value: string) =>
        property === "color" && value === color,
    });

    expect(resolveLabelColor(color)).toBe(color);
    expect(resolveLabelColor("not a color")).toBe(FALLBACK_LABEL_COLOR);
  });
});
