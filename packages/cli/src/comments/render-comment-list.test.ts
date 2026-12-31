import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { toCommentJson } from "./comment-json.js";
import { renderCommentList } from "./render-comment-list.js";

const ui = makeUi(plainCapabilities);

const now = new Date(2026, 9, 8, 15, 0);

const comment = toCommentJson({
  id: "c1",
  taskId: "t1",
  user: null,
  userId: null,
  content: "First pass is up.\n\n- check the **redirect**",
  createdAt: new Date(2026, 9, 7, 9).toISOString(),
  updatedAt: new Date(2026, 9, 7, 9, 0, 0, 400).toISOString(),
});

const view = {
  label: "KAN-3",
  title: "Fix login redirect",
  url: "https://kaneo.test/task/1",
  now,
};

describe("renderCommentList", () => {
  it("lists comments oldest first with author, time and id", () => {
    expect(
      renderCommentList(ui, {
        ...view,
        total: 5,
        comments: [
          comment,
          toCommentJson({
            id: "c2",
            taskId: "t1",
            userId: "u2",
            user: { name: "Grace Hopper" },
            content: "Looks good",
            createdAt: new Date(2026, 9, 8, 14, 15).toISOString(),
            updatedAt: new Date(2026, 9, 8, 14, 30).toISOString(),
          }),
        ],
      }),
    ).toEqual([
      "",
      "  KAN-3 Fix login redirect · 5 comments",
      "",
      "  Showing the latest 2 of 5. Pass --limit to see more.",
      "",
      "  Someone · Yesterday  c1",
      "    First pass is up.",
      "",
      "    • check the redirect",
      "",
      "  Grace Hopper · 45m ago · edited  c2",
      "    Looks good",
      "",
    ]);
  });

  it("wraps long comments to the terminal width", () => {
    const lines = renderCommentList(ui, {
      ...view,
      total: 1,
      comments: [{ ...comment, content: "word ".repeat(60) }],
    });
    expect(lines.length).toBeGreaterThan(6);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
  });
});
