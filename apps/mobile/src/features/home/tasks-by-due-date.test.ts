import { expect, it } from "vite-plus/test";
import type { AssignedTask } from "@/lib/api/types";
import { tasksByDueDate } from "./tasks-by-due-date";

it("orders selected days across time zones and leaves undated tasks last", () => {
  const monday = {
    dueDate: "2026-10-18T10:00:00.000Z",
    dueDateTimeZone: "Pacific/Kiritimati",
  } as AssignedTask;
  const sunday = {
    dueDate: "2026-10-18T11:00:00.000Z",
    dueDateTimeZone: "Pacific/Pago_Pago",
  } as AssignedTask;
  const undated = { dueDate: null } as AssignedTask;
  expect(tasksByDueDate([monday, undated, sunday])).toEqual([
    sunday,
    monday,
    undated,
  ]);
});
