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
