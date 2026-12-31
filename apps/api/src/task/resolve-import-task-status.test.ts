import { describe, expect, it } from "vite-plus/test";
import { resolveImportTaskStatus } from "./resolve-import-task-status";

const columns = [
  { slug: "to-do", name: "Ready to Start" },
  { slug: "done", name: "Fertig ✨" },
];

describe("resolveImportTaskStatus", () => {
  it("normalizes a padded localized name", () => {
    expect(resolveImportTaskStatus(" FERTIG ", columns)).toEqual({
      status: "done",
    });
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
  it("accepts an exact name despite colliding aliases", () => {
    expect(
      resolveImportTaskStatus("QA-", [
        { slug: "qa-plus", name: "QA+" },
        { slug: "qa-minus", name: "QA-" },
      ]),
    ).toEqual({ status: "qa-minus" });
  });
  it("rejects duplicate exact display names", () => {
    expect(
      resolveImportTaskStatus("QA+", [
        { slug: "qa-plus", name: "QA+" },
        { slug: "other", name: "QA+" },
      ]),
    ).toHaveProperty("error");
  });
  it("rejects an ambiguous normalized alias", () => {
    expect(
      resolveImportTaskStatus(" QA+ ", [
        { slug: "qa-plus", name: "QA+" },
        { slug: "qa-minus", name: "QA-" },
      ]),
    ).toHaveProperty("error");
  });
});
