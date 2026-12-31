import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { type LabelListRow, renderLabelList } from "./render-label-list.js";

const ui = (columns = 80) => makeUi({ ...plainCapabilities, columns });

const rows: ReadonlyArray<LabelListRow> = [
  { id: "l1", name: "Bug", color: "red", tasks: 3, deleting: false },
  { id: "l2", name: "Docs", color: "#00ff00", tasks: 1, deleting: false },
  { id: "l3", name: "Old", color: "gray", tasks: 0, deleting: true },
];

describe("renderLabelList", () => {
  it("shows a chip, the name and how many tasks use it", () => {
    expect(renderLabelList(ui(), rows)).toEqual([
      "",
      "  ●  Bug              3 tasks",
      "  ●  Docs              1 task",
      "  ●  Old · deleting  no tasks",
      "",
    ]);
  });

  it("drops the count before truncating names on narrow terminals", () => {
    const lines = renderLabelList(ui(20), rows);
    expect(lines[1]).toBe("  ●  Bug");
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(20);
  });
});
