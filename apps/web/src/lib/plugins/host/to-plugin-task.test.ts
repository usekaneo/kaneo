import { describe, expect, it } from "vite-plus/test";
import { flattenBoardTasks, toPluginTask } from "./to-plugin-task";

const task = {
  id: "t1",
  projectId: "p1",
  number: 7,
  title: "Ship plugins",
  description: null,
  status: "in-progress",
  priority: "high",
  userId: "u1",
  assigneeName: "Ada Lovelace",
  assignees: [
    { id: "u1", name: "Ada Lovelace", image: "ada.png" },
    { id: "u2", name: "Ben", image: null },
  ],
  startDate: null,
  dueDate: "2026-10-07T12:00:00.000Z",
  position: 3,
  labels: [],
};

describe("toPluginTask", () => {
  it("presents the start and due day in the same zone while preserving both instants", () => {
    const startDate = "2026-04-08T00:00:00.000Z";
    const dueDate = "2026-04-08T01:00:00.000Z";
    expect(
      toPluginTask({
        ...task,
        startDate,
        dueDate,
        dueDateTimeZone: "America/Los_Angeles",
      }),
    ).toMatchObject({
      startDate,
      dueDate,
      startDay: "2026-04-07",
      dueDay: "2026-04-07",
    });
  });

  it("keeps only the stable plugin fields", () => {
    const projected = toPluginTask({
      ...task,
      startDate: "invalid",
      dueDate: new Date(task.dueDate),
    });
    expect(projected).toEqual({
      id: "t1",
      projectId: "p1",
      number: 7,
      title: "Ship plugins",
      description: null,
      status: "in-progress",
      priority: "high",
      assignees: [
        { id: "u1", name: "Ada Lovelace" },
        { id: "u2", name: "Ben" },
      ],
      startDate: null,
      dueDate: "2026-10-07T12:00:00.000Z",
    });
  });

  it("exposes the selected calendar day without changing the timestamp", () => {
    const dated = {
      ...task,
      dueDate: "2026-04-05T17:00:00.000Z",
      dueDateTimeZone: "Asia/Bangkok",
    };
    expect(toPluginTask(dated)).toMatchObject({
      dueDate: dated.dueDate,
      dueDay: "2026-04-06",
    });
  });

  it("retains a bare day when normalizing its timestamp for plugins", () => {
    expect(toPluginTask({ ...task, dueDate: "2026-04-06" })).toMatchObject({
      dueDate: "2026-04-06T00:00:00.000Z",
      dueDay: "2026-04-06",
    });
  });
});

describe("flattenBoardTasks", () => {
  it("flattens columns then planned tasks without duplicates", () => {
    const board = {
      columns: [
        { tasks: [task, { ...task, id: "t2" }] },
        { tasks: [{ ...task, id: "t3" }] },
      ],
      plannedTasks: [{ ...task, id: "t4" }, task],
    };

    expect(flattenBoardTasks(board).map((item) => item.id)).toEqual([
      "t1",
      "t2",
      "t3",
      "t4",
    ]);
  });
});
