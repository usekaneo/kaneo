import { Result, Schema } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { TaskExport } from "../api/export-import.js";
import { resolvedTask } from "../task-view/test-task-view.js";
import { planImport } from "./import-plan.js";
import { parseImportDocument } from "./parse-import-file.js";

describe("parseImportDocument", () => {
  it("round-trips an exported calendar selection without rewriting older timestamps", () => {
    const base = {
      title: "Test",
      description: "",
      status: "planned",
      priority: "low",
      dueDate: "2026-10-07T10:00:00.000Z",
      startDate: null,
      userId: null,
    };
    const tasks = [
      {
        ...base,
        userId: "u1",
        assigneeIds: ["u1", "u2"],
        dueDateTimeZone: "Pacific/Kiritimati",
      },
      { ...base, dueDateTimeZone: null },
      base,
    ];
    const document = Schema.decodeUnknownSync(TaskExport)({
      project: {
        name: "Kaneo",
        slug: "kan",
        description: null,
        exportedAt: base.dueDate,
      },
      tasks: tasks.map((task) => ({
        ...task,
        labels: [{ name: "Bug", color: "red" }],
      })),
    });
    const candidates = Result.getOrThrow(
      parseImportDocument(JSON.stringify(document), "-"),
    );
    expect(candidates[0]?.labels).toBe(1);
    const plan = planImport(candidates, []);
    expect(plan.tasks).toStrictEqual(tasks);
    expect(plan.unknown).toEqual([]);
  });

  it("allows later starts on the same calendar day in the due zone", () => {
    const content = JSON.stringify([
      {
        title: "UTC",
        startDate: "2026-10-08T22:00:00Z",
        dueDate: "2026-10-08",
      },
      {
        title: "Hawaii",
        startDate: "2026-10-09T08:00:00Z",
        dueDate: "2026-10-08",
        dueDateTimeZone: "Pacific/Honolulu",
      },
    ]);
    expect(Result.isSuccess(parseImportDocument(content, "-"))).toBe(true);
  });

  it("accepts a UTF-8 byte order mark and valid leap days", () => {
    const content =
      '\uFEFF[{"title":"Test","dueDate":"2024-02-29T00:30:00+02:00"}]';
    expect(Result.getOrThrow(parseImportDocument(content, "-"))).toMatchObject([
      { title: "Test", dueDate: "2024-02-29T00:30:00+02:00" },
    ]);
  });

  it.each([
    { dueDateTimeZone: "Europe/Berlin" },
    { dueDate: "2026-10-08", dueDateTimeZone: "Invalid/Zone" },
    { startDate: "2026-10-08T12:00:00Z", dueDate: "2026-10-08T10:00:00Z" },
    {
      startDate: "2026-10-08T10:00:00Z",
      dueDate: "2026-10-08",
      dueDateTimeZone: "Pacific/Kiritimati",
    },
    { dueDate: "2026-02-29" },
    { startDate: "2024-04-31T00:00:00Z" },
    { startDate: "2026-10-12", dueDate: "2026-10-10" },
  ])(
    "rejects impossible dates and reversed ranges during the preview (%o)",
    (dates) => {
      const content = JSON.stringify([{ title: "Test", ...dates }]);
      expect(Result.isFailure(parseImportDocument(content, "-"))).toBe(true);
    },
  );

  it("uses board order for missing statuses and preserves explicit nulls", () => {
    const content = JSON.stringify([
      { title: " Write docs " },
      { title: "Fix login", status: "done", userId: "u1", dueDate: null },
    ]);
    const candidates = Result.getOrThrow(parseImportDocument(content, "-"));
    const columns = [...resolvedTask.columns].reverse();
    expect(planImport(candidates, columns).tasks).toStrictEqual([
      { title: "Write docs", status: "to-do" },
      { title: "Fix login", status: "done", userId: "u1", dueDate: null },
    ]);
  });

  it("explains what is wrong with the file", () => {
    const message = (content: string) => {
      const result = parseImportDocument(content, "tasks.json");
      return Result.isFailure(result) ? result.failure.message : null;
    };
    expect(message("{")).toBe("tasks.json is not valid JSON.");
    expect(message('{"items": []}')).toBe("tasks.json has no list of tasks.");
    expect(message("[]")).toBe("tasks.json has no tasks to import.");
    expect(message('[{"title":"a"}, 3]')).toBe("Task 2 is not an object.");
    expect(message('[{"status":"done"}]')).toBe("Task 1 has no title.");
    expect(message('[{"title":"a","status":3}]')).toBe(
      "Task 1 (a) has a status that is not text.",
    );
    expect(message('[{"title":"a","dueDate":"soon"}]')).toBe(
      'Task 1 (a) has an invalid dueDate "soon".',
    );
  });
});
