import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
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

const ui = (columns = 80) => makeUi({ ...plainCapabilities, columns });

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
  it("shows whole comment bodies in full mode", () => {
    const lines = renderTaskSections(ui(), {
      task: json({}, Number.POSITIVE_INFINITY),
      commentTotal: 5,
      now: viewNow,
      full: true,
    });
    expect(lines).toContain("  Comments");
    expect(lines).toContain("      • and API keys?");
    expect(lines.some((line) => line.includes("more, run"))).toBe(false);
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
    const lines = render(
      json({
        relations: failed("boom"),
        links: failed("boom"),
        fields: failed("boom"),
        comments: failed("boom"),
      }),
      0,
    );
    expect(lines.filter(Boolean)).toEqual([
      "  Relations could not load",
      "  Links could not load",
      "  Custom fields could not load",
      "  Comments could not load",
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
      4,
      40,
    );
    expect(lines).toContain("      (empty)");
    expect(lines.filter((line) => line.includes("xxxx"))).toHaveLength(3);
    expect(lines.join("\n")).toContain("kaneo comment list KAN-12");
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(40);
  });
});
