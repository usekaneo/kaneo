import { describe, expect, it } from "vite-plus/test";
import { resolveImportTaskStatus } from "./resolve-import-task-status";

const columns = [
  { slug: "to-do", name: "Ready to Start" },
  { slug: "done", name: "Fertig ✨" },
];

describe("resolveImportTaskStatus", () => {
  it("normalizes whitespace and case on a renamed column", () => {
    expect(resolveImportTaskStatus(" READY TO START ", columns)).toEqual({
      status: "to-do",
    });
  });
  it("supports non-English column names", () => {
    expect(resolveImportTaskStatus("FERTIG", columns)).toEqual({
      status: "done",
    });
  });
  it("prefers an exact slug over another column's display name", () => {
    expect(
      resolveImportTaskStatus("to-do", [
        ...columns,
        { slug: "other", name: "To Do" },
      ]),
    ).toEqual({ status: "to-do" });
  });
  it.each(["to-do", "planned", "archived"])(
    "prefers the canonical status %s over an exact display name",
    (status) =>
      expect(
        resolveImportTaskStatus(status, [
          ...columns,
          { slug: "other", name: status },
        ]),
      ).toEqual({ status }),
  );
  it.each([
    ["QA+", "qa-plus"],
    ["QA-", "qa-minus"],
  ])("resolves the exact name %s despite colliding aliases", (name, slug) => {
    expect(
      resolveImportTaskStatus(name, [
        { slug: "qa-plus", name: "QA+" },
        { slug: "qa-minus", name: "QA-" },
      ]),
    ).toEqual({ status: slug });
  });
  it("rejects duplicate exact display names", () => {
    expect(
      resolveImportTaskStatus("QA+", [
        { slug: "qa-plus", name: "QA+" },
        { slug: "other", name: "QA+" },
      ]),
    ).toHaveProperty("error");
  });
  it.each(["qa", " QA+ "])(
    "rejects the ambiguous normalized alias %s",
    (status) =>
      expect(
        resolveImportTaskStatus(status, [
          { slug: "qa-plus", name: "QA+" },
          { slug: "qa-minus", name: "QA-" },
        ]),
      ).toHaveProperty("error"),
  );
  it("rejects ambiguous display names", () => {
    expect(
      resolveImportTaskStatus("ready-to-start", [
        ...columns,
        { slug: "other", name: "Ready to start" },
      ]),
    ).toHaveProperty("error");
  });
});
