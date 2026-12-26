import { expect, it } from "vite-plus/test";
import { resolveProjectView, tasksViewFor } from "./project-views";

it("applies the list preference only on the board route", () => {
  expect(resolveProjectView("board", "list")).toBe("list");
  expect(resolveProjectView("calendar", "list")).toBe("calendar");
});

it("returns to the last task layout, falling back to board or list", () => {
  expect(tasksViewFor("calendar", "list", [])).toBe("calendar");
  expect(tasksViewFor("board", "list", [])).toBe("list");
  const gantt = "plugin:gantt:timeline" as const;
  expect(tasksViewFor(gantt, "list", ["plugin:other:chart"])).toBe("list");
});
