import { describe, expect, it } from "vite-plus/test";
import { isJsonFile, parseTasksImport } from "./tasks-import-file";

describe("parseTasksImport", () => {
  it("reads JSON with a leading byte order mark", () => {
    expect(parseTasksImport('\uFEFF{"tasks":[{"title":"Ship"}]}')).toEqual([
      { title: "Ship" },
    ]);
  });

  it("returns null when the file has no tasks array", () => {
    expect(parseTasksImport(JSON.stringify({ tasks: "nope" }))).toBeNull();
    expect(parseTasksImport(JSON.stringify([]))).toBeNull();
    expect(parseTasksImport("null")).toBeNull();
  });
});

describe("isJsonFile", () => {
  it("accepts JSON by type or extension", () => {
    expect(isJsonFile({ name: "a.txt", type: "application/json" })).toBe(true);
    expect(isJsonFile({ name: "Tasks.JSON", type: "" })).toBe(true);
    expect(isJsonFile({ name: "tasks.csv", type: "text/csv" })).toBe(false);
  });
});
