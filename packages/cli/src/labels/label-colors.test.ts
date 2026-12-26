import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import {
  defaultLabelColor,
  LABEL_PALETTE,
  labelColorHex,
  labelColorName,
  parseLabelColor,
} from "./label-colors.js";

describe("labelColorHex", () => {
  it("normalizes hex colors and drops alpha", () => {
    expect(labelColorHex("#f60c")).toBe("#ff6600");
    expect(labelColorHex("#ff660080")).toBe("#ff6600");
  });
});

describe("parseLabelColor", () => {
  it("stores palette names as the keys the web app uses", () => {
    const key = Result.getOrThrow(parseLabelColor(" Lavender "));
    expect(key).toBe("purple");
    expect(labelColorName(key)).toBe("lavender");
    expect(Result.getOrThrow(parseLabelColor("dark-gray"))).toBe("dark-gray");
  });

  it("accepts hex with or without the hash", () => {
    expect(Result.getOrThrow(parseLabelColor("E7000B"))).toBe("#e7000b");
    expect(Result.getOrThrow(parseLabelColor("#abc"))).toBe("#aabbcc");
  });

  it("rejects unknown names and alpha on input", () => {
    expect(Result.isFailure(parseLabelColor("blurple"))).toBe(true);
    expect(Result.isFailure(parseLabelColor("#ff660080"))).toBe(true);
  });
});

describe("defaultLabelColor", () => {
  it("is stable for the same name", () => {
    expect(defaultLabelColor("Bug", [])).toBe(defaultLabelColor("bug", []));
  });

  it("prefers palette colors no label uses yet", () => {
    const used = LABEL_PALETTE.slice(1).map((color) => color.key);
    expect(defaultLabelColor("Else", [...used.slice(1), "#79716b"])).toBe(
      LABEL_PALETTE[1]?.key,
    );
  });

  it("still picks a palette color when every one is taken", () => {
    const all = LABEL_PALETTE.map((color) => color.key);
    expect(all).toContain(defaultLabelColor("Bug", all));
  });
});
