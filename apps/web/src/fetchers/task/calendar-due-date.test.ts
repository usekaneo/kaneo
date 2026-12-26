import { expect, it, vi } from "vite-plus/test";
import type Task from "@/types/task";
import bulkOperation from "./bulk-operation";
import updateTask from "./update-task";
import updateTaskDueDate from "./update-task-due-date";

const send = vi.hoisted(() =>
  vi.fn(async () => ({ ok: true, json: async () => ({}) })),
);
vi.mock("@kaneo/libs", () => ({
  client: {
    task: {
      ":id": { $put: send },
      "due-date": { ":id": { $put: send } },
      bulk: { $patch: send },
    },
  },
}));

it("sends the picker's time zone for both individual and bulk due days", async () => {
  const dueDate = new Date(2030, 2, 10).toISOString();
  const dueDateTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  await updateTaskDueDate("one", { dueDate } as Task);
  expect(send).toHaveBeenLastCalledWith({
    param: { id: "one" },
    json: { dueDate, dueDateTimeZone },
  });
  const update = {
    taskIds: ["one", "two"],
    operation: "updateDueDate" as const,
    value: dueDate,
  };
  await bulkOperation(update);
  expect(send).toHaveBeenLastCalledWith({
    json: { ...update, dueDateTimeZone },
  });
  await bulkOperation({ ...update, value: null });
  expect(send).toHaveBeenLastCalledWith({ json: { ...update, value: null } });
});

it("preserves the backlog precondition without adding a date zone", async () => {
  const update = {
    taskIds: ["one"],
    operation: "updateStatus" as const,
    value: "to-do",
    expectedBacklog: { projectId: "project", columnId: "column" },
  };
  await bulkOperation(update);
  expect(send).toHaveBeenLastCalledWith({ json: update });
});

it.each(["Asia/Bangkok", undefined])(
  "keeps the original due instant and zone (%s) when changing a title",
  async (dueDateTimeZone) => {
    const dueDate = "2026-04-05T17:00:00.000Z";
    await updateTask("one", {
      title: "New title",
      dueDate,
      dueDateTimeZone,
    } as Task);
    expect(send).toHaveBeenLastCalledWith({
      param: { id: "one" },
      json: expect.objectContaining({
        title: "New title",
        dueDate,
        dueDateTimeZone,
      }),
    });
  },
);

it("does not keep the old zone after clearing the due date", async () => {
  await updateTaskDueDate("one", {
    dueDate: null,
    dueDateTimeZone: "Asia/Bangkok",
  } as Task);
  expect(send).toHaveBeenLastCalledWith({
    param: { id: "one" },
    json: { dueDate: "" },
  });
});

it("sends a usable instant when the browser reports no time zone", async () => {
  const options = Intl.DateTimeFormat().resolvedOptions();
  const resolved = vi
    .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...options, timeZone: "" });
  try {
    const dueDate = "2026-04-05T17:00:00.000Z";
    await updateTaskDueDate("one", { dueDate } as Task);
    expect(send).toHaveBeenLastCalledWith({
      param: { id: "one" },
      json: { dueDate },
    });
  } finally {
    resolved.mockRestore();
  }
});
