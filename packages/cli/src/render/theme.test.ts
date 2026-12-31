import { describe, expect, it } from "vite-plus/test";
import { makeTheme, themeCodes } from "./theme.js";

describe("makeTheme", () => {
  it("closes only what it opens so styles nest", () => {
    const theme = makeTheme(1);
    expect(theme.strong(`a ${theme.danger("b")} c`)).toBe(
      "\u001b[1ma \u001b[31mb\u001b[39m c\u001b[22m",
    );
  });
});

describe("themeCodes", () => {
  it("is empty without color", () => {
    expect(themeCodes(0)).toEqual({
      bold: "",
      muted: "",
      success: "",
      danger: "",
    });
  });
});
