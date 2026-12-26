import { describe, expect, it } from "vite-plus/test";
import type { JiraIssue, JiraStatus } from "./api-types.js";
import { mapJiraProject } from "./project.js";

const BACKLOG: JiraStatus = {
  id: "1",
  name: "Backlog",
  statusCategory: { key: "new" },
};
const TODO: JiraStatus = {
  id: "2",
  name: "To Do",
  statusCategory: { key: "new" },
};
const DOING: JiraStatus = {
  id: "3",
  name: "In Progress",
  statusCategory: { key: "indeterminate" },
};
const DONE: JiraStatus = {
  id: "4",
  name: "Done",
  statusCategory: { key: "done" },
};

function issue(
  id: string,
  status: JiraStatus,
  fields: JiraIssue["fields"] = {},
): JiraIssue {
  return {
    id,
    key: `ABC-${id}`,
    fields: { summary: `Issue ${id}`, status, ...fields },
  };
}

const ISSUES = [
  issue("10", DONE, { attachment: [{}], parent: { id: "11" } }),
  issue("11", DOING, { attachment: [{}, {}] }),
  issue("12", BACKLOG, { attachment: [{}], parent: { id: "998" } }),
  issue("13", TODO, {
    issuelinks: [
      { type: { name: "Blocks" }, outwardIssue: { id: "11" } },
      { type: { name: "Relates" }, outwardIssue: { id: "999" } },
    ],
  }),
  issue("14", DOING),
];

function project(
  overrides: Partial<Parameters<typeof mapJiraProject>[0]> = {},
) {
  return mapJiraProject({
    baseUrl: "https://acme.atlassian.net",
    project: { id: "100", key: "ABC", name: "Alpha" },
    statusGroups: [{ name: "Task", statuses: [BACKLOG, TODO, DOING, DONE] }],
    boardColumns: [
      { name: "Backlog", statuses: [{ id: "1" }] },
      { name: "To Do", statuses: [{ id: "2" }] },
      { name: "In Progress", statuses: [{ id: "3" }] },
      { name: "Done", statuses: [{ id: "4" }] },
    ],
    boardUnavailable: false,
    issues: ISSUES,
    comments: new Map(),
    ...overrides,
  });
}

describe("mapJiraProject", () => {
  it("places issues in board columns, backlog first, keeping rank order", () => {
    const result = project();

    expect(result.tasks.map((task) => [task.key, task.columnKey])).toEqual([
      ["12", null],
      ["13", "column-2"],
      ["11", "column-3"],
      ["14", "column-3"],
      ["10", "column-4"],
    ]);
    expect(result.warnings).toEqual([
      "3 issues have attachments, which are not imported.",
      "2 parent or issue links point to other projects, so they were not imported.",
    ]);
  });

  it("falls back to the project key and statuses for an unnamed, backlog-only board", () => {
    const result = project({
      project: { id: "100", key: "ABC", name: " " },
      boardColumns: [{ name: "Backlog", statuses: [{ id: "1" }] }],
      issues: [],
    });
    expect(result.columns.map((column) => column.key)).toEqual(["2", "3", "4"]);
    expect(result.tasks).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.name).toBe("ABC");
    expect(result).not.toHaveProperty("description");
  });
});
