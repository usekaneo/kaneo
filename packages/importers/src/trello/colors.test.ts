import { describe, expect, it } from "vite-plus/test";
import { FALLBACK_LABEL_COLOR, trelloLabelColor } from "./colors.js";

describe("trelloLabelColor", () => {
  it("maps named colors to hex", () => {
    expect(trelloLabelColor("green")).toBe("#4bce97");
    expect(trelloLabelColor("sky_dark")).toBe("#227d9b");
    expect(trelloLabelColor("pink_light")).toBe("#fdd0ec");
  });

  it("falls back for missing or unknown colors", () => {
    expect(trelloLabelColor(undefined)).toBe(FALLBACK_LABEL_COLOR);
    expect(trelloLabelColor("ping_light")).toBe(FALLBACK_LABEL_COLOR);
    expect(trelloLabelColor("constructor")).toBe(FALLBACK_LABEL_COLOR);
  });
});
