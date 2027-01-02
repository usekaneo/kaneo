import { describe, expect, it, vi } from "vite-plus/test";
import type { BoardFilters } from "./board-filters";
import type Task from "@/types/task";
import {
  type TaskFilterContext,
  taskMatchesFilters,
} from "./task-matches-filters";

const noFilters: BoardFilters = {
  status: null,
  priority: null,
  assignee: null,
  dueDate: null,
  labels: null,
  customFields: null,
  project: null,
};

const context: TaskFilterContext = {
  projectSlug: "WEB",
  weekStartsOn: 1,
  today: new Date(2026, 9, 14),
  getCustomFieldValues: (taskId) =>
    taskId === "t1" ? [{ fieldId: "size", value: "L" }] : [],
};

function task(overrides: Partial<Task>): Task {
  return {
    id: "t1",
    title: "Build pricing page",
    number: 18,
    description: "Plans and FAQ",
    status: "in-progress",
    priority: "high",
    dueDate: "2026-10-16",
    userId: "u1",
    projectId: "p1",
    labels: [{ id: "l1", name: "Engineering", color: "blue" }],
    ...overrides,
  } as Task;
}

describe("taskMatchesFilters", () => {
  it.each([
    ["  fAq  ", true],
    ["#18", true],
    ["18", true],
    ["#19", false],
  ])("matches the query %s: %s", (query, expected) => {
    expect(taskMatchesFilters(task({}), noFilters, { ...context, query })).toBe(
      expected,
    );
  });

  it("matches any of several assignees", () => {
    const people = ["u1", "u2"].map((id) => ({ id, name: id, image: null }));
    const shared = task({ assignees: people });
    expect(
      taskMatchesFilters(shared, { ...noFilters, assignee: ["u2"] }, context),
    ).toBe(true);
    expect(
      taskMatchesFilters(shared, { ...noFilters, assignee: ["u3"] }, context),
    ).toBe(false);
  });

  it("limits unassigned results to the selected project", () => {
    const filters = { ...noFilters, assignee: ["unassigned"], project: ["p1"] };
    const unassigned = task({ userId: null });
    expect(taskMatchesFilters(unassigned, filters, context)).toBe(true);
    expect(taskMatchesFilters(task({}), filters, context)).toBe(false);
    expect(
      taskMatchesFilters({ ...unassigned, projectId: "p2" }, filters, context),
    ).toBe(false);
  });

  it("prefers the task's own project slug for identifiers", () => {
    expect(
      taskMatchesFilters(task({ projectSlug: "API" }), noFilters, {
        ...context,
        query: "api-18",
      }),
    ).toBe(true);
    expect(
      taskMatchesFilters(task({ projectSlug: "API" }), noFilters, {
        ...context,
        query: "web-18",
      }),
    ).toBe(false);
  });

  it("matches tasks the server found by description", () => {
    expect(
      taskMatchesFilters(task({ description: null }), noFilters, {
        ...context,
        query: "hidden",
        descriptionMatches: new Set(["t1"]),
      }),
    ).toBe(true);
  });

  it("negates priority without inverting the selected statuses", () => {
    const filters = {
      ...noFilters,
      status: ["todo", "in-progress"],
      priority: ["low"],
      negated: ["priority"],
    };
    expect(taskMatchesFilters(task({}), filters, context)).toBe(true);
    expect(
      taskMatchesFilters(task({ priority: "low" }), filters, context),
    ).toBe(false);
    expect(taskMatchesFilters(task({ status: "done" }), filters, context)).toBe(
      false,
    );
  });

  it.each([
    ["2026-10-19", "2026-10-19", false, true],
    ["2026-10-19T00:00:00.000Z", "2026-10-18", true, false],
  ])(
    "matches %s on its local calendar day and week in Los Angeles",
    (dueDate, localDay, dueThisWeek, dueNextWeek) => {
      vi.stubEnv("TZ", "America/Los_Angeles");
      try {
        const dueTask = task({ dueDate });
        const localContext = { ...context, today: new Date(2026, 9, 14) };

        expect(
          taskMatchesFilters(
            dueTask,
            { ...noFilters, dueDate: [`exact:${localDay}`] },
            localContext,
          ),
        ).toBe(true);
        expect(
          taskMatchesFilters(
            dueTask,
            { ...noFilters, dueDate: ["dueThisWeek"] },
            localContext,
          ),
        ).toBe(dueThisWeek);
        expect(
          taskMatchesFilters(
            dueTask,
            { ...noFilters, dueDate: ["dueNextWeek"] },
            localContext,
          ),
        ).toBe(dueNextWeek);
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );

  it("uses the selected Monday in exact and week filters even where the instant is Sunday", () => {
    const dueTask = task({
      dueDate: "2026-10-18T10:00:00.000Z",
      dueDateTimeZone: "Pacific/Kiritimati",
    });
    for (const [filter, expected] of [
      ["exact:2026-10-19", true],
      ["dueThisWeek", false],
      ["dueNextWeek", true],
    ] as const) {
      expect(
        taskMatchesFilters(
          dueTask,
          { ...noFilters, dueDate: [filter] },
          context,
        ),
      ).toBe(expected);
    }
  });

  it("includes a missing custom field only when the matching field is negated", () => {
    const missing = task({ id: "t2" });
    const filters = { ...noFilters, customFields: { size: ["L", "XL"] } };
    const negated = { ...filters, negated: ["customField:size"] };
    expect(taskMatchesFilters(missing, filters, context)).toBe(false);
    expect(taskMatchesFilters(missing, negated, context)).toBe(true);
    expect(taskMatchesFilters(task({}), negated, context)).toBe(false);
  });
});

it.each([
  ["startDate", "exact:2026-10-15", "2026-10-16", false],
  ["dueDate", "range:2026-10-01:2026-10-15", "2026-10-15T23:59:59", true],
  ["dueDate", "range:2026-10-01:2026-10-15", "2026-09-30", false],
  ["dueDate", "range:2026-10-01:2026-10-15", "2026-10-16", false],
  ["startDate", "before:2026-10-15", "2026-10-14", true],
  ["startDate", "before:2026-10-15", "2026-10-15", false],
  ["dueDate", "after:2026-10-15", "2026-10-16", true],
  ["dueDate", "after:2026-10-15", "2026-10-15", false],
] as const)(
  "%s filter %s against %s matches %s",
  (field, condition, date, expected) => {
    expect(
      taskMatchesFilters(
        task({ [field]: date }),
        { ...noFilters, [field]: [condition] },
        context,
      ),
    ).toBe(expected);
  },
);

it.each(["startDate", "dueDate"] as const)(
  "requires an explicit No date for missing %s even with negation",
  (field) => {
    const missing = task({ [field]: null });
    const noDate = field === "dueDate" ? "noDueDate" : "noDate";
    expect(
      taskMatchesFilters(
        missing,
        { ...noFilters, [field]: ["exact:2026-10-15"], negated: [field] },
        context,
      ),
    ).toBe(false);
    expect(
      taskMatchesFilters(
        missing,
        { ...noFilters, [field]: ["exact:2026-10-15", noDate] },
        context,
      ),
    ).toBe(true);
    expect(
      taskMatchesFilters(
        task({ [field]: "2026-10-15" }),
        { ...noFilters, [field]: [noDate] },
        context,
      ),
    ).toBe(false);
  },
);

it("combines both date fields with assignee, priority and labels", () => {
  const filters = {
    ...noFilters,
    startDate: ["range:2026-10-01:2026-10-15"],
    dueDate: ["exact:2026-10-16"],
    assignee: ["u1"],
    priority: ["urgent", "high"],
    labels: ["l2", "l1"],
  };
  expect(
    taskMatchesFilters(task({ startDate: "2026-10-01" }), filters, context),
  ).toBe(true);
  expect(
    taskMatchesFilters(
      task({ startDate: "2026-10-01", userId: "u2" }),
      filters,
      context,
    ),
  ).toBe(false);
  expect(
    taskMatchesFilters(
      task({ startDate: "2026-10-01", dueDate: null }),
      filters,
      context,
    ),
  ).toBe(false);
});

it.each([
  ["multiselect", "A, B", "B", true],
  ["multiselect", '["A, B","ABC"]', "B", false],
  ["multiselect", '["A, B","ABC"]', "A, B", true],
  ["text", '["A","B"]', "B", false],
  ["text", '["A","B"]', '["A","B"]', true],
] as const)(
  "matches %s value %s against %s",
  (fieldType, value, choice, expected) => {
    expect(
      taskMatchesFilters(
        task({}),
        {
          ...noFilters,
          customFields: { size: [choice] },
        },
        {
          ...context,
          getCustomFieldValues: () => [{ fieldId: "size", fieldType, value }],
        },
      ),
    ).toBe(expected);
  },
);
