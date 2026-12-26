import { Result, Schema } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { TaskExport } from "../api/export-import.js";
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
      { ...base, dueDateTimeZone: "Pacific/Kiritimati" },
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
      tasks: tasks.map((task) => ({ ...task, labels: [] })),
    });
    const candidates = Result.getOrThrow(
      parseImportDocument(JSON.stringify(document), "-"),
    );
    expect(planImport(candidates, []).tasks).toStrictEqual(tasks);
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

  it("reads the document written by kaneo task export", () => {
    const content = JSON.stringify({
      project: { name: "Kaneo Web", slug: "kan" },
      tasks: [
        {
          title: "Fix login",
          description: "",
          status: "in-progress",
          priority: "urgent",
          dueDate: "2026-10-05T19:19:55.960Z",
          startDate: null,
          userId: null,
          labels: [{ name: "Bug", color: "red" }],
        },
      ],
    });
    expect(
      Result.getOrThrow(parseImportDocument(content, "tasks.json")),
    ).toEqual([
      {
        title: "Fix login",
        description: "",
        status: "in-progress",
        priority: "urgent",
        dueDate: "2026-10-05T19:19:55.960Z",
        startDate: null,
        userId: null,
        labels: 1,
      },
    ]);
  });

  it("accepts a bare list with only titles", () => {
    expect(
      Result.getOrThrow(parseImportDocument('[{"title":" Write docs "}]', "-")),
    ).toEqual([
      {
        title: "Write docs",
        description: undefined,
        status: undefined,
        priority: undefined,
        startDate: undefined,
        dueDate: undefined,
        userId: undefined,
        labels: 0,
      },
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
