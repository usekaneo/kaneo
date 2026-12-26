import { describe, expect, it } from "vite-plus/test";
import {
  sanitizeProjectKey,
  toColumnSlug,
  toProjectKey,
  uniqueKey,
} from "./keys.js";

describe("toColumnSlug", () => {
  it("normalizes multilingual names and strips punctuation and edge hyphens", () => {
    expect(toColumnSlug("--Готово?! for review--")).toBe("готово-for-review");
  });

  it("returns empty for names with no alphanumerics", () => {
    expect(toColumnSlug("???")).toBe("");
  });
});

describe("toProjectKey", () => {
  it("caps initials at eight whole code points", () => {
    expect(toProjectKey("𠀀abc 𠀁def a b c d e f g")).toBe("𠀀𠀁ABCDEF");
  });

  it("does not split a code point when truncating a single word", () => {
    expect(toProjectKey("𠀀𠀁𠀂𠀃𠀄𠀅𠀆𠀇𠀈")).toBe("𠀀𠀁𠀂𠀃𠀄𠀅𠀆𠀇");
  });

  it("falls back when the name has nothing usable", () => {
    expect(toProjectKey("???")).toBe("PROJ");
  });
});

describe("sanitizeProjectKey", () => {
  it("normalizes source keys to uppercase letters and digits", () => {
    expect(sanitizeProjectKey(" ｗｅｂ-гот_1 ")).toBe("WEBГОТ1");
  });

  it("caps at 16 code points without splitting one", () => {
    expect(sanitizeProjectKey("𠀀".repeat(20))).toBe("𠀀".repeat(16));
  });

  it("returns null when nothing usable is left", () => {
    expect(sanitizeProjectKey("  -_. ")).toBeNull();
    expect(sanitizeProjectKey(null)).toBeNull();
  });
});

describe("uniqueKey", () => {
  it("does not split a code point when suffixing", () => {
    const candidate = "𠀀".repeat(8);
    expect(uniqueKey(candidate, new Set([candidate]))).toBe(
      `${"𠀀".repeat(6)}-2`,
    );
  });
});
