import { describe, expect, it } from "vite-plus/test";
import type {
  LinearIssue,
  LinearLabel,
  LinearWorkflowState,
} from "./client.js";
import { mapColumns } from "./columns.js";
import { mapLabels } from "./labels.js";
import { buildWarnings, mapPriority, mapTeam } from "./mapping.js";
import { mapRelations } from "./relations.js";

function issue(id: string, overrides: Partial<LinearIssue> = {}): LinearIssue {
  return {
    id,
    number: 1,
    title: `Issue ${id}`,
    description: null,
    priority: 0,
    dueDate: null,
    sortOrder: 0,
    createdAt: null,
    state: { id: "todo" },
    assignee: null,
    parent: null,
    labels: { nodes: [], pageInfo: { hasNextPage: false } },
    relations: { nodes: [], pageInfo: { hasNextPage: false } },
    ...overrides,
  };
}

function withLabels(...nodes: LinearLabel[]): LinearIssue["labels"] {
  return { nodes, pageInfo: { hasNextPage: false } };
}

function withRelations(
  ...nodes: Array<[string, string]>
): LinearIssue["relations"] {
  return {
    nodes: nodes.map(([type, id]) => ({ type, relatedIssue: { id } })),
    pageInfo: { hasNextPage: false },
  };
}

function state(
  id: string,
  type: string,
  position: number,
): LinearWorkflowState {
  return { id, name: id, type, position, color: "#000000" };
}

const STATES = [
  state("done", "completed", 0),
  state("canceled", "canceled", 0),
  state("in-review", "started", 2),
  state("todo", "unstarted", 0),
  state("in-progress", "started", 1),
  state("backlog", "backlog", 0),
  state("triage", "triage", 0),
  state("duplicate", "duplicate", 0),
];

describe("mapColumns", () => {
  it("orders states by type group then position and marks final states", () => {
    const used = new Set(["triage", "backlog", "duplicate"]);
    expect(mapColumns(STATES, used)).toEqual([
      { key: "todo", name: "todo", isFinal: false },
      { key: "in-progress", name: "in-progress", isFinal: false },
      { key: "in-review", name: "in-review", isFinal: false },
      { key: "done", name: "done", isFinal: true },
      { key: "canceled", name: "canceled", isFinal: true },
      { key: "duplicate", name: "duplicate", isFinal: true },
    ]);
  });

  it("skips duplicate states without issues but keeps other empty states", () => {
    expect(mapColumns(STATES, new Set()).map((column) => column.key)).toEqual([
      "todo",
      "in-progress",
      "in-review",
      "done",
      "canceled",
    ]);
  });
});

describe("mapPriority", () => {
  it("maps Linear priority numbers", () => {
    expect(mapPriority(2)).toBe("high");
    expect(mapPriority(3)).toBe("medium");
    expect(mapPriority(null)).toBe("no-priority");
    expect(mapPriority(7)).toBe("no-priority");
  });
});

describe("mapLabels", () => {
  it("keeps only used labels and qualifies names shared by two labels", () => {
    const bug = { id: "l-bug", name: "Bug", color: "#EB5757", parent: null };
    const frontend = {
      id: "l-fe",
      name: "Frontend",
      color: "#abc",
      parent: { name: "Area" },
    };
    const backendBug = {
      id: "l-bbug",
      name: "bug",
      color: "not-a-color",
      parent: { name: "Backend" },
    };
    const labels = mapLabels([
      issue("a", { labels: withLabels(bug, frontend) }),
      issue("b", { labels: withLabels(backendBug, bug) }),
    ]);

    expect(labels).toEqual([
      { key: "l-bbug", name: "Backend: bug", color: "#6b7280" },
      { key: "l-bug", name: "Bug", color: "#eb5757" },
      { key: "l-fe", name: "Frontend", color: "#aabbcc" },
    ]);
  });
});

describe("mapRelations", () => {
  it("maps parents, blocks and related links once, inside the team only", () => {
    const relations = mapRelations([
      issue("parent", {
        relations: withRelations(["blocks", "child"], ["related", "other"]),
      }),
      issue("child", {
        parent: { id: "parent" },
        relations: withRelations(
          ["related", "other"],
          ["similar", "parent"],
          ["blocks", "outside"],
          ["constructor", "other"],
        ),
      }),
      issue("other", {
        relations: withRelations(["related", "child"], ["duplicate", "parent"]),
      }),
      issue("orphan", { parent: { id: "outside-parent" } }),
    ]);

    expect(relations).toEqual([
      { sourceKey: "parent", targetKey: "child", type: "blocks" },
      { sourceKey: "parent", targetKey: "other", type: "related" },
      { sourceKey: "parent", targetKey: "child", type: "subtask" },
      { sourceKey: "child", targetKey: "other", type: "related" },
      { sourceKey: "child", targetKey: "parent", type: "related" },
    ]);
  });
});

describe("mapTeam", () => {
  it("orders issues within each state and leaves missing and backlog states unassigned", () => {
    const project = mapTeam(
      {
        id: "team-1",
        key: "ENG",
        name: "Engineering",
        description: null,
        states: { nodes: STATES },
      },
      [
        issue("done-1", { state: { id: "done" }, sortOrder: -5 }),
        issue("todo-2", { state: { id: "todo" }, sortOrder: 20 }),
        issue("backlog-1", { state: { id: "backlog" }, sortOrder: 99 }),
        issue("todo-1", { state: { id: "todo" }, sortOrder: -3.5 }),
        issue("unknown", { state: { id: "missing" } }),
        issue("duplicate", { state: { id: "duplicate" } }),
      ],
      [],
    );
    expect(project.tasks.map((task) => [task.key, task.columnKey])).toEqual([
      ["backlog-1", null],
      ["todo-1", "todo"],
      ["todo-2", "todo"],
      ["done-1", "done"],
      ["duplicate", "duplicate"],
      ["unknown", null],
    ]);
  });
});

describe("buildWarnings", () => {
  it("only warns about data that was cut off", () => {
    const truncated = issue("b", {
      labels: { nodes: [], pageInfo: { hasNextPage: true } },
      relations: { nodes: [], pageInfo: { hasNextPage: true } },
    });
    expect(buildWarnings([truncated, truncated])).toEqual([
      "2 issues had more than 20 labels; only the first 20 were imported.",
      "2 issues had more than 10 linked issues; only the first 10 links were imported.",
    ]);
  });
});
