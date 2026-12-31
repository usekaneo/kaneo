// @vitest-environment jsdom
import { PLUGIN_HOST_GLOBAL } from "@kaneo/plugin-sdk";
import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import definition from "./web.js";

const [timeline] = definition.projectViews ?? [];

function task(overrides: Partial<PluginTask>): PluginTask {
  return {
    id: "task",
    projectId: "project",
    number: 1,
    title: "Task",
    description: null,
    status: "to-do",
    priority: null,
    assigneeId: null,
    assigneeName: null,
    startDate: null,
    dueDate: null,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Gantt timeline layout", () => {
  it("covers the board and the backlog's planned tasks, with the week start in Display", () => {
    expect(timeline).toMatchObject({
      id: "timeline",
      shortcut: "g",
      scope: "schedule",
    });
    vi.stubGlobal(PLUGIN_HOST_GLOBAL, {
      ui: {
        WeekStartControl: () => createElement("button", null, "Week start"),
      },
    });
    const display = timeline?.display;
    if (!display) throw new Error("Missing timeline display");
    const view = render(
      createElement(display, { workspaceId: "w", projectId: "p" }),
    );
    expect(view.getByRole("button", { name: "Week start" })).toBeDefined();
  });

  it("counts only the tasks the timeline can place", () => {
    const countsTask = timeline?.countsTask;
    expect(countsTask?.(task({ dueDate: "2026-09-01T00:00:00.000Z" }))).toBe(
      true,
    );
    expect(countsTask?.(task({ startDate: "2026-09-01" }))).toBe(true);
    expect(countsTask?.(task({ startDay: "2026-09-01" }))).toBe(true);
    expect(countsTask?.(task({ dueDay: "2026-09-01" }))).toBe(true);
    expect(countsTask?.(task({}))).toBe(false);
    expect(countsTask?.(task({ startDate: "bad", dueDate: "bad" }))).toBe(
      false,
    );
  });
});
