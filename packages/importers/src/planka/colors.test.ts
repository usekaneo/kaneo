import { expect, it } from "vite-plus/test";
import { FALLBACK_COLOR, labelColorToHex } from "./colors.js";

it("returns a color for known names and a fallback for inherited names", () => {
  expect(labelColorToHex("pumpkin-orange")).toBe("#ed9223");
  expect(labelColorToHex("constructor")).toBe(FALLBACK_COLOR);
});
