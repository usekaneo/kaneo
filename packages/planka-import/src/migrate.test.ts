import type { BoardBundle, PlankaClient } from "@kaneo/importers/planka";
import { describe, expect, it, vi } from "vite-plus/test";
import type { KaneoClient } from "./kaneo.js";
import { migrate } from "./migrate.js";

type Call = { method: string; args: unknown[] };

function fakeKaneo(calls: Call[]) {
  let taskCounter = 0;
  const record = (method: string, ...args: unknown[]) => {
    calls.push({ method, args });
  };

  return {
    async listProjects() {
      record("listProjects");
      return [{ id: "p_existing", name: "Existing", slug: "MWR" }];
    },
    async listMembers() {
      record("listMembers");
      return [{ id: "ku_1", name: "Sam", email: "Sam@Example.com" }];
    },
    async createProject(input: unknown) {
      record("createProject", input);
      return { id: "p_new", name: "Board", slug: "B" };
    },
    async listColumns() {
      record("listColumns");
      return [
        { id: "c_default_1", name: "To Do", slug: "to-do" },
        { id: "c_default_2", name: "Done", slug: "done" },
      ];
    },
    async deleteColumn(id: string) {
      record("deleteColumn", id);
      return {};
    },
    async createColumn(_projectId: string, input: unknown) {
      record("createColumn", input);
      return { id: "c_new", name: "x", slug: "x" };
    },
    async createTask(_projectId: string, input: unknown) {
      record("createTask", input);
      taskCounter++;
      return { id: `t_${taskCounter}`, title: "t", number: taskCounter };
    },
    async createLabel(input: unknown) {
      record("createLabel", input);
      return { id: "l_1", name: "l", color: "#000000" };
    },
    async createTaskRelation(input: unknown) {
      record("createTaskRelation", input);
      return {};
    },
    async createComment(
      taskId: string,
      content: string,
      externalUserName?: string,
    ) {
      record("createComment", taskId, content, externalUserName);
      return {};
    },
  } as unknown as KaneoClient;
}

function fakePlanka(bundle: BoardBundle, comments: unknown[] = []) {
  return {
    async getBoard() {
      return bundle;
    },
    listComments: vi.fn(async () => ({ comments, users: [] })),
  } as unknown as PlankaClient;
}

const board = { id: "b1", projectId: "pr1", name: "Main", position: 0 };
const project = { id: "pr1", name: "Marketing Website Redesign" };

const card = {
  id: "card1",
  boardId: "b1",
  listId: "l1",
  name: "Write copy",
  description: "Homepage",
  position: 1,
  dueDate: null,
  isDueCompleted: null,
  isClosed: null,
  commentsTotal: 0,
};

function bundleWith(overrides: Partial<BoardBundle["included"]>): BoardBundle {
  return {
    item: board,
    included: {
      lists: [
        {
          id: "l2",
          boardId: "b1",
          name: "Shipped",
          type: "closed",
          position: 2,
          color: null,
        },
        {
          id: "l1",
          boardId: "b1",
          name: "Backlog",
          type: "active",
          position: 1,
          color: null,
        },
        {
          id: "l3",
          boardId: "b1",
          name: "Archive",
          type: "archive",
          position: 3,
          color: null,
        },
      ],
      cards: [card],
      ...overrides,
    },
  };
}

const target = { project, board, boardCountInProject: 1 };

describe("migrate (dry run)", () => {
  it("reports counts without calling Kaneo", async () => {
    const calls: Call[] = [];
    const bundle = bundleWith({ cards: [{ ...card, commentsTotal: 4 }] });

    const [report] = await migrate({
      planka: fakePlanka(bundle),
      kaneo: fakeKaneo(calls),
      workspaceId: "ws_1",
      targets: [target],
      dryRun: true,
      skipComments: false,
    });

    expect(calls).toEqual([]);
    expect(report?.columns).toBe(2);
    expect(report?.tasks).toBe(1);
    expect(report?.skippedLists).toEqual(["Archive"]);
    expect(report?.comments).toBe(4);
  });
});

describe("migrate (write)", () => {
  async function write(bundle: BoardBundle, comments: unknown[] = []) {
    const calls: Call[] = [];
    const planka = fakePlanka(bundle, comments);
    const [report] = await migrate({
      planka,
      kaneo: fakeKaneo(calls),
      workspaceId: "ws_1",
      targets: [target],
      dryRun: false,
      skipComments: false,
    });
    expect(report?.failed).toBe(false);
    return { calls, planka, report };
  }

  it("creates a project with an available key and replaces the seeded columns in order", async () => {
    const { calls, report } = await write(bundleWith({}));

    // The existing workspace project already owns MWR.
    expect(report?.projectKey).toBe("MWR-2");
    expect(
      calls.find((call) => call.method === "createProject")?.args[0],
    ).toMatchObject({
      slug: "MWR-2",
    });
    const sequence = calls.map((call) => call.method);
    const lastDelete = sequence.lastIndexOf("deleteColumn");
    const firstCreate = sequence.indexOf("createColumn");

    expect(sequence.filter((m) => m === "deleteColumn")).toHaveLength(2);
    expect(lastDelete).toBeLessThan(firstCreate);

    const created = calls
      .filter((call) => call.method === "createColumn")
      .map((call) => call.args[0]);
    expect(created).toEqual([
      { name: "Backlog", isFinal: false },
      { name: "Shipped", isFinal: true },
    ]);
  });

  it("attaches labels via createLabel so existing labels are never moved", async () => {
    const { calls } = await write(
      bundleWith({
        labels: [
          {
            id: "lab1",
            boardId: "b1",
            name: "Urgent",
            color: "berry-red",
            position: 1,
          },
        ],
        cardLabels: [{ cardId: "card1", labelId: "lab1" }],
      }),
    );

    const labelCalls = calls
      .filter((call) => call.method === "createLabel")
      .map((call) => call.args[0]);

    expect(labelCalls).toEqual([
      { name: "Urgent", color: "#e83855", workspaceId: "ws_1" },
      { name: "Urgent", color: "#e83855", workspaceId: "ws_1", taskId: "t_1" },
    ]);
  });

  it("assigns every member it can match by email", async () => {
    const { calls, report } = await write(
      bundleWith({
        cardMemberships: [
          { cardId: "card1", userId: "gone" },
          { cardId: "card1", userId: "pu1" },
        ],
        users: [
          { id: "pu1", email: "sam@example.com", name: "Sam", username: null },
        ],
      }),
    );

    const task = calls.find((call) => call.method === "createTask")
      ?.args[0] as { userId?: string; assigneeIds?: string[] };
    expect(task.userId).toBe("ku_1");
    expect(task.assigneeIds).toEqual(["ku_1"]);
    expect(report?.assignees).toBe(1);
  });

  it("writes local days and timestamps only for importable cards", async () => {
    const { calls } = await write(
      bundleWith({
        cards: [
          { ...card, dueDate: "2026-03-04" },
          {
            ...card,
            id: "c2",
            name: "Timed",
            dueDate: "2026-03-04T10:00:00+02:00",
          },
          { ...card, id: "c3", name: "Invalid", dueDate: "not-a-date" },
          { ...card, id: "c4", name: "Archived", listId: "l3" },
        ],
      }),
    );
    const tasks = calls
      .filter((call) => call.method === "createTask")
      .map((call) => call.args[0]);
    expect(tasks).toMatchObject([
      { title: "Write copy", description: "Homepage", dueDate: "2026-03-04" },
      { title: "Timed", dueDate: "2026-03-04T08:00:00.000Z" },
      { title: "Invalid" },
    ]);
    expect(tasks[2]).not.toHaveProperty("dueDate");
  });

  it("continues importing later boards after a failure", async () => {
    const planka = fakePlanka(bundleWith({}));
    vi.spyOn(planka, "getBoard").mockRejectedValueOnce(new Error("boom"));

    const reports = await migrate({
      planka,
      kaneo: fakeKaneo([]),
      workspaceId: "ws_1",
      targets: [{ ...target, board: { ...board, id: "gone" } }, target],
      dryRun: false,
      skipComments: false,
    });

    expect(reports).toMatchObject([
      { failed: true, error: "boom" },
      { failed: false, tasks: 1, kaneoProjectId: "p_new" },
    ]);
  });

  it.each([
    [null, "PLANKA admin account"],
    ["outsider@example.com", "Invite those people"],
  ])(
    "leaves a card unassigned and explains an unmatched email (%j)",
    async (email, warning) => {
      const { calls, report } = await write(
        bundleWith({
          cardMemberships: [{ cardId: "card1", userId: "pu1" }],
          users: [{ id: "pu1", email, name: "Sam", username: null }],
        }),
      );
      const task = calls.find((call) => call.method === "createTask")?.args[0];
      expect(task).toMatchObject({ title: "Write copy" });
      expect(task).not.toHaveProperty("userId");
      expect(report?.assignees).toBe(0);
      expect(report?.warnings.join(" ")).toContain(warning);
    },
  );

  it("turns a linked checklist item into a task relation, not checkbox text", async () => {
    const bundle = bundleWith({
      cards: [
        card,
        { ...card, id: "card2", name: "The dependency", position: 2 },
      ],
      taskLists: [{ id: "tl1", cardId: "card1", name: "Depends on" }],
      tasks: [
        {
          id: "t1",
          taskListId: "tl1",
          name: "Blocked by card 2",
          isCompleted: false,
          position: 1,
          linkedCardId: "card2",
        },
      ],
    });
    const { calls, report } = await write(bundle);

    const relations = calls
      .filter((call) => call.method === "createTaskRelation")
      .map((call) => call.args[0]);
    expect(relations).toEqual([
      { sourceTaskId: "t_1", targetTaskId: "t_2", relationType: "subtask" },
    ]);
    expect(report?.relations).toBe(1);

    const descriptions = calls
      .filter((call) => call.method === "createTask")
      .map((call) => (call.args[0] as { description: string }).description);
    expect(descriptions.join(" ")).not.toContain("Blocked by card 2");
  });

  it("fetches only cards with comments and preserves authors and original dates", async () => {
    const bundle = bundleWith({
      cards: [
        { ...card, commentsTotal: 2 },
        { ...card, id: "empty" },
      ],
      users: [{ id: "pu1", email: null, name: "Sam", username: null }],
    });
    const { calls, planka } = await write(bundle, [
      {
        id: "cm1",
        cardId: "card1",
        userId: "pu1",
        text: "Looks good",
        createdAt: "2026-03-04T10:00:00.000Z",
      },
      {
        id: "cm2",
        cardId: "card1",
        userId: null,
        text: "Orphaned",
        createdAt: null,
      },
    ]);
    expect(planka.listComments).toHaveBeenCalledExactlyOnceWith("card1");
    expect(
      calls
        .filter((call) => call.method === "createComment")
        .map((call) => call.args),
    ).toEqual([
      ["t_1", "Looks good\n\n_Originally posted on 2026-03-04._", "Sam"],
      ["t_1", "Orphaned", "Unknown user"],
    ]);
  });
});
