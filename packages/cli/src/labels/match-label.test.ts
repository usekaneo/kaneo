import { describe, expect, it } from "vite-plus/test";
import { findNameClash, labelUsage, workspaceLabels } from "./match-label.js";
import { taskLabel, workspaceLabel } from "./test-labels.js";

const bug = workspaceLabel("l_bug", "Bug", { color: "red" });
const docs = workspaceLabel("l_docs", "Docs");

describe("workspaceLabels and labelUsage", () => {
  const labels = [
    bug,
    docs,
    taskLabel("c1", "Bug", "t1"),
    taskLabel("c2", "Bug", "t2"),
    taskLabel("c3", "Docs", "t1"),
  ];

  it("counts task copies separately from workspace definitions", () => {
    expect(workspaceLabels(labels)).toEqual([bug, docs]);
    const usage = labelUsage(labels);
    expect(usage.get("Bug")).toBe(2);
    expect(usage.get("Docs")).toBe(1);
  });
});

describe("findNameClash", () => {
  it("finds another workspace label with the same name in any case", () => {
    expect(findNameClash([bug, docs], "docs", bug)).toEqual({
      kind: "workspace",
      label: docs,
    });
    expect(findNameClash([bug, docs], "bug", bug)).toBeNull();
  });

  it("finds tasks that already carry the new name next to the old one", () => {
    const labels = [
      bug,
      taskLabel("c1", "Bug", "t1"),
      taskLabel("c2", "Defect", "t1"),
      taskLabel("c3", "Defect", "t2"),
    ];
    expect(findNameClash(labels, "Defect", bug)).toEqual({ kind: "task" });
    expect(findNameClash(labels, "Issue", bug)).toBeNull();
  });
});
