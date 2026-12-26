import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { resolvedTask, webUrl } from "../task-view/test-task-view.js";
import { planImport } from "./import-plan.js";
import { buildImportReport } from "./import-report.js";
import { renderImportReport } from "./render-import-report.js";

const ui = makeUi(plainCapabilities);
const { project, columns } = resolvedTask;
const plan = planImport(
  [
    { title: "Fix login", status: "To Do", labels: 2 },
    { title: "Old idea", status: "backlog", labels: 0 },
  ],
  columns,
);
const input = { project, columns, webUrl, plan };

describe("buildImportReport", () => {
  it("previews status remapping and dropped labels without claiming imports", () => {
    const report = buildImportReport({ ...input, outcomes: null });
    expect(report).toMatchObject({
      project: { id: "p1", key: "KAN", name: "Kaneo Web" },
      dryRun: true,
      total: 2,
      imported: 0,
      failed: 0,
      unknownStatuses: ["backlog"],
      remappedStatuses: [{ from: "To Do", to: "to-do" }],
      tasksWithLabels: 1,
      tasks: [
        { status: "to-do", statusName: "To Do", imported: null },
        { status: "backlog", statusName: "Planned", imported: null },
      ],
    });
    const text = renderImportReport(ui, report).join("\n");
    expect(text).toContain("Dry run");
    expect(text).toContain("(backlog)");
    expect(text).toContain("To Do → to-do");
    expect(text).toContain("Labels are not imported");
  });

  it("links only successful imports and fits long errors in the terminal", () => {
    const error = "Assignee is not a member of this workspace. ".repeat(3);
    const report = buildImportReport({
      ...input,
      outcomes: [
        {
          success: true,
          task: { id: "t1", number: 7, title: "Fix login", status: "to-do" },
        },
        { success: false, error, task: { title: "Old idea" } },
      ],
    });
    expect(report).toMatchObject({
      dryRun: false,
      imported: 1,
      failed: 1,
      tasks: [
        {
          imported: true,
          ticketId: "KAN-7",
          url: "https://kaneo.test/dashboard/workspace/ws_1/project/p1/task/t1",
        },
        { imported: false, ticketId: null, url: null, error },
      ],
    });
    const lines = renderImportReport(ui, report);
    expect(lines[3]).toContain("✓  KAN-7");
    expect(lines[4]).toMatch(/✗ .*Old idea .*Assignee .*…$/u);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
  });
});
