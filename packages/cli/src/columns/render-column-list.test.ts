import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import type { ColumnJson } from "./column-json.js";
import { renderColumnList } from "./render-column-list.js";

const ui = (columns: number) => makeUi({ ...plainCapabilities, columns });

const column = (
  position: number,
  name: string,
  slug: string,
  taskCount: number | null,
  isFinal = false,
): ColumnJson => ({
  id: `c${position}`,
  projectId: "p_kan",
  name,
  slug,
  position,
  icon: null,
  color: null,
  isFinal,
  taskCount,
});

const view = {
  projectName: "Kaneo Web",
  projectSlug: "kan",
  projectUrl: "https://kaneo.test/p",
  columns: [
    column(0, "To Do", "to-do", 6),
    column(1, "In Progress", "in-progress", null),
    column(5, "Done", "done", 0, true),
  ],
};

describe("renderColumnList", () => {
  it("numbers in board order and distinguishes a zero count from an unknown one", () => {
    const lines = renderColumnList(ui(80), view);
    expect(lines[3]).toMatch(/1 .*To Do.*6 tasks/);
    expect(lines[4]).toContain("In Progress");
    expect(lines[4]).not.toContain("task");
    expect(lines[5]).toMatch(/3 .*Done.*final.*0 tasks/);
  });

  it("drops the slug and count before the name in narrow terminals", () => {
    const lines = renderColumnList(ui(24), view);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(24);
    expect(lines[3]).toBe("    1  ● To Do");
  });
});
