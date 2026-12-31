import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { resolvedTask, webUrl } from "../task-view/test-task-view.js";
import { toProjectView } from "./project-view.js";
import { renderProjectView } from "./render-project-view.js";

const description =
  "<p>The   web &amp; CLI.</p>\r\n\r\n<p>Ship first.<br/>QA<br/>Deploy<br/>Hidden</p>";
const statuses = [
  "to-do",
  "to-do",
  "in-progress",
  "in-progress",
  "planned",
  "done",
  "done",
  "retired",
];
const view = toProjectView(
  { ...resolvedTask.project, description },
  [...resolvedTask.columns].reverse(),
  { tasks: statuses.map((status) => ({ status })), total: 9 },
  webUrl,
);

it("returns the full project and ordered counts excluding unknown statuses", () => {
  expect(view).toEqual({
    id: "p1",
    key: "KAN",
    name: "Kaneo Web",
    description,
    url: "https://kaneo.test/dashboard/workspace/ws_1/project/p1/board",
    totalTasks: 9,
    columns: [
      { slug: "planned", name: "Backlog", isFinal: false, taskCount: 1 },
      { slug: "to-do", name: "To Do", isFinal: false, taskCount: 2 },
      {
        slug: "in-progress",
        name: "In Progress",
        isFinal: false,
        taskCount: 2,
      },
      { slug: "done", name: "Done", isFinal: true, taskCount: 2 },
    ],
  });
});

describe("renderProjectView", () => {
  it("limits the HTML preview and shows the distribution of counted tasks", () => {
    const lines = renderProjectView(makeUi(plainCapabilities), {
      ...view,
      taskLimit: 1000,
    });
    expect(lines.slice(4, 10)).toEqual([
      "  The web & CLI.",
      "",
      "  Ship first.",
      "  QA",
      "  Deploy",
      "  …",
    ]);
    expect(lines).toContain("  ● Backlog      1  ▰▰▰▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱");
    expect(lines).toContain("  ● In Progress  2  ▰▰▰▰▰▰▱▱▱▱▱▱▱▱▱▱▱▱▱▱");
    expect(lines).toContain("  2 more tasks are planned or archived.");
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
  });

  it("drops narrow bars but still warns when counts are capped", () => {
    const ui = makeUi({ ...plainCapabilities, columns: 20 });
    const lines = renderProjectView(ui, {
      ...view,
      totalTasks: 1500,
      taskLimit: 1000,
    });
    expect(lines).toContain("  ● In Progress  2");
    expect(lines).toContain("  Counts cover the first 1000 tasks.");
  });
});
