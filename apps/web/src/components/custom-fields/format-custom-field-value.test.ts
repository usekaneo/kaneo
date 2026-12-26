import { describe, expect, it } from "vite-plus/test";
import { formatCustomFieldValue } from "./format-custom-field-value";

describe("formatCustomFieldValue", () => {
  it("returns null for empty values and booleans", () => {
    expect(formatCustomFieldValue("text", " ", "short")).toBeNull();
    expect(formatCustomFieldValue("multiselect", "[]", "short")).toBeNull();
    expect(formatCustomFieldValue("boolean", "true", "short")).toBeNull();
  });

  it("formats dates as local calendar days", () => {
    expect(formatCustomFieldValue("date", "2026-10-22", "short")?.text).toMatch(
      /22/,
    );
    expect(
      formatCustomFieldValue("date", "2026-10-22", "medium")?.text,
    ).toMatch(/2026/);
  });

  it("keeps unparseable dates as typed", () => {
    expect(formatCustomFieldValue("date", "soon", "short")?.text).toBe("soon");
  });
});
