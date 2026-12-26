import { describe, expect, it } from "vite-plus/test";
import { Schema } from "effect";
import { AssignedTask } from "../../api/schemas.js";
import { plainCapabilities } from "../../render/capabilities.js";
import { makeUi } from "../../render/ui.js";
import { stringWidth } from "../../render/width.js";
import { renderMine, toMineTaskJson } from "./mine.js";

const ui = (columns: number) => makeUi({ ...plainCapabilities, columns });

const now = new Date(2026, 9, 8, 12, 0);

function assigned(
  number: number,
  title: string,
  overrides: Partial<AssignedTask> = {},
): AssignedTask {
  return {
    id: `t${number}`,
    projectId: "p_kan",
    number,
    title,
    status: "in-progress",
    statusName: "In Progress",
    priority: "high",
    dueDate: new Date(2026, 9, 8, 12).toISOString(),
    projectName: "Kaneo Web",
    projectSlug: "kan",
    ...overrides,
  };
}

const webUrl = "https://kaneo.test";

describe("toMineTaskJson", () => {
  it("adds the ticket ID, workspace and link and falls back to the status slug", () => {
    const task = assigned(1, "Fix login", { statusName: null });
    expect(toMineTaskJson(task, "ws_1", webUrl)).toEqual({
      id: "t1",
      ticketId: "KAN-1",
      number: 1,
      title: "Fix login",
      status: "in-progress",
      statusName: "in-progress",
      priority: "high",
      dueDate: new Date(2026, 9, 8, 12).toISOString(),
      projectId: "p_kan",
      projectName: "Kaneo Web",
      projectSlug: "kan",
      workspaceId: "ws_1",
      url: "https://kaneo.test/dashboard/workspace/ws_1/project/p_kan/task/t1",
    });
  });
});

describe("renderMine", () => {
  it("shows a picked calendar day and keeps the original instant and zone in JSON", () => {
    const dates = {
      dueDate: "2026-10-07T10:00:00.000Z",
      dueDateTimeZone: "Pacific/Kiritimati",
    };
    const decoded = Schema.decodeUnknownSync(AssignedTask)({
      ...assigned(1, "Fix login"),
      ...dates,
    });
    const task = toMineTaskJson(decoded, "ws_1", webUrl);
    const renderAt = (instant: string) =>
      renderMine(
        ui(100),
        [
          {
            workspaceId: "ws_1",
            workspaceName: "Acme",
            tasks: [task],
            total: 1,
          },
        ],
        new Date(instant),
      ).join("\n");
    expect(renderAt("2026-10-08T09:59:59Z")).toContain("◷ Today");
    expect(renderAt("2026-10-08T10:00:00Z")).toContain("◷ Yesterday");
    expect(task).toMatchObject(dates);
  });

  it("fits workspace totals in 50 columns and skips empty workspaces", () => {
    const lines = renderMine(
      ui(50),
      [
        {
          workspaceId: "ws_1",
          workspaceName: "Acme Studio",
          tasks: [
            toMineTaskJson(
              assigned(1, "Fix login redirect after device sign in"),
              "ws_1",
              webUrl,
            ),
          ],
          total: 2,
        },
        {
          workspaceId: "ws_2",
          workspaceName: "Side Project",
          tasks: [],
          total: 0,
        },
        {
          workspaceId: "ws_3",
          workspaceName: "Client Work",
          tasks: [
            toMineTaskJson(assigned(4, "Dark mode polish"), "ws_3", webUrl),
          ],
          total: 1,
        },
      ],
      now,
    );
    expect(
      lines.filter((line) => line.startsWith("  ") && !line.startsWith("    ")),
    ).toEqual(["  Acme Studio · 2 open", "  Client Work · 1 open"]);
    expect(lines[2]).toMatch(/KAN-1 .*…\s+● In Progress/u);
    expect(lines[6]).toContain("KAN-4");
    expect(lines.join("\n")).toContain("and 1 more");
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(50);
  });
});
