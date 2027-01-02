import { expect, it } from "vite-plus/test";
import type Task from "@/types/task";
import { sortTasks } from "./sort-tasks";

it("orders selected days before comparing their timestamp order", () => {
  const monday = {
    dueDate: "2026-10-18T10:00:00.000Z",
    dueDateTimeZone: "Pacific/Kiritimati",
  } as Task;
  const sunday = {
    dueDate: "2026-10-18T11:00:00.000Z",
    dueDateTimeZone: "Pacific/Pago_Pago",
  } as Task;
  expect(
    sortTasks([monday, sunday], { field: "dueDate", direction: "asc" }),
  ).toEqual([sunday, monday]);
});

it.each(["asc", "desc"] as const)(
  "keeps tasks without a start date last when sorting %s",
  (direction) => {
    const none = { id: "none", startDate: null } as Task;
    const early = { id: "early", startDate: "2026-10-01T00:00:00Z" } as Task;
    const late = { id: "late", startDate: "2026-10-09T00:00:00Z" } as Task;
    const dated = direction === "asc" ? [early, late] : [late, early];
    expect(
      sortTasks([none, late, early], { field: "startDate", direction }),
    ).toEqual([...dated, none]);
  },
);

it("puts the most recently updated task first when descending", () => {
  const old = { id: "old", updatedAt: "2026-10-01T08:00:00Z" } as Task;
  const recent = { id: "recent", updatedAt: "2026-10-01T09:00:00Z" } as Task;
  expect(
    sortTasks([old, recent], { field: "updatedAt", direction: "desc" }),
  ).toEqual([recent, old]);
});
