import { describe, expect, it } from "vite-plus/test";
import { getCalendarLabelOptions } from "./get-calendar-label-options";

describe("getCalendarLabelOptions", () => {
  it("keeps project-only and workspace choices distinct and sorts by display name", () => {
    expect(
      getCalendarLabelOptions([
        { id: "local", name: "Release (project only)", color: "red" },
        { id: "release", name: "Release", color: "gray" },
        { id: "alpha", name: "Alpha", color: "teal" },
      ]),
    ).toEqual([
      { value: "alpha", label: "Alpha", color: "teal" },
      { value: "release", label: "Release", color: "gray" },
      { value: "local", label: "Release (project only)", color: "red" },
    ]);
  });
});
