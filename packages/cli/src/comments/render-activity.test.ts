import { describe, expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import type { ActivityEntry } from "./describe-activity.js";
import { renderActivity } from "./render-activity.js";

const ui = makeUi(plainCapabilities);

const now = new Date(2026, 9, 8, 15, 0);

const entry = (overrides: Partial<ActivityEntry>): ActivityEntry => ({
  id: "a1",
  type: "created",
  actor: { id: "u1", name: "Ada Lovelace" },
  message: "created the task",
  summary: "created the task",
  detail: null,
  createdAt: new Date(2026, 9, 5, 9, 0).toISOString(),
  ...overrides,
});

const view = {
  label: "KAN-3",
  title: "Fix login redirect",
  url: "https://kaneo.test/task/1",
  more: false,
  now,
};

describe("renderActivity", () => {
  it("lists events with relative times and actors", () => {
    expect(
      renderActivity(ui, {
        ...view,
        entries: [
          entry({ actor: null }),
          entry({
            id: "a3",
            type: "comment",
            actor: { id: "u2", name: "Grace Hopper" },
            summary: "commented",
            detail: "Looks good",
            createdAt: new Date(2026, 9, 8, 12, 0).toISOString(),
          }),
        ],
      }).slice(3, -1),
    ).toEqual([
      "  3d ago  Someone created the task",
      "  3h ago  Grace Hopper commented: Looks good",
    ]);
  });

  it("truncates long events to the terminal width", () => {
    const lines = renderActivity(ui, {
      ...view,
      more: true,
      entries: [
        entry({
          type: "comment",
          summary: "commented",
          detail: "x ".repeat(80),
        }),
      ],
    });
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(80);
    expect(lines[3]).toContain("--limit");
    expect(lines[5]?.endsWith("…")).toBe(true);
  });
});
