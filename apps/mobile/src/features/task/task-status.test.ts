import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { taskStatus } from "./task-status";

const open = {
  id: "open",
  projectId: "p1",
  name: "Review",
  slug: "review",
  isFinal: false,
};
const final = { ...open, id: "final", name: "Accepted", isFinal: true };
const task = { status: "review", dueDate: "2026-03-07" };

describe("taskStatus", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 9, 12));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks the same day overdue at the selected midnight in each zone", () => {
    vi.setSystemTime(new Date("2026-04-06T17:00:00Z"));
    const selected = { ...task, columnId: open.id, dueDate: "2026-04-06" };
    expect(
      taskStatus({ ...selected, dueDateTimeZone: "Asia/Bangkok" }, [open]).late,
    ).toBe(1);
    expect(
      taskStatus({ ...selected, dueDateTimeZone: "America/Los_Angeles" }, [
        open,
      ]).late,
    ).toBe(0);
  });

  it("clears the overdue badge and late count in a custom final column", () => {
    expect(taskStatus({ ...task, columnId: final.id }, [open, final])).toEqual({
      column: final,
      overdue: false,
      late: 0,
    });
  });

  it("restores overdue days when reopened in a column with the same slug", () => {
    expect(taskStatus({ ...task, columnId: open.id }, [final, open])).toEqual({
      column: open,
      overdue: true,
      late: 2,
    });
  });

  it("uses a matching final status for legacy tasks without a column ID", () => {
    expect(taskStatus(task, [open, final])).toMatchObject({
      overdue: false,
      late: 0,
    });
  });

  it("shows a neutral date if the workflow could not be loaded", () => {
    expect(taskStatus({ ...task, columnId: final.id }, [])).toMatchObject({
      overdue: false,
      late: 0,
    });
  });

  it("still counts late days for planned tasks without a workflow column", () => {
    expect(taskStatus({ ...task, status: "planned" }, [])).toMatchObject({
      overdue: true,
      late: 2,
    });
  });

  it("ignores the former final column after moving back to planning", () => {
    expect(
      taskStatus({ ...task, status: "planned", columnId: final.id }, [final]),
    ).toMatchObject({
      column: undefined,
      overdue: true,
    });
  });

  it("keeps archived tasks neutral regardless of the workflow", () => {
    const archived = { ...task, status: "archived" };
    expect(taskStatus(archived, [open, final])).toMatchObject({
      late: 0,
      overdue: false,
    });
    expect(taskStatus(archived, [])).toMatchObject({ late: 0, overdue: false });
  });

  it("changes a selected day from today to overdue at midnight on Kiritimati", () => {
    const selected = {
      ...task,
      dueDate: "2026-03-08T10:00:00.000Z",
      dueDateTimeZone: "Pacific/Kiritimati",
    };
    vi.setSystemTime(new Date("2026-03-09T09:59:59Z"));
    expect(taskStatus(selected, [open])).toMatchObject({
      overdue: false,
      late: 0,
    });
    vi.setSystemTime(new Date("2026-03-09T10:00:00Z"));
    expect(taskStatus(selected, [open])).toMatchObject({
      overdue: true,
      late: 1,
    });
  });

  it("keeps an open task due today out of overdue", () => {
    expect(
      taskStatus({ ...task, dueDate: "2026-03-09" }, [open]),
    ).toMatchObject({
      overdue: false,
      late: 0,
    });
  });
});
