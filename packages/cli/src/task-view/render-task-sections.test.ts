import { describe, expect, it } from "vite-plus/test";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { renderTaskSections } from "./render-task-sections.js";
import { failed, loaded } from "./section-result.js";
import { type TaskViewJson, toTaskViewJson } from "./task-view-json.js";
import type { TaskViewSections } from "./task-view-sections.js";
import {
  commentsFixture,
  projectSlugsFixture,
  resolvedTask,
  sectionsFixture,
  viewNow,
  webUrl,
} from "./test-task-view.js";

const ui = (columns = 80) =>
  makeUi({
    color: 0,
    unicode: true,
    hyperlinks: false,
    animate: false,
    columns,
  });

const json = (
  sections: Partial<TaskViewSections> = {},
  commentLimit = 3,
): TaskViewJson =>
  toTaskViewJson({
    resolved: resolvedTask,
    sections: { ...sectionsFixture, ...sections },
    projectSlugs: projectSlugsFixture,
    webUrl,
    commentLimit,
    now: viewNow,
  });

const render = (task: TaskViewJson, commentTotal = 5, columns = 80) =>
  renderTaskSections(ui(columns), { task, commentTotal, now: viewNow });

describe("renderTaskSections", () => {
  it("titles the section Comments when every comment is shown", () => {
    const lines = render(json({}, Number.POSITIVE_INFINITY));
    expect(lines).toContain("  Comments");
    expect(lines.some((line) => line.includes("more, run"))).toBe(false);
  });

  it("shows whole comment bodies in full mode", () => {
    const lines = renderTaskSections(ui(), {
      task: json({}, Number.POSITIVE_INFINITY),
      commentTotal: 5,
      now: viewNow,
      full: true,
    });
    const last = lines.lastIndexOf("    Grace Hopper · 1h ago");
    expect(lines.slice(last)).toEqual([
      "    Grace Hopper · 1h ago",
      "      Looks good. One question:",
      "",
      "      • do we still need the fallback?",
      "      • can we drop the retry?",
      "      • what about older servers?",
      "      • and API keys?",
      "",
    ]);
  });

  it("leaves out sections without content", () => {
    expect(
      render(
        json({
          relations: loaded([]),
          links: loaded([]),
          fields: loaded([
            {
              fieldId: "f1",
              value: "[]",
              fieldName: "Platforms",
              fieldType: "multiselect",
              fieldPosition: 0,
            },
          ]),
          comments: loaded([]),
        }),
        0,
      ),
    ).toEqual([]);
  });

  it("shows one muted line for each section that could not load", () => {
    expect(
      render(
        json({
          relations: failed("boom"),
          links: failed("boom"),
          fields: failed("boom"),
          comments: failed("boom"),
        }),
        0,
      ),
    ).toEqual([
      "  Relations could not load",
      "",
      "  Links could not load",
      "",
      "  Custom fields could not load",
      "",
      "  Comments could not load",
      "",
    ]);
  });

  it("marks empty comments and limits long words to three preview lines", () => {
    const comment = commentsFixture[0];
    if (!comment) throw new Error("missing fixture");
    const lines = render(
      json({
        comments: loaded([
          { ...comment, id: "e", content: "  " },
          { ...comment, id: "l", content: "x".repeat(200) },
        ]),
      }),
      2,
      40,
    );
    expect(lines).toContain("      (empty)");
    expect(lines.filter((line) => line.includes("xxxx"))).toHaveLength(3);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(40);
  });

  it("fits every line at narrow widths", () => {
    for (const columns of [40, 60]) {
      for (const line of render(json(), 5, columns)) {
        expect(stringWidth(line)).toBeLessThanOrEqual(columns);
      }
    }
  });
});
